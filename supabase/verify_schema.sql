-- Run this query in the Supabase SQL Editor before and after applying migrations.
-- It reads PostgreSQL catalog metadata only and returns one result set.
-- MISSING indicates an expected object is absent. CHECK indicates a mismatch.
-- OK confirms the listed catalog checks; also review migration history and test
-- account isolation before enabling repository indexing, workers, or billing.

with expected_tables (migration, object_name) as (
  values
    ('001', 'profiles'), ('001', 'user_preferences'),
    ('001', 'code_reviews'), ('001', 'review_findings'),
    ('002', 'github_repositories'), ('002', 'pull_requests'),
    ('002', 'webhook_events'), ('002', 'review_jobs'),
    ('002', 'pr_reviews'), ('002', 'pr_findings'), ('002', 'pr_attempts'),
    ('003', 'rag_jobs'), ('003', 'rag_files'),
    ('003', 'rag_cleanup'), ('003', 'review_context'),
    ('004', 'billing_accounts'), ('004', 'billing_events'), ('004', 'billing_usage')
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
), expected_indexes (migration, object_name) as (
  values
    ('005', 'rag_cleanup_owner'), ('005', 'rag_cleanup_index_due'),
    ('005', 'billing_events_owner'), ('005', 'pr_history_page')
), table_checks as (
  select e.migration, 'table' as object_type, e.object_name,
    case when c.oid is null then 'MISSING'
         when not c.relrowsecurity then 'CHECK'
         else 'OK' end as status,
    case when c.oid is null then 'Expected public table'
         when not c.relrowsecurity then 'Row-level security is disabled'
         else 'Row-level security enabled' end as detail
  from expected_tables e
  left join pg_catalog.pg_class c
    on c.oid = to_regclass('public.' || e.object_name)
    and c.relkind in ('r', 'p')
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
         else 'OK' end as status,
    case when i.indexrelid is null then 'Expected public index'
         when not i.indisvalid or not i.indisready then 'Index is invalid or unfinished'
         else 'Index is valid and ready' end as detail
  from expected_indexes e
  left join pg_catalog.pg_index i
    on i.indexrelid = to_regclass('public.' || e.object_name)
)
select * from table_checks
union all
select * from function_checks
union all
select * from index_checks
order by migration, object_type, object_name;
