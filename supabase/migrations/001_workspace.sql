-- Apply once in a fresh ReviewPilot project. No existing account is removed.
begin;
create type public.review_language as enum ('typescript','javascript','python','go','java','rust','c','cpp');
create table public.profiles (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 display_name text not null default 'Reviewer' check (length(trim(display_name)) between 1 and 48 and length(display_name)<=48),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.user_preferences (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 language public.review_language not null default 'typescript',
 wrap boolean not null default true,
 dark boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.code_reviews (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 filename text not null check(length(filename) between 1 and 80 and trim(filename)<>''),
 language public.review_language not null,
 original_code text not null check(length(original_code) between 1 and 50000),
 improved_code text not null check(length(improved_code) between 1 and 80000),
 model text not null check(length(model) between 1 and 100),
 summary text not null check(length(summary) between 1 and 3000),
 score smallint not null check(score between 0 and 100),
 time_complexity text check(length(time_complexity)<=800),
 space_complexity text check(length(space_complexity)<=800),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(user_id,id)
);
create index reviews_timeline on public.code_reviews(user_id,created_at desc,id);
create index reviews_language on public.code_reviews(user_id,language);
create table public.review_findings (
 review_id uuid not null,
 user_id uuid not null default auth.uid(),
 position smallint not null check(position between 1 and 30),
 severity text not null check(severity in ('Critical','High','Medium','Low')),
 line integer check(line between 1 and 2000),
 title text not null check(length(title) between 1 and 180),
 detail text not null check(length(detail) between 1 and 2500),
 fix text not null check(length(fix) between 1 and 2500),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(review_id,position),
 foreign key(user_id,review_id) references public.code_reviews(user_id,id) on delete cascade
);
create index findings_severity on public.review_findings(user_id,severity);
create function public.touch_updated() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;
do $$
declare t text;
begin
 foreach t in array array['profiles','user_preferences','code_reviews','review_findings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy own_rows on public.%I for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()))',t);
  execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated()',t);
 end loop;
end $$;
-- Keep signup independent of public tables. Provision missing defaults on first access.
create function public.ensure_workspace() returns void language plpgsql security invoker set search_path='' as $$
begin
 insert into public.profiles(display_name) values (
 coalesce(nullif(left(trim(coalesce(auth.jwt()->'user_metadata'->>'display_name',auth.jwt()->'user_metadata'->>'name')),48),''),'Reviewer'))
 on conflict(user_id) do nothing;
 insert into public.user_preferences default values on conflict(user_id) do nothing;
end $$;
-- Both inserts run as the caller in one transaction. Ownership comes from auth.uid().
create function public.save_review(payload jsonb) returns table(id uuid, created_at timestamptz)
 language plpgsql security invoker set search_path='' as $$
declare saved public.code_reviews%rowtype;
begin
 if jsonb_typeof(payload->'findings') is distinct from 'array' then raise exception 'Invalid findings'; end if;
 insert into public.code_reviews(filename,language,original_code,improved_code,model,summary,score,time_complexity,space_complexity)
 values(payload->>'file',(payload->>'language')::public.review_language,payload->>'code',payload->>'improvedCode',payload->>'model',payload->>'summary',(payload->>'score')::smallint,payload->>'timeComplexity',payload->>'spaceComplexity')
 returning * into saved;
 insert into public.review_findings(review_id,position,severity,line,title,detail,fix)
 select saved.id,ord,f->>'severity',(f->>'line')::integer,f->>'title',f->>'detail',f->>'fix'
 from jsonb_array_elements(payload->'findings') with ordinality as items(f,ord);
 return query select saved.id,saved.created_at;
end $$;
revoke execute on function public.ensure_workspace(),public.save_review(jsonb),public.touch_updated() from public,anon;
grant execute on function public.ensure_workspace(),public.save_review(jsonb) to authenticated;
commit;
