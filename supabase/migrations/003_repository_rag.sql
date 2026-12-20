begin;
alter table public.github_repositories add column rag_pr_enabled boolean not null default false;

-- Each job owns one immutable generation. Only a ready generation is searchable.
create table public.rag_jobs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null, repo_id bigint not null,
 foreign key(user_id,repo_id) references public.github_repositories(user_id,id) on delete cascade,
 unique(user_id,repo_id,id),
 status text not null default 'queued' check(status in ('queued','indexing','ready','failed','cancelled','retired')),
 model_version text not null, index_name text not null, commit_sha text,
 manifest jsonb, cursor integer not null default 0, total integer not null default 0,
 files integer not null default 0, chunks integer not null default 0, reused integer not null default 0,
 calls integer not null default 0, embedded integer not null default 0,
 lease uuid, due timestamptz not null default now(), failures integer not null default 0,
 message text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index rag_one_generation on public.rag_jobs(user_id,repo_id) where status='ready';
create unique index rag_one_build on public.rag_jobs(user_id,repo_id) where status in ('queued','indexing');
create index rag_due on public.rag_jobs(due) where status in ('queued','indexing');
create index rag_history on public.rag_jobs(user_id,repo_id,created_at desc);
create table public.rag_files (
 user_id uuid not null, repo_id bigint not null, job_id uuid not null,
 path text not null, blob_sha text not null, content_hash text not null,
 chunks jsonb not null check(jsonb_typeof(chunks)='array'),
 created_at timestamptz not null default now(), primary key(job_id,path),
 foreign key(user_id,repo_id,job_id) references public.rag_jobs(user_id,repo_id,id) on delete cascade
);
-- Outbox survives deletion of an account. Only the worker may access it.
create table public.rag_cleanup (
 job_id uuid primary key, user_id uuid not null, repo_id bigint not null, index_name text not null,
 due timestamptz not null default now(), attempts integer not null default 0
);
create index rag_cleanup_due on public.rag_cleanup(due);

create table public.review_context (
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 review_id uuid unique, pr_review_id uuid unique,
 check(num_nonnulls(review_id,pr_review_id)=1),
 foreign key(user_id,review_id) references public.code_reviews(user_id,id) on delete cascade,
 foreign key(user_id,pr_review_id) references public.pr_reviews(user_id,id) on delete cascade,
 status text not null check(status in ('used','unavailable','empty','outdated')),
 sources jsonb not null default '[]' check(jsonb_typeof(sources)='array' and jsonb_array_length(sources)<=10),
 created_at timestamptz not null default now()
);
create index context_owner on public.review_context(user_id);
do $$
declare t text;
begin
 foreach t in array array['rag_jobs','rag_files','rag_cleanup','review_context'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
grant select on public.review_context to authenticated;
create policy own_context on public.review_context for select to authenticated using(user_id=(select auth.uid()));
create trigger touch before update on public.rag_jobs for each row execute function public.touch_updated();

create function public.rag_retire() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or (new.status in ('failed','retired','cancelled') and new.status<>old.status) then
  insert into public.rag_cleanup(job_id,user_id,repo_id,index_name,due)
  values(old.id,old.user_id,old.repo_id,old.index_name,
    case when old.lease is null then now() else greatest(now(),old.due)+interval '1 minute' end)
  on conflict(job_id) do nothing;
 end if;
 return null;
end $$;
create trigger retire after update or delete on public.rag_jobs for each row execute function public.rag_retire();

create function public.rag_claim(target uuid default null) returns setof public.rag_jobs
 language plpgsql set search_path=public,pg_temp as $$
begin
 update rag_jobs set status='failed',lease=null,message='Worker timed out. Retry indexing.'
 where status='indexing' and due<=now() and lease is not null and failures>=2;
 return query update rag_jobs set failures=failures+(lease is not null)::integer,lease=gen_random_uuid(),status='indexing',due=now()+interval '4 minutes'
 where id=(select id from rag_jobs where status in ('queued','indexing') and due<=now()
 and (target is null or id=target) order by due limit 1 for update skip locked) returning *;
end $$;
create function public.rag_charge(j uuid,l uuid,units integer,max_calls integer,max_units integer)
 returns boolean language plpgsql set search_path=public,pg_temp as $$
begin
 update rag_jobs set calls=calls+1,embedded=embedded+units where id=j and status='indexing' and lease=l
 and due>now() and calls<max_calls and units>=0 and embedded+units<=max_units;
 return found;
end $$;

-- Persist a file and its checkpoint together. Stale workers cannot publish.
create function public.rag_checkpoint(j uuid,l uuid,p jsonb) returns boolean language plpgsql set search_path=public,pg_temp as $$
declare job rag_jobs%rowtype; n integer;
begin
 select * into job from rag_jobs where id=j and status='indexing' and lease=l and due>now() for update;
 if not found then return false; end if;
 if p ? 'manifest' then
  update rag_jobs set manifest=p->'manifest',total=jsonb_array_length(p->'manifest'),commit_sha=p->>'sha' where id=j;
 elsif p ? 'finish' then
  if job.manifest is null or job.cursor<>job.total then raise exception 'Index incomplete'; end if;
  update rag_jobs set status='retired' where user_id=job.user_id and repo_id=job.repo_id and status='ready';
  update rag_jobs set status='ready',manifest=null,lease=null,message=null where id=j;
  return true;
 else
  if job.cursor>=job.total or (job.manifest->job.cursor->>'path') is distinct from (p->>'path') then raise exception 'Invalid checkpoint'; end if;
  n=jsonb_array_length(p->'chunks');
  if n>0 then
   insert into rag_files(user_id,repo_id,job_id,path,blob_sha,content_hash,chunks)
    values(job.user_id,job.repo_id,j,p->>'path',p->>'blob',p->>'hash',p->'chunks');
  end if;
  update rag_jobs set cursor=cursor+1,files=files+(n>0)::integer,chunks=chunks+n,
    reused=reused+coalesce((p->>'reused')::integer,0) where id=j;
 end if;
 update rag_jobs set lease=null,due=now(),failures=0,message=null where id=j;
 return true;
end $$;

create function public.rag_stop(u uuid,r bigint,remove_all boolean) returns void language plpgsql set search_path=public,pg_temp as $$
begin
 perform 1 from github_repositories where id=r and user_id=u for update;
 update rag_jobs set status='cancelled',lease=null,manifest=null where user_id=u and repo_id=r and status in ('queued','indexing');
 if remove_all then
  update github_repositories set rag_pr_enabled=false where user_id=u and id=r;
  delete from rag_jobs where user_id=u and repo_id=r;
 end if;
end $$;
revoke execute on function public.rag_retire(),public.rag_claim(uuid),public.rag_charge(uuid,uuid,integer,integer,integer),public.rag_checkpoint(uuid,uuid,jsonb),public.rag_stop(uuid,bigint,boolean) from public,anon,authenticated;
grant execute on function public.rag_claim(uuid),public.rag_charge(uuid,uuid,integer,integer,integer),public.rag_checkpoint(uuid,uuid,jsonb),public.rag_stop(uuid,bigint,boolean) to service_role;
commit;
