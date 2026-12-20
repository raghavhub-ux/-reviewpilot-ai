-- Day 8. Supabase provides auth.users and the service_role, authenticated and anon roles.
-- No browser grants. Server routes derive p_user_id from the verified account or job owner.
begin;

create table public.billing_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text unique check (length(stripe_customer_id) between 1 and 255),
  stripe_subscription_id text unique check (length(stripe_subscription_id) between 1 and 255),
  status text not null default 'free' check (length(status) between 1 and 64),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_event_created bigint not null default 0 check (stripe_event_created >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only retain the event identifiers needed for replay protection, never a Stripe payload.
create table public.billing_events (
  event_id text primary key check (length(event_id) between 1 and 255),
  user_id uuid not null references public.billing_accounts(user_id) on delete cascade,
  received_at timestamptz not null default now()
);

-- A row counts against the shared monthly budget while held, and permanently on success.
-- Deleting an individual review does not refund monthly usage.
create table public.billing_usage (
  ticket uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.billing_accounts(user_id) on delete cascade,
  kind text not null check (kind in ('file','pr','insight')),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index billing_month on public.billing_usage (user_id, started_at);
create index billing_held on public.billing_usage (user_id, started_at) where completed_at is null;

do $$
declare t text;
begin
  foreach t in array array['billing_accounts','billing_events','billing_usage'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select, insert, update, delete on public.%I to service_role',t);
  end loop;
end $$;

-- Customer ownership is established by checkout, never supplied by a webhook's metadata.
-- The webhook handler resolves the current Stripe subscription before calling this RPC.
create function public.apply_billing_event(
  p_event_id text, p_created bigint, p_customer_id text, p_subscription_id text,
  p_status text, p_period_end timestamptz, p_cancel_at_period_end boolean
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  account public.billing_accounts%rowtype;
begin
  if p_created is null or p_created <= 0 or p_subscription_id is null then
    raise exception 'Invalid subscription event';
  end if;
  select * into account from public.billing_accounts
    where stripe_customer_id = p_customer_id for update;
  if not found then raise exception 'Unknown billing customer'; end if;
  insert into public.billing_events(event_id,user_id)
    values(p_event_id,account.user_id) on conflict do nothing;
  if not found then return 'duplicate'; end if;
  if p_created < account.stripe_event_created then return 'stale'; end if;
  if account.stripe_subscription_id is not null then
    if account.stripe_subscription_id <> p_subscription_id and
       (account.status not in ('canceled','incomplete_expired') or
        p_status in ('canceled','incomplete_expired')) then
      return 'ignored';
    end if;
    -- A terminated subscription cannot be reactivated by an out-of-order delivery.
    if account.stripe_subscription_id = p_subscription_id and
      account.status in ('canceled','incomplete_expired') then
      return 'ignored';
    end if;
  end if;
  update public.billing_accounts set
    stripe_subscription_id = p_subscription_id, status = p_status,
    current_period_end = p_period_end, cancel_at_period_end = p_cancel_at_period_end,
    stripe_event_created = p_created, updated_at = now()
  where user_id = account.user_id;
  return 'applied';
end $$;

-- Only successful jobs contribute to breakdown/used. Pending slots are reported separately.
-- The current month starts at midnight UTC, independent of the DB and browser time zones.
create function public.billing_snapshot(p_user_id uuid,p_free_limit integer,p_pro_limit integer)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  month_utc timestamp := date_trunc('month',now() at time zone 'UTC');
  start_at timestamptz := month_utc at time zone 'UTC';
  end_at timestamptz := (month_utc + interval '1 month') at time zone 'UTC';
  pro boolean;
begin
  if p_user_id is null or p_free_limit is null or p_pro_limit is null or
     p_free_limit < 1 or p_pro_limit < p_free_limit then
    raise exception 'Invalid usage configuration';
  end if;
  select exists(select 1 from public.billing_accounts
    where user_id = p_user_id and stripe_customer_id is not null
      and stripe_subscription_id is not null and status in ('active','trialing')
      and current_period_end > now()) into pro;
  return (select jsonb_build_object(
    'periodStart',start_at,'periodEnd',end_at,
    'plan',case when pro then 'pro' else 'free' end,
    'limit',case when pro then p_pro_limit else p_free_limit end,
    'used',count(completed_at),
    'pending',count(*) filter (where completed_at is null and started_at > now() - interval '10 minutes'),
    'breakdown',jsonb_build_object(
      'file',count(completed_at) filter (where kind='file'),
      'pr',count(completed_at) filter (where kind='pr'),
      'insight',count(completed_at) filter (where kind='insight')
    )
  ) from public.billing_usage
    where user_id=p_user_id and started_at >= start_at and started_at < end_at);
end $$;

-- Serialize reservations and entitlement updates per user, across processes and workers.
create function public.reserve_billing_usage(
  p_user_id uuid, p_kind text, p_free_limit integer, p_pro_limit integer
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  state jsonb;
  reservation uuid;
begin
  insert into public.billing_accounts(user_id) values(p_user_id) on conflict do nothing;
  perform 1 from public.billing_accounts where user_id=p_user_id for update;
  delete from public.billing_usage where user_id=p_user_id and completed_at is null
    and started_at <= now() - interval '10 minutes';
  state := public.billing_snapshot(p_user_id,p_free_limit,p_pro_limit);
  if (state->>'used')::integer + (state->>'pending')::integer >= (state->>'limit')::integer then
    return null;
  end if;
  insert into public.billing_usage(user_id,kind) values(p_user_id,p_kind)
    returning ticket into reservation;
  return reservation;
end $$;

-- Finalization is idempotent. A later release cannot erase a recorded success.
create function public.finish_billing_usage(p_user_id uuid,p_ticket uuid,p_success boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_success then
    update public.billing_usage set completed_at=now()
      where ticket=p_ticket and user_id=p_user_id and completed_at is null
        and started_at > now() - interval '10 minutes';
    if found then return true; end if;
    return exists(select 1 from public.billing_usage
      where ticket=p_ticket and user_id=p_user_id and completed_at is not null);
  elsif p_success = false then
    delete from public.billing_usage where ticket=p_ticket and user_id=p_user_id and completed_at is null;
    return true;
  end if;
  return false;
end $$;

revoke execute on function
  public.apply_billing_event(text,bigint,text,text,text,timestamptz,boolean),
  public.billing_snapshot(uuid,integer,integer),
  public.reserve_billing_usage(uuid,text,integer,integer),
  public.finish_billing_usage(uuid,uuid,boolean)
from public,anon,authenticated;
grant execute on function
  public.apply_billing_event(text,bigint,text,text,text,timestamptz,boolean),
  public.billing_snapshot(uuid,integer,integer),
  public.reserve_billing_usage(uuid,text,integer,integer),
  public.finish_billing_usage(uuid,uuid,boolean)
to service_role;

commit;
