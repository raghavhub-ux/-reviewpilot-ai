-- Run this query in the Supabase SQL Editor before and after applying migrations.
-- It reads PostgreSQL catalog metadata only and returns one result set.
-- MISSING indicates an expected object is absent. CHECK indicates a mismatch.
-- OK confirms the listed catalog checks; also review migration history and test
-- account isolation before enabling repository indexing, workers, or billing.

with expected_tables (migration, object_name, browser_access) as (
  values
    ('001', 'profiles', 'write'), ('001', 'user_preferences', 'write'),
    ('001', 'code_reviews', 'write'), ('001', 'review_findings', 'write'),
    ('002', 'github_repositories', 'read'), ('002', 'pull_requests', 'read'),
    ('002', 'webhook_events', 'read'), ('002', 'review_jobs', 'read'),
    ('002', 'pr_reviews', 'read'), ('002', 'pr_findings', 'read'), ('002', 'pr_attempts', 'none'),
    ('003', 'rag_jobs', 'none'), ('003', 'rag_files', 'none'),
    ('003', 'rag_cleanup', 'none'), ('003', 'review_context', 'read'),
    ('004', 'billing_accounts', 'none'), ('004', 'billing_events', 'none'), ('004', 'billing_usage', 'none')
), expected_functions (migration, signature, allowed_role) as (
  values
    ('001', 'ensure_workspace()', 'authenticated'),
    ('001', 'save_review(jsonb)', 'authenticated'),
    ('002', 'enqueue_pr(bigint,integer,text,text,uuid)', 'service_role'),
    ('002', 'claim_pr(uuid)', 'service_role'),
    ('002', 'finish_pr(uuid,uuid,jsonb)', 'service_role'),
    ('003', 'rag_claim(uuid)', 'service_role'),
    ('003', 'rag_charge(uuid,uuid,integer,integer,integer)', 'service_role'),
    ('003', 'rag_checkpoint(uuid,uuid,jsonb)', 'service_role'),
    ('003', 'rag_stop(uuid,bigint,boolean)', 'service_role'),
    ('004', 'apply_billing_event(text,bigint,text,text,text,timestamptz,boolean)', 'service_role'),
    ('004', 'billing_snapshot(uuid,integer,integer)', 'service_role'),
    ('004', 'reserve_billing_usage(uuid,text,integer,integer)', 'service_role'),
    ('004', 'finish_billing_usage(uuid,uuid,boolean)', 'service_role'),
    ('005', 'save_metered_review(jsonb,uuid)', 'authenticated'),
    ('005', 'finish_metered_pr(uuid,uuid,jsonb,uuid)', 'service_role'),
    ('005', 'rag_status(uuid)', 'service_role')
), expected_indexes (migration, object_name, table_name, key_columns, ordering) as (
  values
    ('005', 'rag_cleanup_owner', 'rag_cleanup', array['user_id', 'repo_id'], array[0, 0]),
    ('005', 'rag_cleanup_index_due', 'rag_cleanup', array['index_name', 'due'], array[0, 0]),
    ('005', 'billing_events_owner', 'billing_events', array['user_id'], array[0]),
    ('005', 'pr_history_page', 'pr_reviews', array['user_id', 'created_at', 'id'], array[0, 3, 0])
), expected_triggers (migration, table_name, trigger_name, function_name, event_type) as (
  values
    ('001', 'profiles', 'touch', 'touch_updated()', 19),
    ('001', 'user_preferences', 'touch', 'touch_updated()', 19),
    ('001', 'code_reviews', 'touch', 'touch_updated()', 19),
    ('001', 'review_findings', 'touch', 'touch_updated()', 19),
    ('002', 'github_repositories', 'touch', 'touch_updated()', 19),
    ('002', 'pull_requests', 'touch', 'touch_updated()', 19),
    ('002', 'review_jobs', 'touch', 'touch_updated()', 19),
    ('002', 'pr_reviews', 'touch', 'touch_updated()', 19),
    ('003', 'rag_jobs', 'touch', 'touch_updated()', 19),
    ('003', 'rag_jobs', 'retire', 'rag_retire()', 25)
), table_checks as (
  select e.migration, 'table' as object_type, e.object_name,
    case when c.oid is null then 'MISSING'
         when problem.detail is not null then 'CHECK'
         else 'OK' end as status,
    case when c.oid is null then 'Expected public table'
         else coalesce(problem.detail, 'Expected RLS and table grants') end as detail
  from expected_tables e
  left join pg_catalog.pg_class c
    on c.oid = to_regclass('public.' || e.object_name)
    and c.relkind in ('r', 'p')
  cross join lateral (
    select case
      when not c.relrowsecurity then 'Row-level security is disabled'
      when has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        then 'Anonymous table privilege granted'
      when e.browser_access = 'none'
        and has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        then 'Authenticated privilege granted for server-only table'
      when e.browser_access in ('read', 'write')
        and not has_table_privilege('authenticated', c.oid, 'SELECT')
        then 'Expected authenticated SELECT'
      when e.browser_access = 'read'
        and has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        then 'Authenticated write or administrative privilege granted for read-only table'
      when e.browser_access = 'write'
        and not (has_table_privilege('authenticated', c.oid, 'INSERT')
          and has_table_privilege('authenticated', c.oid, 'UPDATE')
          and has_table_privilege('authenticated', c.oid, 'DELETE'))
        then 'Expected authenticated INSERT, UPDATE and DELETE'
      when e.browser_access = 'write'
        and has_table_privilege('authenticated', c.oid, 'TRUNCATE,REFERENCES,TRIGGER')
        then 'Unexpected authenticated administrative privilege granted'
      when e.migration in ('002', '003', '004')
        and not (has_table_privilege('service_role', c.oid, 'SELECT')
          and has_table_privilege('service_role', c.oid, 'INSERT')
          and has_table_privilege('service_role', c.oid, 'DELETE')
          and (e.object_name = 'pr_attempts'
            or has_table_privilege('service_role', c.oid, 'UPDATE')))
        then 'Service role lacks table privileges required by backend operations'
      when e.browser_access in ('read', 'write') and not exists (
        select 1 from pg_catalog.pg_policy p
        join pg_catalog.pg_roles r on r.rolname = 'authenticated'
        where p.polrelid = c.oid and p.polroles = array[r.oid]
          and p.polpermissive and p.polqual is not null
          and (
            (e.browser_access = 'write' and p.polname = 'own_rows'
              and p.polcmd = '*' and p.polwithcheck is not null)
            or (e.browser_access = 'read' and p.polcmd = 'r'
              and p.polname = case when e.object_name = 'review_context'
                then 'own_context' else 'own_read' end)
          )
      ) then 'Expected authenticated ownership policy is absent or incomplete'
      when e.browser_access in ('read', 'write') and exists (
        select 1 from pg_catalog.pg_policy p
        join pg_catalog.pg_roles r on r.rolname = 'authenticated'
        where p.polrelid = c.oid and p.polpermissive
          and (0::oid = any(p.polroles) or r.oid = any(p.polroles))
          and p.polname <> case
            when e.browser_access = 'write' then 'own_rows'
            when e.object_name = 'review_context' then 'own_context'
            else 'own_read' end
      ) then 'Additional permissive browser policy requires review'
    end as detail
  ) problem
), function_checks as (
  select e.migration, 'function' as object_type, e.signature as object_name,
    case when p.oid is null then 'MISSING'
         when has_function_privilege('anon', p.oid, 'EXECUTE') then 'CHECK'
         when e.allowed_role = 'service_role'
           and has_function_privilege('authenticated', p.oid, 'EXECUTE') then 'CHECK'
         when not has_function_privilege(e.allowed_role, p.oid, 'EXECUTE') then 'CHECK'
         else 'OK' end as status,
    case when p.oid is null then 'Expected public function'
         when has_function_privilege('anon', p.oid, 'EXECUTE') then 'Anonymous EXECUTE granted'
         when e.allowed_role = 'service_role'
           and has_function_privilege('authenticated', p.oid, 'EXECUTE') then 'Authenticated EXECUTE granted for restricted function'
         when not has_function_privilege(e.allowed_role, p.oid, 'EXECUTE') then 'Expected EXECUTE for ' || e.allowed_role
         else 'Expected EXECUTE grants' end as detail
  from expected_functions e
  left join pg_catalog.pg_proc p
    on p.oid = to_regprocedure('public.' || e.signature)
), index_checks as (
  select e.migration, 'index' as object_type, e.object_name,
    case when i.indexrelid is null then 'MISSING'
         when not i.indisvalid or not i.indisready then 'CHECK'
         when not definition.matches then 'CHECK'
         else 'OK' end as status,
    case when i.indexrelid is null then 'Expected public index'
         when not i.indisvalid or not i.indisready then 'Index is invalid or unfinished'
         when not definition.matches then 'Index table, keys or ordering differ from the migration'
         else 'Expected index table, keys and ordering; valid and ready' end as detail
  from expected_indexes e
  left join pg_catalog.pg_index i
    on i.indexrelid = to_regclass('public.' || e.object_name)
  left join pg_catalog.pg_class index_class on index_class.oid = i.indexrelid
  left join pg_catalog.pg_am am on am.oid = index_class.relam
  cross join lateral (
    select coalesce(
      i.indrelid = to_regclass('public.' || e.table_name)
        and am.amname = 'btree'
        and i.indpred is null
        and i.indnatts = i.indnkeyatts
        -- B-tree option bits: descending (1), nulls first (2).
        and e.ordering = (
          select array_agg(k.option::integer order by k.position)
          from unnest(i.indoption) with ordinality as k(option, position)
        )
        and e.key_columns = (
          select array_agg(a.attname::text order by k.position)
          from unnest(i.indkey) with ordinality as k(attnum, position)
          left join pg_catalog.pg_attribute a
            on a.attrelid = i.indrelid and a.attnum = k.attnum
        ), false
    ) as matches
  ) definition
), trigger_checks as (
  -- pg_trigger.tgtype: row(1), before(2), delete(8), update(16).
  select e.migration, 'trigger' as object_type,
    e.table_name || '.' || e.trigger_name as object_name,
    case when t.oid is null then 'MISSING'
         when t.tgenabled not in ('O', 'A') or t.tgtype <> e.event_type
           or t.tgfoid is distinct from to_regprocedure('public.' || e.function_name)
           then 'CHECK'
         else 'OK' end as status,
    case when t.oid is null then 'Expected table trigger'
         when t.tgenabled not in ('O', 'A') then 'Trigger is disabled for normal writes'
         when t.tgtype <> e.event_type then 'Trigger timing or events differ from the migration'
         when t.tgfoid is distinct from to_regprocedure('public.' || e.function_name)
           then 'Trigger function differs from the migration'
         else 'Expected enabled trigger' end as detail
  from expected_triggers e
  left join pg_catalog.pg_trigger t
    on t.tgrelid = to_regclass('public.' || e.table_name)
    and t.tgname = e.trigger_name and not t.tgisinternal
)
select * from table_checks
union all
select * from function_checks
union all
select * from index_checks
union all
select * from trigger_checks
order by migration, object_type, object_name;
