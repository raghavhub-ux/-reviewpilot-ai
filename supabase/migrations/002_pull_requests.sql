begin;
-- Only server code may establish ownership, queue work or record a model result.
create table public.github_repositories (
 id bigint primary key, user_id uuid not null references auth.users on delete cascade,
 full_name text not null, installation_id bigint not null, owner_id bigint not null,
 automatic boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,id), unique(user_id,full_name)
);
create table public.pull_requests (
 user_id uuid not null, repo_id bigint not null, number integer not null check(number>0),
 title text not null, reviewed_sha text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(user_id,repo_id,number),
 foreign key(user_id,repo_id) references public.github_repositories(user_id,id) on delete cascade
);
create table public.webhook_events (
 delivery uuid primary key, user_id uuid not null, repo_id bigint not null, number integer not null, sha text not null,
 created_at timestamptz not null default now(),
 foreign key(user_id,repo_id) references public.github_repositories(user_id,id) on delete cascade
);
create index deliveries_by_repo on public.webhook_events(user_id,repo_id);
create table public.review_jobs (
 id uuid primary key default gen_random_uuid(), user_id uuid not null, repo_id bigint not null, number integer not null,
 sha text not null check(sha ~ '^[0-9a-f]{40}$'), manual boolean not null,
 status text not null default 'queued' check(status in ('queued','running','failed','done','skipped')),
 attempts integer not null default 0, lease uuid, message text, due timestamptz not null default now(),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(user_id,repo_id,number) references public.pull_requests on delete cascade,
 unique(user_id,repo_id,number,sha)
);
create index available_jobs on public.review_jobs(due) where status in ('queued','running');
create table public.pr_reviews (
 id uuid primary key default gen_random_uuid(), user_id uuid not null, repo_id bigint not null, number integer not null,
 sha text not null, base_sha text not null, model text not null,
 score smallint not null check(score between 0 and 100), summary text not null,
 recommendation text not null, improvements text[] not null, files text[] not null,
 publication text not null default 'private' check(publication in ('private','sending','published')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(user_id,repo_id,number) references public.pull_requests on delete cascade, unique(user_id,id)
);
create index latest_pr on public.pr_reviews(user_id,repo_id,number,sha,created_at desc);
create index pr_timeline on public.pr_reviews(user_id,created_at desc);
create table public.pr_findings (
 user_id uuid not null, review_id uuid not null, position integer not null,
 path text not null, line integer not null check(line>0), title text not null,
 severity text not null check(severity in ('Critical','High','Medium','Low','Informational')),
 explanation text not null, suggestion text not null, snippet text,
 created_at timestamptz not null default now(),
 primary key(user_id,review_id,position),
 foreign key(user_id,review_id) references public.pr_reviews(user_id,id) on delete cascade
);
do $$
declare t text;
begin
 foreach t in array array['github_repositories','pull_requests','webhook_events','review_jobs','pr_reviews','pr_findings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
  execute format('create policy own_read on public.%I for select to authenticated using (user_id=(select auth.uid()))',t);
  if t not in ('webhook_events','pr_findings') then
   execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated()',t);
  end if;
 end loop;
end $$;

-- Receipt and enqueue share a transaction. Only explicit user requests can repeat a completed SHA.
create function public.enqueue_pr(r bigint,n integer,s text,t text,d uuid default null)
 returns uuid language plpgsql set search_path=public,pg_temp as $$
declare u uuid; result uuid;
begin
 select user_id into u from github_repositories where id=r and (automatic or d is null) for update;
 if not found then return null; end if;
 if d is not null then
  insert into webhook_events(delivery,user_id,repo_id,number,sha) values(d,u,r,n,s) on conflict do nothing;
  if not found then return null; end if;
 end if;
 insert into pull_requests(user_id,repo_id,number,title) values(u,r,n,t)
 on conflict(user_id,repo_id,number) do update set title=excluded.title;
 insert into review_jobs(user_id,repo_id,number,sha,manual) values(u,r,n,s,d is null)
 on conflict(user_id,repo_id,number,sha) do update
 set status='queued',attempts=0,due=now(),manual=excluded.manual,message=null,lease=null
 where (d is null and review_jobs.status in ('failed','skipped','done')) or review_jobs.status='skipped'
 returning id into result;
 return result;
end $$;

-- Keep a rolling, process-independent budget even for repeated manual reviews.
create table public.pr_attempts(started_at timestamptz not null default now());
alter table public.pr_attempts enable row level security;
revoke all on public.pr_attempts from public,anon,authenticated;
grant select,insert,delete on public.pr_attempts to service_role;

create function public.claim_pr(target uuid default null)
 returns setof public.review_jobs language plpgsql set search_path=public,pg_temp as $$
begin
 -- Serialize quota reservations, never the external work.
 perform pg_advisory_xact_lock(527109);
 update review_jobs set status='failed',message='Worker timed out',lease=null
 where status='running' and attempts>=3 and due<=now();
 delete from pr_attempts where started_at<=now()-interval '1 minute';
 if (select count(*) from pr_attempts)>=12 then return; end if;
 return query update review_jobs set status='running',attempts=attempts+1,lease=gen_random_uuid(),
 due=now()+interval '4 minutes',message=null
 where id=(select id from review_jobs where (target is null or id=target) and due<=now()
 and status in ('queued','running') order by due limit 1 for update skip locked) returning *;
 if found then insert into pr_attempts default values; end if;
end $$;

create function public.finish_pr(j uuid,l uuid,p jsonb) returns uuid language plpgsql set search_path=public,pg_temp as $$
declare job review_jobs%rowtype; rid uuid;
begin
 select * into job from review_jobs where id=j and status='running' and lease=l for update;
 if not found then return null; end if;
 insert into pr_reviews(user_id,repo_id,number,sha,base_sha,model,score,summary,recommendation,improvements,files)
 values(job.user_id,job.repo_id,job.number,job.sha,p->>'base_sha',p->>'model',(p->>'score')::int,p->>'summary',p->>'recommendation',
 array(select jsonb_array_elements_text(p->'improvements')),array(select jsonb_array_elements_text(p->'files'))) returning id into rid;
 insert into pr_findings(user_id,review_id,position,path,line,title,severity,explanation,suggestion,snippet)
 select job.user_id,rid,i,f->>'path',(f->>'line')::int,f->>'title',f->>'severity',f->>'explanation',f->>'suggestion',f->>'snippet'
 from jsonb_array_elements(p->'findings') with ordinality as items(f,i);
 update pull_requests set reviewed_sha=job.sha where user_id=job.user_id and repo_id=job.repo_id and number=job.number;
 update review_jobs set status='done',lease=null where id=j;
 return rid;
end $$;
revoke execute on function public.enqueue_pr(bigint,integer,text,text,uuid),public.claim_pr(uuid),public.finish_pr(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.enqueue_pr(bigint,integer,text,text,uuid),public.claim_pr(uuid),public.finish_pr(uuid,uuid,jsonb) to service_role;
commit;
