-- Apply once after 004. The original RPCs remain available for unmetered work.
begin;

-- A ticket issued by the server can complete exactly one saved result.
-- Failure of either the credit update or the review insert rolls both back.
create function public.save_metered_review(payload jsonb, p_ticket uuid)
returns table(id uuid, created_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
  update public.billing_usage set completed_at=now()
    where ticket=p_ticket and user_id=auth.uid() and kind='file'
      and completed_at is null and started_at > now()-interval '10 minutes';
  if not found then raise exception 'Review reservation unavailable'; end if;
  -- save_review derives both owner columns from the caller's auth.uid().
  return query select * from public.save_review(payload);
end $$;
revoke all on function public.save_metered_review(jsonb,uuid) from public,anon,authenticated;
grant execute on function public.save_metered_review(jsonb,uuid) to authenticated;

create function public.finish_metered_pr(j uuid,l uuid,p jsonb,p_ticket uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare owner_id uuid;
begin
  select user_id into owner_id from public.review_jobs
    where id=j and lease=l and status='running' and due>now() for update;
  if not found then return null; end if;
  update public.billing_usage set completed_at=now()
    where ticket=p_ticket and user_id=owner_id and kind='pr'
      and completed_at is null and started_at > now()-interval '10 minutes';
  if not found then raise exception 'Review reservation unavailable'; end if;
  return public.finish_pr(j,l,p);
end $$;
revoke all on function public.finish_metered_pr(uuid,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.finish_metered_pr(uuid,uuid,jsonb,uuid) to service_role;

-- Index the cleanup outbox both for status checks and the due-work scan.
create index rag_cleanup_owner on public.rag_cleanup(user_id,repo_id);
create index rag_cleanup_index_due on public.rag_cleanup(index_name,due);
create index billing_events_owner on public.billing_events(user_id);
create index pr_history_page on public.pr_reviews(user_id,created_at desc,id);

-- One status query per page. Never return manifests, leases or source text.
create function public.rag_status(p_owner uuid)
returns table(id bigint,full_name text,owner_id bigint,installation_id bigint,
  rag_pr_enabled boolean,latest jsonb,ready jsonb,pending boolean)
language sql stable security invoker set search_path='' as $$
  select r.id,r.full_name,r.owner_id,r.installation_id,r.rag_pr_enabled,
    to_jsonb(last_job),to_jsonb(active),
    exists(select 1 from public.rag_cleanup q where q.user_id=r.user_id and q.repo_id=r.id)
  from public.github_repositories r
  left join lateral (
    select j.id,j.status,j.commit_sha,j.updated_at,j.cursor,j.total,j.chunks,j.files,j.reused,j.message
    from public.rag_jobs j where j.user_id=r.user_id and j.repo_id=r.id
    order by j.created_at desc,j.id limit 1
  ) last_job on true
  left join lateral (
    select j.id,j.status,j.commit_sha,j.updated_at,j.cursor,j.total,j.chunks,j.files,j.reused,j.message,
           j.index_name,j.model_version
    from public.rag_jobs j where j.user_id=r.user_id and j.repo_id=r.id and j.status='ready'
  ) active on true
  where r.user_id=p_owner order by r.full_name
$$;
revoke all on function public.rag_status(uuid) from public,anon,authenticated;
grant execute on function public.rag_status(uuid) to service_role;
commit;
