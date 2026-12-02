-- Phase 3 billing (docs/product-logic.md section 3): Stripe (web) and RevenueCat (iOS/Android) both converge on
-- public.entitlements through public.billing_subscriptions. Writes only through service-role RPCs.

alter table public.entitlements add column is_trial boolean not null default false;

alter table public.billing_events
  add column error    text,
  add column attempts smallint not null default 0 check (attempts >= 0);
-- provider event ids are only unique per provider
alter table public.billing_events drop constraint billing_events_pkey;
alter table public.billing_events add constraint billing_events_pkey primary key (provider, id);
create index billing_events_user_idx on public.billing_events (user_id) where user_id is not null;

create table public.billing_subscriptions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  provider       text not null check (provider in ('stripe', 'revenuecat', 'manual')),
  external_id    text not null check (char_length(external_id) between 1 and 200),
  store          text not null check (store in ('app_store', 'play_store', 'stripe', 'promotional')),
  product_id     text check (char_length(product_id) <= 200),
  billing_period public.billing_period,
  status         text not null check (status in ('active', 'grace_period', 'billing_issue', 'canceled', 'expired')),
  is_trial       boolean not null default false,
  period_end     timestamptz,
  will_renew     boolean not null default false,
  environment    text not null default 'production' check (environment in ('production', 'sandbox')),
  last_event_at  timestamptz not null default '-infinity',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (provider, external_id),
  check (period_end is not null or store = 'promotional')
);
create index billing_subscriptions_user_idx on public.billing_subscriptions (user_id);
create trigger billing_subscriptions_updated_at before update on public.billing_subscriptions
  for each row execute function private.set_updated_at();

alter table public.billing_subscriptions enable row level security;
revoke all on public.billing_subscriptions from anon, authenticated;
grant select on public.billing_subscriptions to authenticated;
create policy billing_subscriptions_select on public.billing_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

create function private.subscription_is_effective(p_status text, p_period_end timestamptz, p_store text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(
    p_status in ('active', 'grace_period', 'canceled')
    and case when p_store = 'promotional' then coalesce(p_period_end, 'infinity'::timestamptz) > now()
             else p_period_end > now() end,
    false);
$$;

create function private.recompute_entitlement(p_user_id uuid)
returns public.entitlements language plpgsql security definer set search_path = '' as $$
declare
  v_best public.billing_subscriptions;
  v_row  public.entitlements;
begin
  perform pg_advisory_xact_lock(hashtextextended('billing:' || p_user_id::text, 0));
  insert into public.entitlements (user_id) values (p_user_id) on conflict (user_id) do nothing;

  select * into v_best from public.billing_subscriptions s
  where s.user_id = p_user_id
  order by private.subscription_is_effective(s.status, s.period_end, s.store) desc,
           coalesce(s.period_end, 'infinity'::timestamptz) desc,
           s.updated_at desc
  limit 1;

  if v_best.id is null then
    update public.entitlements
    set plan = 'free', billing_period = null, store = null, product_id = null, status = 'active',
        current_period_end = null, will_renew = false, is_trial = false, stripe_subscription_id = null
    where user_id = p_user_id
    returning * into v_row;
  else
    update public.entitlements
    set plan = case when private.subscription_is_effective(v_best.status, v_best.period_end, v_best.store)
                    then 'pro'::public.plan else 'free'::public.plan end,
        billing_period = v_best.billing_period,
        store = v_best.store,
        product_id = v_best.product_id,
        status = v_best.status,
        current_period_end = v_best.period_end,
        will_renew = v_best.will_renew,
        is_trial = v_best.is_trial,
        stripe_subscription_id = case when v_best.provider = 'stripe' then v_best.external_id end
    where user_id = p_user_id
    returning * into v_row;
  end if;
  return v_row;
end $$;

-- Returns true when the event must be processed, false for a duplicate delivery of a processed event.
create function public.billing_begin_event(
  p_provider text, p_event_id text, p_type text, p_payload jsonb, p_user_id uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if p_provider not in ('stripe', 'revenuecat') or coalesce(p_event_id, '') = '' then
    raise exception 'invalid_event' using errcode = '22023';
  end if;
  select u.id into v_user from auth.users u where u.id = p_user_id;
  insert into public.billing_events as b (id, provider, user_id, type, payload, attempts)
  values (p_event_id, p_provider, v_user, left(coalesce(p_type, 'unknown'), 100), coalesce(p_payload, '{}'), 1)
  on conflict (provider, id) do update
    set attempts = b.attempts + 1, error = null, user_id = coalesce(excluded.user_id, b.user_id)
    where b.processed_at is null;
  return found;
end $$;

-- p_final = false keeps the event re-processable (the route answered 5xx and the provider will retry).
create function public.billing_finish_event(
  p_provider text, p_event_id text, p_error text default null, p_final boolean default true, p_user_id uuid default null)
returns void language sql security definer set search_path = '' as $$
  update public.billing_events b
  set processed_at = case when p_final then now() end,
      error        = left(p_error, 1000),
      user_id      = coalesce((select u.id from auth.users u where u.id = p_user_id), b.user_id)
  where b.provider = p_provider and b.id = p_event_id;
$$;

-- Upsert one store subscription (SubscriptionSnapshot JSON) and recompute the entitlement.
create function public.billing_upsert_subscription(p_user_id uuid, p_sub jsonb)
returns public.entitlements language plpgsql security definer set search_path = '' as $$
declare
  v_old uuid;
  v_row public.entitlements;
begin
  if p_user_id is null or not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  if coalesce(p_sub ->> 'provider', '') = '' or coalesce(p_sub ->> 'external_id', '') = '' then
    raise exception 'invalid_subscription' using errcode = '22023';
  end if;

  select s.user_id into v_old from public.billing_subscriptions s
  where s.provider = p_sub ->> 'provider' and s.external_id = p_sub ->> 'external_id';

  insert into public.billing_subscriptions as s (
    user_id, provider, external_id, store, product_id, billing_period, status, is_trial,
    period_end, will_renew, environment, last_event_at)
  values (
    p_user_id, p_sub ->> 'provider', p_sub ->> 'external_id', p_sub ->> 'store', p_sub ->> 'product_id',
    (p_sub ->> 'billing_period')::public.billing_period, p_sub ->> 'status',
    coalesce((p_sub ->> 'is_trial')::boolean, false), (p_sub ->> 'period_end')::timestamptz,
    coalesce((p_sub ->> 'will_renew')::boolean, false), coalesce(p_sub ->> 'environment', 'production'),
    coalesce((p_sub ->> 'event_at')::timestamptz, now()))
  on conflict (provider, external_id) do update set
    user_id = excluded.user_id, store = excluded.store, product_id = excluded.product_id,
    billing_period = excluded.billing_period, status = excluded.status, is_trial = excluded.is_trial,
    period_end = excluded.period_end, will_renew = excluded.will_renew, environment = excluded.environment,
    last_event_at = excluded.last_event_at
  where s.last_event_at <= excluded.last_event_at;      -- an older event never overwrites newer state

  v_row := private.recompute_entitlement(p_user_id);
  if v_old is not null and v_old <> p_user_id then perform private.recompute_entitlement(v_old); end if;
  return v_row;
end $$;

create function public.billing_link_stripe_customer(p_user_id uuid, p_customer_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  insert into public.entitlements (user_id) values (p_user_id) on conflict (user_id) do nothing;
  update public.entitlements set stripe_customer_id = p_customer_id where user_id = p_user_id;
exception when unique_violation then
  raise exception 'customer_in_use' using errcode = 'P0001';
end $$;

-- RevenueCat TRANSFER: the store account's purchases moved to another app user.
create function public.billing_transfer_subscriptions(p_provider text, p_from_user uuid, p_to_user uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not exists (select 1 from auth.users u where u.id = p_to_user) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  update public.billing_subscriptions set user_id = p_to_user
  where provider = p_provider and user_id = p_from_user;
  get diagnostics v_n = row_count;
  if exists (select 1 from auth.users u where u.id = p_from_user) then
    perform private.recompute_entitlement(p_from_user);
  end if;
  perform private.recompute_entitlement(p_to_user);
  return v_n;
end $$;

-- Support / App Review: Pro until p_until (null = open-ended).
create function public.billing_grant_promotional(p_user_id uuid, p_until timestamptz, p_note text)
returns public.entitlements language sql security definer set search_path = '' as $$
  select public.billing_upsert_subscription(p_user_id, jsonb_build_object(
    'provider', 'manual',
    'external_id', 'promo:' || p_user_id::text || ':' || left(coalesce(nullif(btrim(p_note), ''), 'grant'), 60),
    'store', 'promotional', 'status', 'active', 'period_end', p_until, 'will_renew', false,
    'event_at', now()));
$$;

-- Existing Pro entitlements (seed, manual grants) become subscription rows so a recompute keeps them.
insert into public.billing_subscriptions (user_id, provider, external_id, store, product_id, billing_period,
                                          status, period_end, will_renew)
select e.user_id,
       case e.store when 'stripe' then 'stripe' when 'promotional' then 'manual' else 'revenuecat' end,
       coalesce(e.stripe_subscription_id, 'legacy:' || e.user_id::text),
       e.store, e.product_id, e.billing_period, e.status, e.current_period_end, e.will_renew
from public.entitlements e
where e.plan = 'pro' and e.store is not null
  and (e.current_period_end is not null or e.store = 'promotional')
on conflict (provider, external_id) do nothing;

revoke execute on function
  private.subscription_is_effective(text, timestamptz, text), private.recompute_entitlement(uuid),
  public.billing_begin_event(text, text, text, jsonb, uuid),
  public.billing_finish_event(text, text, text, boolean, uuid),
  public.billing_upsert_subscription(uuid, jsonb), public.billing_link_stripe_customer(uuid, text),
  public.billing_transfer_subscriptions(text, uuid, uuid), public.billing_grant_promotional(uuid, timestamptz, text)
from public, anon, authenticated;
grant execute on function
  private.subscription_is_effective(text, timestamptz, text), private.recompute_entitlement(uuid),
  public.billing_begin_event(text, text, text, jsonb, uuid),
  public.billing_finish_event(text, text, text, boolean, uuid),
  public.billing_upsert_subscription(uuid, jsonb), public.billing_link_stripe_customer(uuid, text),
  public.billing_transfer_subscriptions(text, uuid, uuid), public.billing_grant_promotional(uuid, timestamptz, text)
to service_role;
