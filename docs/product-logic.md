# Stoodley product logic (Phase 3)

Free vs Pro, billing, usage refunds, the study planner, FSRS, streaks, badges and push notifications.
Companion to `docs/database.md` (schema, RLS, RPCs) and `docs/ai-pipeline.md` (jobs, dispatch, workers).
Where this document disagrees with those two on a Phase 3 topic, **this document wins**.

Frozen contracts live in code and must not be edited by builders (report a mismatch instead):

| Contract | File |
|---|---|
| DB types for every Phase 3 table, column and RPC | `packages/core/src/database.types.ts` |
| Billing constants, `SubscriptionSnapshot`, route bodies | `packages/core/src/billing.ts` |
| Notification kinds, `notification_log.data` shapes, `PushData`, settings | `packages/core/src/notifications.ts` |
| Planner `PlanInsights`, re-plan reasons | `packages/core/src/plan.ts` |
| Core barrels (`index.ts`, `queries/index.ts`) | architect |
| `PushSender` + Expo implementation | `workers/src/lib/push.ts` |
| `FakePushSender`, `fakeExpoToken` | `workers/src/lib/testing/fake-push.ts` |
| Task ids, concurrency, machines | `workers/src/lib/contracts.ts` (`NOTIFICATION_TASK_IDS`), `workers/src/lib/trigger/limits.ts` (`plan`, `notifications`) |
| Server env names | `workers/src/lib/env.ts`, `.env.example` |
| `generate_plan` job input | `workers/src/lib/jobs.ts` `jobInputSchemas.generate_plan` (`{ exam_id?: uuid \| null, reason?: string }`) |

Stub files whose **signatures** are frozen and whose bodies the builders write: `packages/core/src/fsrs.ts` (B),
`packages/core/src/queries/billing.ts` (A), `packages/core/src/queries/notifications.ts` (C),
`packages/core/src/usage.ts` + `queries/usage.ts` (D, already working; D adds tests and may add helpers).

New dependencies (installed, exact pins; **builders never run `npm install`**): `ts-fsrs 6.0.1` (packages/core),
`stripe 23.2.0` (apps/web, API version `2026-11-18.endive`), `expo-server-sdk 8.0.0` (workers),
`vitest 5.1.2` (packages/core dev, `npm test --workspace @stoodley/core`).

---

## 1. Decisions at a glance

| Concern | Decision |
|---|---|
| Free limits | Unchanged: 2 active courses, 5 uploads / month, 30 min lecture recording / month, 10 tutor messages / day, 10 generations / day, no podcasts, no written tests. Pro: unlimited. |
| "Flashcards & quizzes: Basic" (paywall) | Interpreted as the 10 generations / day cap. No extra metric (open question 1). |
| Enforcement | Only in SQL (RPCs / triggers) before work is queued. Clients pre-check with `get_usage()` + `canUse()`; the server's `quota_exceeded` (`hint = 'upgrade'`, JSON `detail`) opens the paywall. |
| Usage refunds | Charged at request time. A job that fails permanently is refunded **once**, except failures caused by the learner (`quota_exceeded`, `not_found`). Charges are snapshotted on the job row at insert. |
| Billing sources | RevenueCat (App Store + Play) and Stripe (web) webhooks in apps/web; both write `billing_subscriptions` (one row per store subscription) and `private.recompute_entitlement` derives the single `entitlements` row. |
| Two stores at once | Pro if **any** subscription is effective; the one with the latest access end wins the display. Web checkout is refused (409) while another store's Pro is active. |
| Webhook safety | Verified signature (Stripe) / shared secret (RevenueCat), idempotency by `(provider, event id)` in `billing_events`, service-role RPCs only, out-of-order guard (`last_event_at`). Stripe events re-fetch the subscription (snapshot), so order does not matter. |
| Planner | Deterministic algorithm in the `generate-plan` Trigger.dev task. **No Claude**: topic names and set titles already make good session titles, and a model adds cost, latency and non-determinism for no visible gain. |
| Re-plans | Global (every upcoming exam at once) on exam insert/update/delete, settings change, course archive, the "Re-plan" button, and nightly at 03:00 local. Learner-edited sessions become manual and are never overwritten. |
| FSRS | ts-fsrs 6 `DefaultScheduler({ version: 'FSRS-6', enableFuzz: false, ... })` in `packages/core` (one implementation for phone + web, offline), bound-checked again in `record_card_review`. |
| Badges | 14: the 4 from the design + 10 proposals, all attainable on Free. Awarded only in SQL. |
| Notifications | SQL producers write an outbox (`notification_log`); a Trigger.dev drain task sends with expo-server-sdk; invalid tokens are deleted on `DeviceNotRegistered` (tickets and receipts). Quiet hours default 22:00-07:00. |

---

## 2. Free vs Pro

### 2.1 Limits (`public.plan_limits`, unchanged)

| Metric | Free | Pro | Period (`private.metric_period`) | Paywall row |
|---|---|---|---|---|
| `courses` | 2 | unlimited | total (active, non-archived) | Courses 2 / Unlimited |
| `uploads` | 5 | unlimited | calendar month, UTC | Uploads / month 5 / Unlimited |
| `lecture_seconds` | 1800 | unlimited | calendar month, UTC | Lecture recording 30 min / Unlimited |
| `tutor_messages` | 10 | unlimited | day, UTC | AI Tutor chat 10 / day / Unlimited |
| `generations` | 10 | unlimited | day, UTC | Flashcards & quizzes Basic / Unlimited |
| `podcasts` | 0 | unlimited | month | Podcasts & written tests — / Included |
| `written_tests` | 0 | unlimited | month | (same row) |

Downgrade (Pro -> Free): nothing is deleted or archived. Existing podcasts / written tests stay playable and
gradable (grading has no quota). Over-limit courses stay active; creating or un-archiving one is refused.
The tutor works on any active course.

### 2.2 Enforcement matrix (all server-side; nothing new here except refunds)

| Gated action | Enforced in | Metric(s) | Charged when | Refundable |
|---|---|---|---|---|
| Create / un-archive course | trigger `courses_limit` (`private.enforce_course_limit`) | courses | n/a (counted live) | n/a |
| Upload a file | `create_material` pre-check, `finish_material_upload` charge | uploads | finish | yes (job `process_material` fails) |
| Typed notes | `create_material` (kind `text`) | uploads | create | yes |
| Record lecture | `create_material` pre-check, `/api/deepgram/token` (remaining seconds), `finish_material_upload` charge | lecture_seconds | finish (`p_duration_seconds`) | yes, unless `quota_exceeded` (real length >> reported) |
| Generate study set | `request_generation` per output | generations (+ podcasts / written_tests) | request | yes |
| Tutor message | `send_tutor_message` (called by `POST /api/tutor`) | tutor_messages | send | yes (reply job fails) |
| Grade written answer | none (the test itself was charged) | – | – | – |
| Re-plan | `request_replan` (1 / minute) | none | – | – |

### 2.3 How clients read usage

- `public.get_usage()` **v2** (migration D) returns, additively to v1:
  `is_trial`, and per metric `remaining` (null = unlimited), `resets_at` (UTC timestamptz, null for `total`) and
  `month_used` (sum of the metric's counters since the start of the UTC month; for `courses` the active count).
  "Usage this month" on the subscription screen reads `month_used` (tutor messages and generations are daily
  quotas but the screen shows monthly totals).
- `packages/core/src/usage.ts`: `FEATURE_METRICS`, `canUse(usage, feature, amount?)`, `hasQuota`, `remaining`,
  `quotaFromError(err)`. `canUse('podcast')` checks `generations` and `podcasts`; `proOnly` is true when the
  blocking limit is 0 (show "Pro" instead of "x left").
- Every RPC failure with `message = 'quota_exceeded'` carries `detail = {"metric","limit","used","plan"}` and
  `hint = 'upgrade'`; core turns it into `StoodleyError.quota`. Routes in apps/web map it to HTTP 402 with the same JSON.
- `getUsage()` / `listPlanLimits()` moved from `queries/progress.ts` to `queries/usage.ts` (same names and exports).

---

## 3. Billing (builder A)

### 3.1 Model

```
App Store / Play --> RevenueCat --webhook--> POST /api/billing/revenuecat/webhook --+
                                                                                     +--> billing_upsert_subscription(user, snapshot)
Stripe Checkout / Portal --webhook--> POST /api/billing/stripe/webhook -------------+        |
                                                                                              v
                                       billing_subscriptions (1 row per store subscription) -> private.recompute_entitlement
                                                                                              -> entitlements (1 row per user)
                                                                                              -> private.effective_plan (quota)
```

- `billing_subscriptions` keeps every store's state; `entitlements` stays the single row the apps and quotas read.
- **Identity.** RevenueCat `app_user_id` **is** the Supabase user id: the app calls `Purchases.logIn(userId)` before
  showing the paywall (anonymous `$RCAnonymousID:` ids are never processed; such events are stored with
  `error = 'unknown_user'` and acknowledged). Resolution order for an RC event: `app_user_id`, then
  `original_app_user_id`, then `aliases[]`, the first one that is a UUID of an existing `auth.users` row.
  Stripe: Checkout creates (or reuses) the customer with `metadata.supabase_user_id`, links it with
  `billing_link_stripe_customer`, and sets `client_reference_id` and `subscription_data.metadata.supabase_user_id`.
  Webhook resolution: `subscription.metadata.supabase_user_id`, then `entitlements.stripe_customer_id`.
- **Promotional grants** (support, reviewers): `billing_grant_promotional(user, until, note)` (service role / SQL
  editor). Never edit `entitlements` by hand any more: the next recompute would overwrite it.

### 3.2 Effective entitlement (recompute rule)

A subscription is **effective** when `status in ('active','grace_period','canceled')` and `period_end > now()`
(`promotional` may have `period_end` null = open-ended). `recompute_entitlement` picks the winner ordered by
(effective desc, `coalesce(period_end, infinity)` desc, `updated_at` desc) and copies it into `entitlements`
(`plan = 'pro'` iff the winner is effective). No rows -> free defaults. `private.effective_plan` is unchanged and
still re-checks `period_end` on every quota call, so expiry needs no event.

### 3.3 Stripe (web)

Routes (apps/web, App Router route handlers, `POST` only, no `dynamic` / `runtime` exports: Node is the default and
`cacheComponents` is on; read `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` and
`03-api-reference/03-file-conventions/route.md` "Webhooks" first):

| Route | Auth | Behaviour |
|---|---|---|
| `POST /api/billing/checkout` `{ period }` | `Authorization: Bearer <supabase jwt>` (`bearerToken` + `createUserClient` + `getUserIdFromJwt`, as `/api/tutor`) | 409 `{error:'already_subscribed', store}` when the user's entitlement is effective Pro from any store. Reuse `entitlements.stripe_customer_id` or create a customer (`metadata.supabase_user_id`) and link it. Create a Checkout Session: `mode: 'subscription'`, `line_items: [{ price: STRIPE_PRICE_PRO_MONTHLY \| _YEARLY, quantity: 1 }]`, `customer`, `client_reference_id: userId`, `subscription_data.metadata.supabase_user_id`, `subscription_data.trial_period_days = STRIPE_TRIAL_DAYS` **only if** the user has no `billing_subscriptions` row at all, `allow_promotion_codes: true`, `success_url: ${APP_URL}/settings/subscription?checkout=success`, `cancel_url: ${APP_URL}/settings/subscription?checkout=canceled`. Use an idempotency key `checkout:<userId>:<period>:<minute bucket>`. 200 `{ url }`. Missing env -> 503 `billing_unavailable`. |
| `POST /api/billing/portal` | Bearer | 404 `no_billing_customer` without `stripe_customer_id`; else `billingPortal.sessions.create({ customer, return_url: ${APP_URL}/settings/subscription })` -> 200 `{ url }`. |
| `POST /api/billing/stripe/webhook` | `stripe-signature` header, `webhooks.constructEvent(await request.text(), sig, STRIPE_WEBHOOK_SECRET)` (raw body; 400 on failure) | See below. |

Webhook processing (every event):
1. Verify; `billing_begin_event('stripe', event.id, event.type, event, null)`; `false` -> 200 (duplicate).
2. Find the subscription id: `customer.subscription.*` -> `event.data.object.id`; `checkout.session.completed`
   -> `session.subscription` (also link `session.customer` to `session.client_reference_id`); `invoice.*` ->
   `invoice.parent.subscription_details.subscription` (API 2026-11-18: no top-level `invoice.subscription`).
3. **Re-fetch** `stripe.subscriptions.retrieve(id)` and map it (`SubscriptionSnapshot`, `provider 'stripe'`,
   `store 'stripe'`, `external_id = sub.id`, `event_at = now()`): period end is on the **item**
   (`sub.items.data[0].current_period_end`, seconds; there is no `sub.current_period_end` in this API version).

| Stripe `status` | Our `status` | `period_end` | `is_trial` |
|---|---|---|---|
| `trialing` | active | item `current_period_end` (= `trial_end`) | true |
| `active` | active (`canceled` when `cancel_at_period_end` or `cancel_at` set) | item `current_period_end` | false |
| `past_due` | grace_period | `min(item current_period_end, item current_period_start + 7 days)` (`BILLING_GRACE_DAYS = 7`) | false |
| `unpaid`, `incomplete` | billing_issue | item `current_period_end` | false |
| `canceled`, `incomplete_expired`, `paused` | expired | `ended_at` or now | false |

   `will_renew = status in ('trialing','active','past_due') and not cancel_at_period_end and cancel_at is null`;
   `billing_period` from `price.recurring.interval` (`month`/`year`), `product_id = price.id`.
4. `billing_upsert_subscription(userId, snapshot)`; unknown user -> finish with `error='unknown_customer'`, 200.
5. Refunds and disputes: `charge.refunded` with `amount_refunded >= amount`, and `charge.dispute.created`: resolve
   the customer -> user; for each of the user's effective Stripe subscriptions call
   `stripe.subscriptions.cancel(id, { prorate: false })` and upsert the snapshot with `status 'expired'`,
   `period_end = now`. (Partial refunds change nothing.)
6. `billing_finish_event(...)` with `p_final = true`; on an unexpected error `p_final = false`, `p_error`, and
   respond 500 so Stripe retries.

Subscribe the endpoint to: `checkout.session.completed`, `customer.subscription.created|updated|deleted|paused|resumed`,
`invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`. Everything else: record and 200.

### 3.4 RevenueCat (iOS / Android)

`POST /api/billing/revenuecat/webhook`: `Authorization` must equal `Bearer ${REVENUECAT_WEBHOOK_SECRET}`
(constant-time compare, 401 otherwise). Body `{ api_version, event }`. `billing_begin_event('revenuecat', event.id, event.type, body, userId?)`.
Snapshot: `provider 'revenuecat'`, `external_id = original_transaction_id` (fallback `rc:<app_user_id>:<product_id>`),
`store` from `event.store` (`APP_STORE`/`MAC_APP_STORE` -> app_store, `PLAY_STORE` -> play_store, `PROMOTIONAL` ->
promotional; anything else -> finish with `error 'unsupported_store'`, 200), `product_id`, `billing_period =
billingPeriodForProduct(product_id)`, `environment = SANDBOX ? 'sandbox' : 'production'` (sandbox is processed: App
Review buys in sandbox), `event_at = event_timestamp_ms`, `is_trial = period_type === 'TRIAL'`. Only events whose
`entitlement_ids` contain `PRO_ENTITLEMENT_ID` ('pro') (or is null for TRANSFER / TEST) change state.

| `event.type` | status | period_end | will_renew |
|---|---|---|---|
| `INITIAL_PURCHASE`, `RENEWAL`, `UNCANCELLATION`, `SUBSCRIPTION_EXTENDED`, `TEMPORARY_ENTITLEMENT_GRANT`, `REFUND_REVERSED` | active | `expiration_at_ms` | true (false for TEMPORARY_ENTITLEMENT_GRANT) |
| `CANCELLATION`, `cancel_reason = CUSTOMER_SUPPORT` (refund) | expired | `expiration_at_ms` (RC sets it to the refund time) or now | false |
| `CANCELLATION`, any other reason | canceled | `expiration_at_ms` | false |
| `BILLING_ISSUE` | grace_period if `grace_period_expiration_at_ms > now` (period_end = that) else billing_issue | see left | true |
| `EXPIRATION` | expired | `expiration_at_ms` | false |
| `SUBSCRIPTION_PAUSED` | unchanged status | `expiration_at_ms` | false |
| `PRODUCT_CHANGE` | no state change (the next `RENEWAL` carries the new product); record only | | |
| `TRANSFER` | `billing_transfer_subscriptions('revenuecat', from, to)` for each resolvable from/to pair | | |
| `TEST`, `NON_RENEWING_PURCHASE`, `INVOICE_ISSUANCE`, others | record only, 200 | | |

Out-of-order delivery is handled by `last_event_at` (an older event never overwrites a newer snapshot). RC retries
non-2xx responses, so a transient DB error returns 500 after `billing_finish_event(..., p_final => false)`.

### 3.5 Trials, renewals, cancel, expiry, refunds, billing issues: summary

| Situation | Result |
|---|---|
| Trial (store or Stripe) | `active`, `is_trial = true`, Pro until trial end; conversion = RENEWAL / `active` |
| Renewal | new `period_end` |
| Cancel (auto-renew off) | `canceled`, Pro until `period_end`, "You'll keep Pro until ..." |
| Expiry | `expired` (also implicit: `effective_plan` checks `period_end`) |
| Refund / chargeback | `expired` immediately (Stripe: also canceled at Stripe) |
| Billing issue with store grace | `grace_period`, Pro until grace end, app shows "Fix payment" |
| Billing issue, no grace | `billing_issue`, not Pro |
| Both stores | Pro if either is effective; latest `period_end` shown; web checkout refused while a store sub is active |

### 3.6 Migration A: `supabase/migrations/20261203000100_billing.sql`

```sql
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
```

---

## 4. Usage refunds (builder D)

Rules:
- Charges are snapshotted on the job at insert (`jobs.usage_charges = [{ metric, amount, period_start }]`) by a
  `BEFORE INSERT` trigger, from the same `private.period_start` the RPC used to bump the counter in the same
  transaction. `process_material`: recording -> `lecture_seconds` = `materials.duration_seconds` (set to
  `p_duration_seconds` just before the enqueue), other kinds -> `uploads 1`. `generate_study_set`: `generations 1`
  + `podcasts 1` / `written_tests 1` by `input.kind`. `tutor_reply`: `tutor_messages 1`. Others: `[]`.
  **Any future code path that inserts a job without charging must insert `usage_charges = '[]'`.**
- `refund_job_usage(job)` refunds only `status = 'failed'` jobs, once (`usage_refunded_at`), never when the error
  code (`split_part(error, ':', 1)`) is `quota_exceeded` or `not_found` (learner-caused), and decrements exactly the
  charged period's counter (floored at 0). Canceled jobs are never refunded.
- Called by `JobHandle.fail` (workers and the tutor route; best effort: log and continue on error, never throw)
  and inside `private.fail_stale_jobs` for every job it fails.

### 4.1 Migration D: `supabase/migrations/20261203000400_usage_refunds.sql`

```sql
-- Phase 3 usage refunds + get_usage v2 (docs/product-logic.md sections 2.3 and 4).

alter table public.jobs
  add column usage_charges     jsonb,           -- [{ metric, amount, period_start }] charged with this job
  add column usage_refunded_at timestamptz;

create function private.job_usage_charges(p_job public.jobs)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind    public.material_kind;
  v_seconds integer;
  v_out     jsonb := '[]'::jsonb;
begin
  case p_job.kind
    when 'process_material' then
      select m.kind, m.duration_seconds into v_kind, v_seconds from public.materials m where m.id = p_job.material_id;
      if v_kind = 'recording' then
        if coalesce(v_seconds, 0) > 0 then
          v_out := jsonb_build_array(jsonb_build_object('metric', 'lecture_seconds', 'amount', v_seconds,
                     'period_start', private.period_start(p_job.user_id, 'lecture_seconds')));
        end if;
      elsif v_kind is not null then
        v_out := jsonb_build_array(jsonb_build_object('metric', 'uploads', 'amount', 1,
                   'period_start', private.period_start(p_job.user_id, 'uploads')));
      end if;
    when 'generate_study_set' then
      v_out := jsonb_build_array(jsonb_build_object('metric', 'generations', 'amount', 1,
                 'period_start', private.period_start(p_job.user_id, 'generations')));
      if p_job.input ->> 'kind' = 'podcast' then
        v_out := v_out || jsonb_build_object('metric', 'podcasts', 'amount', 1,
                   'period_start', private.period_start(p_job.user_id, 'podcasts'));
      elsif p_job.input ->> 'kind' = 'written_test' then
        v_out := v_out || jsonb_build_object('metric', 'written_tests', 'amount', 1,
                   'period_start', private.period_start(p_job.user_id, 'written_tests'));
      end if;
    when 'tutor_reply' then
      v_out := jsonb_build_array(jsonb_build_object('metric', 'tutor_messages', 'amount', 1,
                 'period_start', private.period_start(p_job.user_id, 'tutor_messages')));
    else
      null;
  end case;
  return v_out;
end $$;

create function private.set_job_usage_charges()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.usage_charges is null then new.usage_charges := private.job_usage_charges(new); end if;
  return new;
end $$;
create trigger jobs_usage_charges before insert on public.jobs
  for each row execute function private.set_job_usage_charges();

create function private.refund_job_usage(p_job_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_job  public.jobs;
  v_code text;
  v_c    jsonb;
begin
  select * into v_job from public.jobs j where j.id = p_job_id for update;
  if not found then return jsonb_build_object('refunded', false, 'reason', 'not_found'); end if;
  if v_job.usage_refunded_at is not null then return jsonb_build_object('refunded', false, 'reason', 'already_refunded'); end if;
  if v_job.status <> 'failed' then return jsonb_build_object('refunded', false, 'reason', 'not_failed'); end if;
  v_code := split_part(coalesce(v_job.error, ''), ':', 1);
  if v_code in ('quota_exceeded', 'not_found') then
    return jsonb_build_object('refunded', false, 'reason', 'not_refundable', 'code', v_code);
  end if;

  for v_c in select value from jsonb_array_elements(coalesce(v_job.usage_charges, '[]'::jsonb)) loop
    update public.usage_counters u
    set used = greatest(u.used - (v_c ->> 'amount')::bigint, 0), updated_at = now()
    where u.user_id = v_job.user_id
      and u.metric = (v_c ->> 'metric')::public.usage_metric
      and u.period_start = (v_c ->> 'period_start')::date;
  end loop;
  update public.jobs set usage_refunded_at = now() where id = p_job_id;
  return jsonb_build_object('refunded', true, 'charges', coalesce(v_job.usage_charges, '[]'::jsonb));
end $$;

-- Service-role entry point for workers (JobHandle.fail) and apps/web (tutor route, via JobHandle).
create function public.refund_job_usage(p_job_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select private.refund_job_usage(p_job_id);
$$;

-- fail_stale_jobs (20261202000100) + a refund for every job it fails.
create or replace function private.fail_stale_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs; v_n integer := 0;
begin
  for v_job in
    select * from public.jobs j
    where (j.kind = 'tutor_reply' and j.status in ('queued', 'running') and j.updated_at < now() - interval '15 minutes')
       or (j.kind <> 'tutor_reply' and j.status = 'queued' and j.created_at < now() - interval '6 hours')
       or (j.kind <> 'tutor_reply' and j.status = 'running' and j.updated_at < now() - interval '2 hours')
    for update skip locked
  loop
    update public.jobs
    set status = 'failed', error = 'dispatch_timeout: no worker finished this job', finished_at = now()
    where id = v_job.id;
    case v_job.kind
      when 'process_material' then
        update public.materials set status = 'failed', error = 'dispatch_timeout'
        where id = v_job.material_id and status in ('uploaded', 'processing');
      when 'generate_study_set' then
        update public.study_sets set status = 'failed', error = 'dispatch_timeout'
        where id = v_job.study_set_id and status in ('queued', 'generating');
      when 'grade_test_answer' then
        update public.test_answers set status = 'failed', graded_at = now()
        where id = (v_job.input ->> 'test_answer_id')::uuid and status = 'submitted';
      when 'tutor_reply' then
        update public.tutor_messages set status = 'failed', error = 'dispatch_timeout'
        where id = (v_job.input ->> 'assistant_message_id')::uuid and status in ('pending', 'streaming');
      else null;
    end case;
    perform private.refund_job_usage(v_job.id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- get_usage v2: adds is_trial and per-metric remaining / resets_at / month_used (additive to v1).
create or replace function public.get_usage()
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_plan  public.plan;
  v_ent   public.entitlements;
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  v_plan := private.effective_plan(v_uid);
  select * into v_ent from public.entitlements e where e.user_id = v_uid;

  return jsonb_build_object(
    'plan', v_plan,
    'billing_period', v_ent.billing_period,
    'store', v_ent.store,
    'status', v_ent.status,
    'current_period_end', v_ent.current_period_end,
    'will_renew', v_ent.will_renew,
    'is_trial', coalesce((to_jsonb(v_ent) ->> 'is_trial')::boolean, false),   -- column added by migration A
    'metrics', (
      select jsonb_object_agg(x.metric, jsonb_build_object(
        'used', x.used,
        'limit', x.limit_value,                                     -- null = unlimited
        'period', x.period,
        'remaining', case when x.limit_value is null then null else greatest(x.limit_value - x.used, 0) end,
        'resets_at', case x.period
                       when 'day'   then (x.period_start + 1)::timestamp at time zone 'UTC'
                       when 'month' then (x.period_start + interval '1 month') at time zone 'UTC' end,
        'month_used', x.month_used))
      from (
        select m.metric, l.limit_value, private.metric_period(m.metric) as period,
               private.period_start(v_uid, m.metric) as period_start,
               case when m.metric = 'courses'
                    then (select count(*) from public.courses c where c.user_id = v_uid and not c.is_archived)
                    else coalesce((select u.used from public.usage_counters u
                                   where u.user_id = v_uid and u.metric = m.metric
                                     and u.period_start = private.period_start(v_uid, m.metric)), 0) end as used,
               case when m.metric = 'courses'
                    then (select count(*) from public.courses c where c.user_id = v_uid and not c.is_archived)
                    else coalesce((select sum(u.used) from public.usage_counters u
                                   where u.user_id = v_uid and u.metric = m.metric and u.period_start >= v_month), 0)
               end as month_used
        from unnest(enum_range(null::public.usage_metric)) as m(metric)
        left join public.plan_limits l on l.plan = v_plan and l.metric = m.metric) x)
  );
end $$;

revoke execute on function
  private.job_usage_charges(public.jobs), private.set_job_usage_charges(), private.refund_job_usage(uuid),
  public.refund_job_usage(uuid)
from public, anon, authenticated;
grant execute on function private.refund_job_usage(uuid), public.refund_job_usage(uuid) to service_role;
```

### 4.2 Worker wiring (`workers/src/lib/jobs.ts`, builder D)

`JobHandle.fail(err)`: after the status update and `markTargetFailed`, call
`refundJobUsage(this.db, this.id)` which does `db.rpc('refund_job_usage', { p_job_id })` and **swallows** errors
(log `console.warn` with the job id; FakeSupabase returns an error for unregistered RPCs, so existing tests stay
green). Export `refundJobUsage` from `jobs.ts` (barrel already re-exports `./jobs`). `failJobById` inherits it.
Do not refund in `claimJob`'s invalid-input path differently: it calls `fail()` too (invalid input is our fault ->
refunded).

---

## 5. Study planner (builder B)

### 5.1 Triggers (when a re-plan job is queued)

| Event | Mechanism | input |
|---|---|---|
| Exam insert / update of `starts_at` or `add_to_planner` | `private.enqueue_plan_for_exam` (replaced in `20261203000900`: calls `enqueue_replan(user, null, exam_id)`, global per-learner queued dedupe, never blocks the exam write on `too_many_jobs`) | `{exam_id}` (no `reason`) |
| Exam delete (with `add_to_planner`, future) | new trigger -> `private.enqueue_replan` (skipped during account deletion) | `{exam_id, reason:'exam_deleted'}` |
| `profiles.daily_goal_minutes` or `timezone` changed | new trigger, only if the learner has a planner exam | `{reason:'settings_changed'}` |
| `courses.is_archived` changed | new trigger, same condition | `{reason:'course_changed'}` |
| "Re-plan" button | `public.request_replan()` (max 1 per minute -> `too_many_requests`) | `{reason:'manual'}` |
| Nightly | pg_cron hourly `private.enqueue_daily_replans()` for learners at local hour 03, with a planner exam and no plan job in the last 20 h | `{reason:'daily'}` |

`private.enqueue_replan` never queues a second job while any `generate_plan` job of the learner is still `queued`.
`private.job_has_worker` now returns `kind <> 'tutor_reply'`, so `generate_plan` jobs are dispatched (to
`generate-plan`), counted in the 20-open-jobs limit and re-sent by the cron.

### 5.2 Algorithm (`workers/src/planner/**`, pure and deterministic)

`loadPlannerInput(db, userId, now)` -> `buildPlan(input)` -> `planner_replace_sessions(...)`.

Input (all for one learner; read with the admin client, scoped by `user_id`):
- profile: `timezone`, `daily_goal_minutes`, `daily_reminder_time`; `today` = local date of `now`.
- exams: `add_to_planner`, `starts_at > now`, course not archived; `examDay` = local date of `starts_at`.
  Horizon = `today .. min(max(examDay) - 1, today + 59)` (60 days max). No exam -> empty plan.
- courses of those exams (`mastery`), topics (`id, name, mastery`), ready study sets per course (`id, kind,
  title, created_at`) with the topics they cover (flashcards / quiz_questions / test_questions `topic_id`),
  lesson completion (`lesson_parts.completed_at`), flashcard due times (`due` of cards with `state <> 0`) and
  new-card counts per set.
- committed time: sessions with `day >= today` that are manual (`is_generated = false`) or done.

Per day `d` in the horizon:
1. `nearest` = days to the nearest exam after `d`. Intensity: `<= 3` -> 2.0, `<= 7` -> 1.5, `<= 14` -> 1.25, else 1.0.
   `capacity = min(round5(goal * intensity), 180) - committed(d)`, floor 0.
2. **Rest day**: local Sunday with `nearest > 3`: capacity `min(capacity, 15)`, flashcards due review only
   (title "Rest day · Light review" with kind `notes` when nothing is due). Listed in `insights.rest_days`.
3. Course weights for courses with an exam after `d`: `w = (1.2 - mastery/100) / sqrt(daysLeft)`. The day before a
   course's exam that course gets at least 60% of the capacity. Split capacity proportionally, round to 5 minutes,
   minimum block 10 minutes (smaller shares go to the heaviest course), at most 4 sessions per day including
   committed ones, at most 2 per course per day, session length <= 60.
4. Activity for a (course, day, minutes) block, first match wins:
   - `examDay - 3`: **"Full mock exam"** (written_test set if any, else quiz set), 45-60 min, may exceed capacity.
   - flashcards due by the end of `d` (projected from `due`; plus up to 10 new cards): `Flashcards · <set title>`,
     `clamp(ceil(0.4 * cards), 10, 25)` min, the set with most due cards.
   - weakest topic (lowest mastery) not planned in the previous 2 days: quiz set covering it -> `Quiz · <topic>`;
     lesson set with unfinished parts -> `Lesson · <set title>`; written_test set (only when `daysLeft <= 10`) ->
     `Written test · <topic>`; notes set -> `Notes review · <topic>`; podcast set (<= 15 min) -> `Podcast · <title>`.
   - fallback (no ready set): kind `notes`, no `study_set_id`, `Review notes · <course name>`; course listed in
     `insights.courses_without_material`.
5. Start times: from `daily_reminder_time` (or the end of the last committed session that day if later), 10-minute
   gaps, never after 22:00 (shift earlier, not before 07:00).
6. `exam_id` = the course's nearest exam; `is_generated = true`; titles <= 120 chars.
7. Insights (`PlanInsights`): exams, weakest topic + first day it is planned ("Weakest topic: Electron transport
   chain. Added to Friday."), minutes per day, rest days, courses without material.

Same input -> same output (no `Math.random`, no clock reads inside `buildPlan`; `now` is an input).

### 5.3 Task `generate-plan` (`workers/src/trigger/generate-plan.ts`)

```ts
export const generatePlan = task({
  id: TASK_IDS.generatePlan,                    // 'generate-plan'
  concurrency: TASK_CONCURRENCY.plan,           // perKey 1 (user_id), total 10
  machine: TASK_MACHINES.plan,
  onFailure: onJobFailureWith(adminDb),
  run: (payload: JobPayload, { ctx }) =>
    runJob({ kind: 'generate_plan', jobId: payload.jobId, ctx, db: adminDb() }, (job) => generatePlanJob({ db: adminDb() }, job)),
});
```

Use `adminDb()` only (never `workerDeps()`: it would require AI keys). Output
`{ sessions, from_day, horizon_end, exams, algorithm_version }`. The learner deleted everything mid-run -> 0 rows, fine.

### 5.4 Migration B: `supabase/migrations/20261203000200_planner.sql`

```sql
-- Phase 3 planner + FSRS hardening (docs/product-logic.md sections 5 and 6).

-- generate_plan now has a Trigger.dev task: only tutor_reply is produced outside Trigger.dev.
create or replace function private.job_has_worker(p_kind public.job_kind)
returns boolean language sql immutable set search_path = '' as $$
  select p_kind <> 'tutor_reply';
$$;

-- One row per learner: what the last planner run produced (header + insights). Server-only writes.
create table public.study_plans (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  generated_at       timestamptz not null default now(),
  from_day           date not null,
  horizon_end        date,
  exam_count         smallint not null default 0 check (exam_count >= 0),
  daily_goal_minutes smallint not null,
  session_count      integer not null default 0 check (session_count >= 0),
  insights           jsonb not null default '{}' check (jsonb_typeof(insights) = 'object'),
  algorithm_version  smallint not null default 1,
  updated_at         timestamptz not null default now()
);
create trigger study_plans_updated_at before update on public.study_plans
  for each row execute function private.set_updated_at();
alter table public.study_plans enable row level security;
revoke all on public.study_plans from anon, authenticated;
grant select on public.study_plans to authenticated;
create policy study_plans_select on public.study_plans for select to authenticated
  using ((select auth.uid()) = user_id);

-- A learner edit turns a generated session into a manual one, so a re-plan never overwrites it ("done" does not).
create function private.study_session_user_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.is_generated
     and (new.day, new.start_time, new.duration_minutes, new.title, new.kind, new.course_id, new.study_set_id)
         is distinct from (old.day, old.start_time, old.duration_minutes, old.title, old.kind, old.course_id, old.study_set_id) then
    new.is_generated := false;
  end if;
  return new;
end $$;
create trigger study_sessions_user_edit before update on public.study_sessions
  for each row execute function private.study_session_user_edit();

create function private.has_planner_exam(p_user_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.exams e join public.courses c on c.id = e.course_id
    where e.user_id = p_user_id and e.add_to_planner and e.starts_at > now() and not c.is_archived);
$$;

-- Queue a global re-plan unless one is already queued for this learner.
create function private.enqueue_replan(p_user_id uuid, p_reason text, p_exam_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select j.id into v_id from public.jobs j
  where j.user_id = p_user_id and j.kind = 'generate_plan' and j.status = 'queued'
  limit 1;
  if v_id is not null then return v_id; end if;
  return private.enqueue_job(p_user_id, 'generate_plan',
                             jsonb_build_object('exam_id', p_exam_id, 'reason', p_reason));
end $$;

create function private.replan_on_exam_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- account deletion cascades through exams: the user row is already gone, do nothing
  if old.add_to_planner and old.starts_at > now()
     and exists (select 1 from auth.users u where u.id = old.user_id) then
    perform private.enqueue_replan(old.user_id, 'exam_deleted', old.id);
  end if;
  return null;
end $$;
create trigger exams_replan_on_delete after delete on public.exams
  for each row execute function private.replan_on_exam_delete();

create function private.replan_on_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.has_planner_exam(new.id) then
    perform private.enqueue_replan(new.id, 'settings_changed');
  end if;
  return null;
end $$;
create trigger profiles_replan after update of daily_goal_minutes, timezone on public.profiles
  for each row when (old.daily_goal_minutes is distinct from new.daily_goal_minutes
                     or old.timezone is distinct from new.timezone)
  execute function private.replan_on_settings();

create function private.replan_on_course_archive()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.exams e where e.course_id = new.id and e.add_to_planner and e.starts_at > now()) then
    perform private.enqueue_replan(new.user_id, 'course_changed');
  end if;
  return null;
end $$;
create trigger courses_replan after update of is_archived on public.courses
  for each row when (old.is_archived is distinct from new.is_archived)
  execute function private.replan_on_course_archive();

-- "Re-plan" button. Returns the (possibly already queued) job id.
create function public.request_replan()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if exists (select 1 from public.jobs j
             where j.user_id = v_uid and j.kind = 'generate_plan' and j.input ->> 'reason' = 'manual'
               and j.created_at > now() - interval '1 minute') then
    raise exception 'too_many_requests' using errcode = 'P0001', hint = 'wait';
  end if;
  return private.enqueue_replan(v_uid, 'manual');
end $$;

-- Nightly (03:00 local) refresh: missed sessions and FSRS due dates move every day.
create function private.enqueue_daily_replans()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_n integer := 0;
begin
  for v_user in
    select p.id from public.profiles p
    where extract(hour from now() at time zone p.timezone) = 3
      and private.has_planner_exam(p.id)
      and not exists (select 1 from public.jobs j where j.user_id = p.id and j.kind = 'generate_plan'
                        and j.created_at > now() - interval '20 hours')
  loop
    perform private.enqueue_replan(v_user, 'daily');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Atomically swap the learner's future generated (not done) sessions for a new plan. Service role only.
-- p_sessions: [{ course_id, study_set_id?, exam_id?, day, start_time?, kind, title, duration_minutes }]
-- p_plan: { horizon_end?, exam_count, daily_goal_minutes, insights, algorithm_version }
create function public.planner_replace_sessions(p_user_id uuid, p_from_day date, p_sessions jsonb, p_plan jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if jsonb_typeof(p_sessions) is distinct from 'array' or jsonb_array_length(p_sessions) > 500 then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_user_id::text, 0));

  delete from public.study_sessions s
  where s.user_id = p_user_id and s.is_generated and not s.done and s.day >= p_from_day;

  insert into public.study_sessions (user_id, course_id, study_set_id, exam_id, day, start_time, kind, title,
                                     duration_minutes, is_generated)
  select p_user_id, x.course_id, x.study_set_id, x.exam_id, x.day, x.start_time, x.kind, left(x.title, 120),
         x.duration_minutes, true
  from jsonb_to_recordset(p_sessions) as x(course_id uuid, study_set_id uuid, exam_id uuid, day date,
                                           start_time time, kind public.study_set_kind, title text,
                                           duration_minutes smallint);
  get diagnostics v_n = row_count;

  insert into public.study_plans as sp (user_id, generated_at, from_day, horizon_end, exam_count,
                                        daily_goal_minutes, session_count, insights, algorithm_version)
  values (p_user_id, now(), p_from_day, (p_plan ->> 'horizon_end')::date,
          coalesce((p_plan ->> 'exam_count')::smallint, 0), (p_plan ->> 'daily_goal_minutes')::smallint, v_n,
          coalesce(p_plan -> 'insights', '{}'::jsonb), coalesce((p_plan ->> 'algorithm_version')::smallint, 1))
  on conflict (user_id) do update set
    generated_at = excluded.generated_at, from_day = excluded.from_day, horizon_end = excluded.horizon_end,
    exam_count = excluded.exam_count, daily_goal_minutes = excluded.daily_goal_minutes,
    session_count = excluded.session_count, insights = excluded.insights,
    algorithm_version = excluded.algorithm_version;
  return v_n;
end $$;

-- FSRS: same contract as 20261201000600, tighter bounds (FSRS_CONFIG in packages/core/src/fsrs.ts:
-- FSRS-6, maximumInterval 365, no fuzz). Offline reviews older than a day are rejected (open question 6).
create or replace function public.record_card_review(
  p_card_id     uuid,
  p_next        jsonb,
  p_log         jsonb,
  p_duration_ms integer default null)
returns public.flashcards
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_card   public.flashcards;
  v_rating smallint := (p_log ->> 'rating')::smallint;
  v_course uuid;
  v_review timestamptz := coalesce((p_next ->> 'last_review')::timestamptz, now());
  v_due    timestamptz := (p_next ->> 'due')::timestamptz;
  v_lapses integer := (p_next ->> 'lapses')::integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select * into v_card from public.flashcards f
  where f.id = p_card_id and f.user_id = v_uid
  for update;
  if not found then raise exception 'card_not_found' using errcode = 'P0002'; end if;

  if v_rating is null or v_rating not between 1 and 4
     or (p_next ->> 'state')::smallint not between 0 and 3
     or (p_next ->> 'reps')::integer is distinct from v_card.reps + 1          -- stale state from another device
     or v_lapses is null or v_lapses not between v_card.lapses and v_card.lapses + 1
     or (v_rating > 1 and v_lapses <> v_card.lapses)                            -- only Again can lapse
     or (p_next ->> 'stability')::double precision not between 0.001 and 36500
     or (p_next ->> 'difficulty')::double precision not between 1 and 10
     or coalesce((p_next ->> 'scheduled_days')::integer, 0) not between 0 and 365
     or v_review not between now() - interval '1 day' and now() + interval '5 minutes'
     or v_due is null or v_due < v_review - interval '1 minute' or v_due > v_review + interval '366 days' then
    raise exception 'invalid_review' using errcode = '22023';
  end if;

  insert into public.card_reviews (
    user_id, card_id, study_set_id, rating, state, due, stability, difficulty,
    elapsed_days, last_elapsed_days, scheduled_days, learning_steps, reviewed_at, duration_ms)
  values (
    v_uid, v_card.id, v_card.study_set_id, v_rating,
    (p_log ->> 'state')::smallint,
    (p_log ->> 'due')::timestamptz,
    (p_log ->> 'stability')::double precision,
    (p_log ->> 'difficulty')::double precision,
    (p_log ->> 'elapsed_days')::integer,
    (p_log ->> 'last_elapsed_days')::integer,
    (p_log ->> 'scheduled_days')::integer,
    (p_log ->> 'learning_steps')::integer,
    coalesce((p_log ->> 'review')::timestamptz, v_review),
    p_duration_ms);

  update public.flashcards
  set due            = v_due,
      stability      = (p_next ->> 'stability')::double precision,
      difficulty     = (p_next ->> 'difficulty')::double precision,
      elapsed_days   = coalesce((p_next ->> 'elapsed_days')::integer, 0),
      scheduled_days = coalesce((p_next ->> 'scheduled_days')::integer, 0),
      learning_steps = coalesce((p_next ->> 'learning_steps')::integer, 0),
      reps           = (p_next ->> 'reps')::integer,
      lapses         = v_lapses,
      state          = (p_next ->> 'state')::smallint,
      last_review    = v_review
  where id = p_card_id
  returning * into v_card;

  update public.study_sets set last_studied_at = now()
  where id = v_card.study_set_id
  returning course_id into v_course;

  perform private.touch_activity(v_uid, 0, 1);
  if v_card.topic_id is not null then perform private.refresh_topic_mastery(v_card.topic_id); end if;
  perform private.refresh_course_mastery(v_course);

  return v_card;
end $$;

revoke execute on function
  private.study_session_user_edit(), private.has_planner_exam(uuid), private.enqueue_replan(uuid, text, uuid),
  private.replan_on_exam_delete(), private.replan_on_settings(), private.replan_on_course_archive(),
  private.enqueue_daily_replans(), public.planner_replace_sessions(uuid, date, jsonb, jsonb), public.request_replan()
from public, anon, authenticated;
grant execute on function public.request_replan() to authenticated;
grant execute on function public.planner_replace_sessions(uuid, date, jsonb, jsonb), private.enqueue_daily_replans()
  to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('stoodley-daily-replan', '7 * * * *', 'select private.enqueue_daily_replans();');
  end if;
end $$;
```

---

## 6. Flashcard scheduling (FSRS, builder B)

- **Where**: `packages/core/src/fsrs.ts` with ts-fsrs 6.0.1, used by both apps (offline-capable, no round trip to
  compute an interval). The server cannot run ts-fsrs in Postgres; `record_card_review` (tightened in migration B)
  rejects stale state (`reps`), impossible values (difficulty outside 1-10, interval above `maximumInterval`,
  `due` before the review or more than 366 days after it, lapses not following the rating) and reviews more than a
  day old. This is a single-learner app: a forged review only hurts its author, so bounds checking is enough.
  No logic is duplicated: the only scheduler is `scheduleReview` in core.
- **Config** (`FSRS_CONFIG`, frozen): `DefaultScheduler({ version: 'FSRS-6', desiredRetention: 0.9,
  maximumInterval: 365, learningSteps: ['1m','10m'], relearningSteps: ['10m'], enableShortTerm: true,
  enableFuzz: false })`. FSRS-6 keeps the stability / difficulty columns' meaning; fuzz off keeps it deterministic.
  The legacy `FSRS` class / `fsrs()` / `generatorParameters` are deprecated in v6: do not use them.
- **Mapping** (verified against 6.0.1, see the header comment of `fsrs.ts`): ts-fsrs 6 cards are camelCase and need
  `cardId` and `scheduleStatus` (`0 -> 'new'`, `1, 3 -> 'learning'`, `2 -> 'review'`); `revlog` is the pre-review
  state plus `rating` and `reviewTime`. `scheduler.review` / `preview` take `grade` (not `rating`) in 6.0.1; only the revlog carries `rating`. `elapsed_days` / `last_elapsed_days` no longer exist: send 0.
- **API**: `scheduleReview(card, rating, now)`, `previewIntervals(card, now)` (button labels), `formatInterval(ms)`;
  `queries/flashcards.ts` gains `reviewCard(client, card, rating, { durationMs, now })` = `scheduleReview` +
  `recordCardReview`, and on `invalid_review` re-reads the card and returns `{ stale: true, card }` instead of
  throwing (another device reviewed it first). `getDueCards` keeps its signature.

---

## 7. Notifications (builder C)

### 7.1 Pipeline

```
SQL producers (migration C)                                  Trigger.dev (workers/src/notifications/**)
  study_sets status -> ready/failed (batch settled) --+       notifications-drain (task; poked by SQL, idempotent per 15 s)
  pg_cron */5: enqueue_scheduled_notifications() -----+--> notification_log (outbox, unique per dedupe key)
                                                          --> claim_notifications(limit) --> render --> PushSender.send
                                                              tickets -> status sent/failed/pending; DeviceNotRegistered -> delete token
  notifications-cron (schedules.task */5): drain + receipts (sent 30 min - 24 h ago) -> delete DeviceNotRegistered tokens
```

No call sites are added in `workers/src/generators` or `workers/src/podcast`: the study-set-ready notification
comes from a trigger on `study_sets.status`, which covers notes, flashcards, quizzes, tests, lessons and podcasts
and knows when a whole "Generate N study sets" batch has settled (one push per batch, sent when the last set is
ready or failed and at least one is ready).

### 7.2 Schedule and rules

| Kind | When (learner's local time) | Conditions | Dedupe key | Quiet hours |
|---|---|---|---|---|
| `study_set_ready` | when the batch settles | `notify_study_set_ready`; >= 1 ready set | `batch:<batch_id>` or `set:<id>` | delivered silently (`sound: null`, `interruptionLevel: 'passive'`) |
| `daily_reminder` | `daily_reminder_time` .. +59 min | `notify_daily_reminder`; studied today < daily goal | `day:<local date>` | sent anyway (the learner chose the time) |
| `streak_at_risk` | 20:00 .. 20:59 | `notify_streak_at_risk`; streak ending yesterday >= 2; nothing studied today | `day:<local date>` | skipped |
| `exam_countdown` | 09:00 .. 09:59 on 7, 3 and 1 days before the exam's local date | `notify_exam_countdown` and `exams.countdown_reminders`; course active | `exam:<id>:<days>` | skipped |

All kinds require at least one iOS/Android push token. Rows are re-checked at claim time (preference turned off ->
`skipped/disabled`; scheduled kinds older than 3 h or any row older than 24 h -> `skipped/expired`).
Quiet hours: new columns `profiles.quiet_hours_start` / `quiet_hours_end` (default 22:00 / 07:00, equal = off),
client-editable; UI is an open question.

Copy (rendered in `workers/src/notifications/messages.ts`, data = `PushData`):

| Kind | Title | Body | url |
|---|---|---|---|
| study_set_ready (1 set) | "Your <kind> is ready" | "“<title>” is ready to study." (+ " 1 couldn't be generated.") | `/study-sets/<id>` |
| study_set_ready (n sets) | "Your study kit is ready" | "<n> study sets from “<title>” are ready." | `/courses/<course_id>` |
| daily_reminder | "Time to study" | sessions left ? "<n> sessions planned today · <m> min" : "<goal - today> min to reach today's goal" | `/planner` |
| streak_at_risk | "Keep your <n>-day streak" | "A few minutes of study before midnight keeps it going." | `/` |
| exam_countdown | "<course>: <exam> in <n> day(s)" | "You're <readiness>% ready. Today's plan is waiting." | `/courses/<course_id>` |

### 7.3 Sending (workers)

- `drainNotifications({ db, push }, { limit = 200 })`: `rpc('claim_notifications', { p_limit })` -> load
  `push_tokens` (`platform in ('ios','android')`) for the claimed users -> skip rows with no valid token
  (`status 'skipped', error 'no_device'`) -> one `PushMessage` per token (`channelId: 'default'` for
  study_set_ready, `'reminders'` otherwise; `collapseId = kind:dedupe_key`; `ttlSeconds` 3600 for scheduled kinds) ->
  `push.send` -> per row: any ok ticket -> `sent` (+ `sent_at`, `tickets [{token, id}]`); all `TransportError` ->
  back to `pending` (claim retries up to 3 attempts) ; otherwise `failed` + error. Tokens with
  `DeviceNotRegistered` tickets are deleted at once. Invalid-format tokens are deleted too.
- `checkPushReceipts({ db, push }, { now })`: rows `sent`, `receipts_checked_at is null`, `sent_at` between 24 h and
  30 min ago (max 1000 ticket ids per run) -> `push.getReceipts` -> delete tokens whose receipt is
  `DeviceNotRegistered` -> set `receipts_checked_at`.
- Tasks: `workers/src/trigger/notifications-drain.ts` (`task`, id `NOTIFICATION_TASK_IDS.drain`, concurrency
  `TASK_CONCURRENCY.notifications`, machine `TASK_MACHINES.notifications`, payload ignored) and
  `workers/src/trigger/notifications-cron.ts` (`schedules.task`, id `NOTIFICATION_TASK_IDS.cron`, cron
  `*/5 * * * *`: drain, then receipts). Both use `adminDb()` and a module-cached `createExpoPushSender()`.
  Errors never throw out of a send loop for one row.

### 7.4 Migration C: `supabase/migrations/20261203000300_engagement.sql`

```sql
-- Phase 3 engagement: quiet hours, push outbox + producers, streak helper, badges (docs/product-logic.md 7-8).

alter table public.profiles
  add column quiet_hours_start time not null default '22:00',
  add column quiet_hours_end   time not null default '07:00';
grant update (quiet_hours_start, quiet_hours_end) on public.profiles to authenticated;

-- Server-only push outbox. One row per notification per learner (dedupe), written by SQL, sent by workers.
create table public.notification_log (
  id                  bigint generated always as identity primary key,
  user_id             uuid not null references auth.users (id) on delete cascade,
  kind                text not null check (kind in ('study_set_ready', 'daily_reminder', 'streak_at_risk', 'exam_countdown')),
  dedupe_key          text not null check (char_length(dedupe_key) between 1 and 200),
  data                jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  status              text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  quiet               boolean not null default false,
  attempts            smallint not null default 0 check (attempts >= 0),
  error               text,
  tickets             jsonb,
  created_at          timestamptz not null default now(),
  claimed_at          timestamptz,
  sent_at             timestamptz,
  receipts_checked_at timestamptz,
  unique (user_id, kind, dedupe_key)
);
create index notification_log_pending_idx on public.notification_log (created_at) where status in ('pending', 'sending');
create index notification_log_receipts_idx on public.notification_log (sent_at)
  where status = 'sent' and receipts_checked_at is null;
alter table public.notification_log enable row level security;
revoke all on public.notification_log from anon, authenticated;

create function private.in_quiet_hours(p_user_id uuid, p_at timestamptz default now())
returns boolean language sql stable set search_path = '' as $$
  select coalesce((
    select case
      when p.quiet_hours_start = p.quiet_hours_end then false
      when p.quiet_hours_start < p.quiet_hours_end
        then (p_at at time zone p.timezone)::time >= p.quiet_hours_start
         and (p_at at time zone p.timezone)::time <  p.quiet_hours_end
      else (p_at at time zone p.timezone)::time >= p.quiet_hours_start
        or (p_at at time zone p.timezone)::time <  p.quiet_hours_end end
    from public.profiles p where p.id = p_user_id), false);
$$;

create function private.has_push_device(p_user_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.push_tokens t where t.user_id = p_user_id and t.platform in ('ios', 'android'));
$$;

-- Consecutive study days ending on p_day (0 when p_day itself has no activity).
create function private.streak_ending(p_user_id uuid, p_day date)
returns integer language sql stable set search_path = '' as $$
  with d as (
    select a.day, row_number() over (order by a.day desc) - 1 as rn
    from public.study_activity a
    where a.user_id = p_user_id and a.day <= p_day and (a.minutes_studied > 0 or a.cards_reviewed > 0)
  )
  select count(*)::integer from d where p_day - d.day = d.rn;
$$;

create function private.queue_notification(p_user_id uuid, p_kind text, p_dedupe_key text, p_data jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not private.has_push_device(p_user_id) then return null; end if;
  insert into public.notification_log (user_id, kind, dedupe_key, data)
  values (p_user_id, p_kind, p_dedupe_key, coalesce(p_data, '{}'::jsonb))
  on conflict (user_id, kind, dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Ask Trigger.dev to drain the outbox now (the 5-minute cron drains anyway). Same Vault secrets as dispatch_job.
create function private.poke_notifications()
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text; v_key text;
begin
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'trigger_api_url';
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'trigger_secret_key';
  if v_key is null then return; end if;
  perform net.http_post(
    url     := rtrim(coalesce(v_url, 'https://api.trigger.dev'), '/') || '/api/v1/tasks/notifications-drain/trigger',
    body    := jsonb_build_object(
                 'payload', '{}'::jsonb,
                 'options', jsonb_build_object(
                   'idempotencyKey', 'notify-drain:' || floor(extract(epoch from clock_timestamp()) / 15)::bigint::text,
                   'idempotencyKeyTTL', '5m',
                   'tags', jsonb_build_array('notifications'))),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    timeout_milliseconds := 10000);
end $$;

-- A study set finished (ready / failed): one push when its whole batch has settled with at least one ready set.
create function private.on_study_set_settled()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_batch  uuid;
  v_open   integer;
  v_ready  uuid[];
  v_failed integer;
  v_key    text;
  v_first  public.study_sets;
begin
  if not exists (select 1 from public.profiles p where p.id = new.user_id and p.notify_study_set_ready) then
    return null;
  end if;
  select j.batch_id into v_batch from public.jobs j
  where j.study_set_id = new.id and j.kind = 'generate_study_set'
  order by j.created_at desc limit 1;

  if v_batch is null then
    if new.status <> 'ready' then return null; end if;
    v_ready := array[new.id]; v_failed := 0; v_key := 'set:' || new.id::text;
  else
    select count(*) filter (where s.status in ('queued', 'generating')),
           array_agg(s.id order by s.created_at, s.id) filter (where s.status = 'ready'),
           count(*) filter (where s.status = 'failed')
      into v_open, v_ready, v_failed
    from public.study_sets s
    where s.id in (select j.study_set_id from public.jobs j where j.batch_id = v_batch and j.study_set_id is not null);
    if v_open > 0 or coalesce(cardinality(v_ready), 0) = 0 then return null; end if;
    v_key := 'batch:' || v_batch::text;
  end if;

  select * into v_first from public.study_sets s where s.id = v_ready[1];
  if private.queue_notification(new.user_id, 'study_set_ready', v_key, jsonb_build_object(
       'study_set_ids', to_jsonb(v_ready), 'batch_id', v_batch, 'course_id', new.course_id,
       'ready_count', cardinality(v_ready), 'failed_count', v_failed,
       'title', v_first.title, 'kind', v_first.kind)) is not null then
    perform private.poke_notifications();
  end if;
  return null;
end $$;
create trigger study_sets_settled_notify after update of status on public.study_sets
  for each row when (new.status in ('ready', 'failed') and old.status is distinct from new.status)
  execute function private.on_study_set_settled();

-- Scheduled producers (pg_cron every 5 minutes; p_now is a parameter for tests).
create function private.enqueue_scheduled_notifications(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_n integer := 0;
  r   record;
begin
  -- daily study reminder at the learner's chosen time (sent even inside quiet hours: the learner picked it)
  for r in
    select p.id, (p_now at time zone p.timezone)::date as today, p.daily_goal_minutes,
           coalesce(a.minutes_studied, 0) as minutes_today
    from public.profiles p
    left join public.study_activity a on a.user_id = p.id and a.day = (p_now at time zone p.timezone)::date
    where p.notify_daily_reminder
      and ((p_now at time zone p.timezone)::time - p.daily_reminder_time) between interval '0' and interval '59 minutes'
      and coalesce(a.minutes_studied, 0) < p.daily_goal_minutes
      and private.has_push_device(p.id)
  loop
    if private.queue_notification(r.id, 'daily_reminder', 'day:' || r.today::text, jsonb_build_object(
         'day', r.today, 'minutes_today', r.minutes_today, 'goal_minutes', r.daily_goal_minutes,
         'sessions_left', (select count(*) from public.study_sessions s
                           where s.user_id = r.id and s.day = r.today and not s.done),
         'minutes_planned_left', (select coalesce(sum(s.duration_minutes), 0) from public.study_sessions s
                                  where s.user_id = r.id and s.day = r.today and not s.done))) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  -- streak at risk: studied yesterday (streak >= 2), nothing today, 20:00 local
  for r in
    select p.id, (p_now at time zone p.timezone)::date as today
    from public.profiles p
    where p.notify_streak_at_risk
      and (p_now at time zone p.timezone)::time >= time '20:00'
      and (p_now at time zone p.timezone)::time <  time '21:00'
      and not private.in_quiet_hours(p.id, p_now)
      and private.has_push_device(p.id)
      and not exists (select 1 from public.study_activity a
                      where a.user_id = p.id and a.day = (p_now at time zone p.timezone)::date
                        and (a.minutes_studied > 0 or a.cards_reviewed > 0))
  loop
    declare v_streak integer := private.streak_ending(r.id, r.today - 1);
    begin
      if v_streak >= 2 and private.queue_notification(r.id, 'streak_at_risk', 'day:' || r.today::text,
           jsonb_build_object('day', r.today, 'streak', v_streak)) is not null then
        v_n := v_n + 1;
      end if;
    end;
  end loop;

  -- exam countdown: 7, 3 and 1 days before the exam's local date, 09:00 local
  for r in
    select e.id as exam_id, e.user_id, e.name, e.starts_at, c.id as course_id, c.name as course_name, c.mastery,
           (e.starts_at at time zone p.timezone)::date - (p_now at time zone p.timezone)::date as days_left
    from public.exams e
    join public.courses c on c.id = e.course_id and not c.is_archived
    join public.profiles p on p.id = e.user_id
    where e.countdown_reminders and p.notify_exam_countdown
      and e.starts_at > p_now and e.starts_at < p_now + interval '8 days'
      and (e.starts_at at time zone p.timezone)::date - (p_now at time zone p.timezone)::date in (7, 3, 1)
      and (p_now at time zone p.timezone)::time >= time '09:00'
      and (p_now at time zone p.timezone)::time <  time '10:00'
      and not private.in_quiet_hours(p.id, p_now)
      and private.has_push_device(p.id)
  loop
    if private.queue_notification(r.user_id, 'exam_countdown', 'exam:' || r.exam_id::text || ':' || r.days_left::text,
         jsonb_build_object('exam_id', r.exam_id, 'exam_name', r.name, 'course_id', r.course_id,
                            'course_name', r.course_name, 'days_left', r.days_left, 'starts_at', r.starts_at,
                            'readiness', round(r.mastery))) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  if v_n > 0 then perform private.poke_notifications(); end if;
  return v_n;
end $$;

-- Service role: claim up to p_limit pending rows (expired / disabled rows are skipped first).
create function public.claim_notifications(p_limit integer default 100)
returns setof public.notification_log language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_log n set status = 'skipped', error = 'expired'
  where n.status = 'pending'
    and (n.created_at < now() - interval '24 hours'
         or (n.kind <> 'study_set_ready' and n.created_at < now() - interval '3 hours'));

  update public.notification_log n set status = 'skipped', error = 'disabled'
  from public.profiles p
  where n.status = 'pending' and p.id = n.user_id
    and not case n.kind
              when 'study_set_ready' then p.notify_study_set_ready
              when 'daily_reminder'  then p.notify_daily_reminder
              when 'streak_at_risk'  then p.notify_streak_at_risk
              when 'exam_countdown'  then p.notify_exam_countdown
              else false end;

  -- a crashed drain leaves rows in 'sending': retry up to 3 attempts
  update public.notification_log n
  set status = case when n.attempts >= 3 then 'failed' else 'pending' end,
      error  = case when n.attempts >= 3 then coalesce(n.error, 'too_many_attempts') else n.error end
  where n.status = 'sending' and n.claimed_at < now() - interval '10 minutes';

  return query
  update public.notification_log n
  set status = 'sending', claimed_at = now(), attempts = n.attempts + 1,
      quiet = private.in_quiet_hours(n.user_id, now())
  where n.id in (select x.id from public.notification_log x
                 where x.status = 'pending'
                 order by x.created_at
                 limit least(greatest(coalesce(p_limit, 100), 1), 500)
                 for update skip locked)
  returning n.*;
end $$;

-- ===== streaks + badges =====
-- touch_activity (20261201000400) with the Phase 3 catalogue: streak_3/7/30, cards_100/1000, night_owl (22-04),
-- early_bird (05-07), goal_getter (daily goal met on 7 days).
create or replace function private.touch_activity(p_user_id uuid, p_minutes integer, p_cards integer)
returns void language plpgsql set search_path = '' as $$
declare
  v_local  timestamp := now() at time zone coalesce(
             (select p.timezone from public.profiles p where p.id = p_user_id), 'UTC');
  v_hour   integer := extract(hour from v_local)::integer;
  v_streak integer;
  v_cards  bigint;
  v_goal   integer;
begin
  insert into public.study_activity as a (user_id, day, minutes_studied, cards_reviewed, last_activity_at)
  values (p_user_id, v_local::date, p_minutes, p_cards, now())
  on conflict (user_id, day) do update set
    minutes_studied  = a.minutes_studied + excluded.minutes_studied,
    cards_reviewed   = a.cards_reviewed + excluded.cards_reviewed,
    last_activity_at = now();

  if v_hour >= 22 or v_hour < 4 then perform private.award_badge(p_user_id, 'night_owl'); end if;
  if v_hour >= 5 and v_hour < 7 then perform private.award_badge(p_user_id, 'early_bird'); end if;

  v_streak := private.streak_ending(p_user_id, v_local::date);
  if v_streak >= 3  then perform private.award_badge(p_user_id, 'streak_3');  end if;
  if v_streak >= 7  then perform private.award_badge(p_user_id, 'streak_7');  end if;
  if v_streak >= 30 then perform private.award_badge(p_user_id, 'streak_30'); end if;

  if p_cards > 0 then
    select coalesce(sum(a.cards_reviewed), 0) into v_cards from public.study_activity a where a.user_id = p_user_id;
    if v_cards >= 100  then perform private.award_badge(p_user_id, 'cards_100');  end if;
    if v_cards >= 1000 then perform private.award_badge(p_user_id, 'cards_1000'); end if;
  end if;

  if p_minutes > 0 then
    select p.daily_goal_minutes into v_goal from public.profiles p where p.id = p_user_id;
    if (select count(*) from public.study_activity a
        where a.user_id = p_user_id and a.minutes_studied >= coalesce(v_goal, 30)) >= 7 then
      perform private.award_badge(p_user_id, 'goal_getter');
    end if;
  end if;
end $$;

create function private.award_progress_badges()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  case tg_table_name
    when 'materials' then
      perform private.award_badge(new.user_id, 'first_upload');
      if new.kind = 'recording' then perform private.award_badge(new.user_id, 'lecture_recorder'); end if;
    when 'study_sets' then
      perform private.award_badge(new.user_id, 'first_study_set');
    when 'quiz_attempts' then
      if (select count(*) from public.quiz_attempts a where a.user_id = new.user_id and a.finished_at is not null) >= 10 then
        perform private.award_badge(new.user_id, 'quiz_ace');
      end if;
    when 'courses' then
      perform private.award_badge(new.user_id, 'exam_ready');
    else null;
  end case;
  return null;
end $$;
create trigger materials_award_badges after update of status on public.materials
  for each row when (new.status = 'ready' and old.status is distinct from new.status)
  execute function private.award_progress_badges();
create trigger study_sets_award_badges after update of status on public.study_sets
  for each row when (new.status = 'ready' and old.status is distinct from new.status)
  execute function private.award_progress_badges();
create trigger quiz_attempts_award_badges after update of finished_at on public.quiz_attempts
  for each row when (new.finished_at is not null and old.finished_at is null)
  execute function private.award_progress_badges();
create trigger courses_award_badges after update of mastery on public.courses
  for each row when (new.mastery >= 90 and old.mastery < 90)
  execute function private.award_progress_badges();

-- Backfill what existing data already earned.
insert into public.user_badges (user_id, badge)
select distinct m.user_id, 'first_upload' from public.materials m where m.status = 'ready'
union select distinct m.user_id, 'lecture_recorder' from public.materials m where m.status = 'ready' and m.kind = 'recording'
union select distinct s.user_id, 'first_study_set' from public.study_sets s where s.status = 'ready'
union select a.user_id, 'quiz_ace' from public.quiz_attempts a where a.finished_at is not null
      group by a.user_id having count(*) >= 10
union select distinct c.user_id, 'exam_ready' from public.courses c where c.mastery >= 90
union select a.user_id, 'cards_100' from public.study_activity a group by a.user_id having sum(a.cards_reviewed) >= 100
on conflict do nothing;

revoke execute on function
  private.in_quiet_hours(uuid, timestamptz), private.has_push_device(uuid), private.streak_ending(uuid, date),
  private.queue_notification(uuid, text, text, jsonb), private.poke_notifications(), private.on_study_set_settled(),
  private.enqueue_scheduled_notifications(timestamptz), private.award_progress_badges(),
  public.claim_notifications(integer)
from public, anon, authenticated;
grant execute on function public.claim_notifications(integer), private.enqueue_scheduled_notifications(timestamptz)
  to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('stoodley-notifications', '*/5 * * * *', 'select private.enqueue_scheduled_notifications();');
  end if;
end $$;
```

---

## 8. Streaks and badges (builder C)

**Streak** (unchanged rule, database.md open question 10): a local day counts when anything was studied
(`minutes_studied > 0` or `cards_reviewed > 0`); the current streak survives until the end of today if yesterday
counted. `private.streak` (dashboard) is unchanged; `private.streak_ending(user, day)` is the new helper used by
badges and the streak-at-risk push.

**Catalogue** (`packages/core/src/badges.ts`; keys frozen). "Design" = visible in PlannerProfile "Badges"; the
other ten are **proposals** (the design only says "All 14").

| # | key | Name | Rule (server) | Icon hint | Source |
|---|---|---|---|---|---|
| 1 | first_upload | First upload | any material reaches `ready` | upload | proposed |
| 2 | first_study_set | Study kit ready | any study set reaches `ready` | sparkles | proposed |
| 3 | streak_3 | 3-day streak | streak ending today >= 3 (on activity) | flame | proposed |
| 4 | streak_7 | 7-day streak | >= 7 | flame | **design** |
| 5 | streak_30 | 30-day streak | >= 30 | flame | proposed |
| 6 | cards_100 | 100 cards | lifetime cards reviewed >= 100 | cards | proposed |
| 7 | cards_1000 | 1K cards | >= 1000 | cards | **design** |
| 8 | perfect_quiz | Perfect quiz | `finish_quiz_attempt` with all answers correct (unchanged) | target | **design** |
| 9 | quiz_ace | Quiz ace | 10 finished quiz attempts | medal | proposed |
| 10 | night_owl | Night owl | activity logged 22:00-03:59 local (was 23:00; matches "after 10 PM") | moon | **design** (window proposed) |
| 11 | early_bird | Early bird | activity logged 05:00-06:59 local | sun | proposed |
| 12 | lecture_recorder | Lecture recorder | a `recording` material reaches `ready` | mic | proposed |
| 13 | goal_getter | Goal getter | daily goal met on 7 days (not necessarily consecutive) | check-circle | proposed (replaces the earlier `podcast_listener`, which Free learners could never earn) |
| 14 | exam_ready | Exam ready | a course's mastery reaches 90 | trophy | proposed |

Awarding is idempotent (`private.award_badge`, `on conflict do nothing`). Badge-earned pushes are not sent (open
question 9). Core: `getBadges(client)` merges the catalogue with `get_progress().badges` / `user_badges`.

---

## 9. Migrations (append-only; filenames are final)

| Order | File | Builder | Depends on | Notes |
|---|---|---|---|---|
| 1 | `20261203000100_billing.sql` | A billing | Phase 1-2 only | entitlements.is_trial, billing_events pk, billing_subscriptions, billing RPCs |
| 2 | `20261203000200_planner.sql` | B planner | Phase 1-2 only | job_has_worker, study_plans, re-plan triggers + RPCs, record_card_review v2, cron |
| 3 | `20261203000300_engagement.sql` | C engagement | Phase 1-2 only | quiet hours, notification_log, producers, claim RPC, touch_activity v2, badges, cron |
| 4 | `20261203000400_usage_refunds.sql` | D usage | Phase 1-2 only | jobs.usage_charges, refunds, fail_stale_jobs v2, get_usage v2 |

Every migration must apply **with or without the others present** (builders work in parallel): no migration
references an object created by another Phase 3 migration (D reads `entitlements.is_trial` via `to_jsonb`).
Redefinitions are disjoint: B owns `job_has_worker` and `record_card_review`; C owns `touch_activity`; D owns
`fail_stale_jobs` and `get_usage`. Each new table enables RLS (checked by `migrations.test.mjs`). pg_cron blocks are
guarded (PGlite has no pg_cron; real Supabase does).

---

## 10. Builder ownership (disjoint)

| Builder | Owns (create / edit) |
|---|---|
| A billing | `apps/web/src/app/api/billing/**`, `apps/web/src/server/billing/**`, `packages/core/src/queries/billing.ts`, `supabase/migrations/20261203000100_billing.sql`, `supabase/tests/billing.test.mjs` |
| B planner | `workers/src/planner/**`, `workers/src/trigger/generate-plan.ts`, `packages/core/src/fsrs.ts`, `packages/core/src/fsrs.test.ts`, `packages/core/src/queries/flashcards.ts`, `packages/core/src/queries/planner.ts`, `supabase/migrations/20261203000200_planner.sql`, `supabase/tests/planner.test.mjs`, `supabase/tests/job-limits.test.mjs` |
| C engagement | `workers/src/notifications/**`, `workers/src/trigger/notifications-drain.ts`, `workers/src/trigger/notifications-cron.ts`, `packages/core/src/badges.ts` (copy only; keys frozen), `packages/core/src/queries/progress.ts`, `packages/core/src/queries/notifications.ts`, `packages/core/src/notifications.test.ts`, `supabase/migrations/20261203000300_engagement.sql`, `supabase/tests/engagement.test.mjs`, `supabase/tests/rls.test.mjs` (badge assertions only) |
| D usage | `workers/src/lib/jobs.ts`, `workers/src/lib/jobs.test.ts`, `packages/core/src/usage.ts`, `packages/core/src/usage.test.ts`, `packages/core/src/queries/usage.ts`, `supabase/migrations/20261203000400_usage_refunds.sql`, `supabase/tests/usage-refunds.test.mjs`, `supabase/tests/quotas.test.mjs`, `supabase/tests/dispatch.test.mjs` (only if fail_stale_jobs assertions need it) |
| architect (frozen) | everything listed in the contract table at the top, `docs/**`, `.env.example`, all `package.json` files, `supabase/tests/harness.mjs`, `supabase/tests/supabase-stubs.sql`, `supabase/seed.sql` |

Nobody edits `workers/src/generators/**`, `workers/src/podcast/**`, `workers/src/ingest/**`,
`apps/web/src/server/tutor/**`, or existing migrations.

---

## 11. Test plan

No test calls a real API or the live Supabase project. SQL: PGlite (`npm test --workspace @stoodley/db`, or one
file: `node --test supabase/tests/<file>.mjs`). Workers: vitest with `@stoodley/workers/testing` fakes
(`npx vitest run <file>` inside `workers/`). Web: vitest (`npx vitest run <file>` inside `apps/web/`). Core:
`npx vitest run <file>` inside `packages/core/`. Run only your files, then the whole db suite once at the end.

| Builder | Must cover |
|---|---|
| A | SQL: begin/finish idempotency (duplicate processed -> false; unprocessed -> true, attempts+1), out-of-order snapshot ignored, recompute picks the effective sub with the latest end, both-stores (expired stripe + active app_store -> pro), promo grant, transfer, link customer conflict (`customer_in_use`), unknown user, legacy backfill, RLS (learner reads own billing_subscriptions, cannot write, cannot execute billing RPCs). Web: Stripe signature (real `stripe.webhooks.generateTestHeaderString` with a test secret: offline), duplicate event, each status mapping row, `invoice.*` subscription lookup, refund/dispute revoke (fake `subscriptions.cancel`), unknown customer -> 200 + error; RevenueCat auth (401), every event-type row, anonymous id, unsupported store, sandbox, out-of-order; checkout (409 already_subscribed, trial only first time, customer reuse/link, 503 when env missing), portal (404 without customer). |
| B | SQL: generate_plan dispatched now (job-limits test updated: counts toward 20, re-sent by cron), `enqueue_replan` dedupe, delete/settings/course triggers, no job during account deletion, `request_replan` rate limit, `planner_replace_sessions` keeps manual + done + past sessions, user edit flips `is_generated`, `record_card_review` new bounds (and the existing rls/migrations review tests still pass). Workers: `buildPlan` determinism (same input twice -> deep equal), capacity/intensity, rest day, mock exam at D-3, exam-eve 60%, flashcards due projection, weakest-topic insight, no-material fallback, 22:00 cutoff, horizon cap 60 days, no exams -> empty plan written; task handler with FakeSupabase (`planner_replace_sessions` registered as an rpc handler). Core: FSRS mapping round trip, Again on review card -> lapses+1, previews ordered Again < Hard < Good < Easy, `formatInterval`, `reviewCard` stale path. |
| C | SQL: batch settles -> exactly one row (and none while a set is still generating; none when all failed), single set, preference off, no device, poke recorded in `net._test_requests` (with a vault secret) and skipped without; scheduled producer at fixed `p_now` for reminder window / goal met / timezone, streak-at-risk (streak 1 vs 2, studied today, quiet hours), countdown 7/3/1 only at 09:00 and not for archived courses; dedupe on re-run; `claim_notifications` expiry, disabled, stuck `sending` recovery, quiet flag; badges: every rule + backfill; `streak_ending`. Workers (FakeSupabase + FakePushSender): render copy per kind, send ok -> sent, DeviceNotRegistered -> token deleted, TransportError -> pending, no device -> skipped, quiet -> silent message, receipts -> token deleted + checked. Update the rls.test badge assertion (ignore time-of-day badges). |
| D | SQL: charges snapshot per job kind (upload, text, recording seconds, generation + podcast / written_test, tutor), refund once, not for quota_exceeded / not_found / canceled / succeeded, decrements the charged period (simulate a month rollover by editing `period_start`), floors at 0, fail_stale_jobs refunds, get_usage v2 fields (remaining, resets_at, month_used, is_trial false when column absent), RLS (learner cannot execute `refund_job_usage`). Quotas: every row of the enforcement matrix on Free (raises `quota_exceeded` with detail/hint) and passes on Pro. Workers: `fail()` calls the RPC once, still succeeds when the RPC errors. Core: `canUse` (podcast checks both metrics, proOnly), `remaining`, `quotaFromError`. |

Done for everyone: own tests green, `npm test --workspace @stoodley/db` green with all four migrations present,
`npm run typecheck` green, no edits outside the ownership list, no secrets, no new dependencies.

---

## 12. Open questions

1. **"Flashcards & quizzes: Basic"** on the paywall is undefined. Implemented as the 10 generations / day cap. If it
   should mean smaller sets (e.g. max 20 cards / 10 questions on Free), add a check in `request_generation`.
2. **Free tutor** stays 10 / day (paywall) vs the brief's "no tutor on Free" (database.md OQ 2).
3. **Subscription screen "Tutor messages 214 · unlimited" "this month"**: shown from `month_used` although the quota is daily.
4. **Mobile paywall + RevenueCat SDK** (`react-native-purchases`) and **push registration** (`expo-notifications`,
   Android channels `default` / `reminders`) are app work with no builder this phase; not installed (native modules
   need a dev build). Contracts: `Purchases.logIn(supabaseUserId)` before purchase, entitlement id `pro`, product ids
   in `STORE_PRODUCT_IDS`.
5. **Stripe trial length** is an env var (`STRIPE_TRIAL_DAYS`); store trials are configured in the stores. Same length everywhere?
6. **Offline flashcard reviews** older than 24 h are rejected by `record_card_review` (`invalid_review`). An offline
   queue would need a review-time-aware replay; out of scope.
7. **Quiet hours UI**: columns exist (default 22:00-07:00) but the Settings design has no control.
8. **Badges**: 10 of 14 are proposals (section 8); `podcast_listener` was dropped for `goal_getter`. Product to confirm.
9. **Badge-earned notifications** and an in-app notification inbox are not designed; `notification_log` is server-only.
10. **Planner start times**: generated sessions get times from `daily_reminder_time`; the design shows varied times
    (4:00 PM, 7:30 PM). Should the learner pick study windows?
11. **Planner horizon** is 60 days; exams further out get sessions once they enter the window (nightly re-plan).
12. **Account deletion** (implemented): `POST /api/account/delete` cancels live Stripe subscriptions, then deletes the
    auth user; Stripe failure -> 502 and nothing is deleted. The response has `store_subscription` so the app tells
    the learner to cancel in the App Store / Google Play (not cancellable server-side). The client must call this route
    instead of deleting the user directly.
13. **Sandbox purchases** grant Pro in production (needed for App Review). Restrict to allow-listed testers later?
14. **Refund exclusions** (resolved): `quota_exceeded`, `not_found`, `content_refused` and `invalid_settings` are not refunded (learner-driven, input still billed); every other failure is.
15. **RevenueCat REST re-sync** (fetching `GET /subscribers` after a webhook) is not used: payload + ordering guard is
    enough today and avoids another secret. Revisit if events are lost.


## 13. Phase 3 review fixes (migration `20261203000900_phase3_fixes.sql` and code)

- **Exception blocks** (deviation from the 5.4 SQL, intentional): `enqueue_replan` calls in the exam-delete,
  settings and course-archive triggers, in `enqueue_plan_for_exam` and per learner in `enqueue_daily_replans` are
  wrapped in `exception when raise_exception then null`: `too_many_jobs` must never block a user write nor abort the
  nightly cohort. Only `request_replan` (the button) surfaces it. `enqueue_replan` omits `reason` when null.
- **Push tokens**: `register_push_token` keeps the 8 most recently seen devices per learner; the drain sends to at most 5,
  loads tokens in chunks of 100 users and deletes dead tokens in chunks of 100.
- **Drain**: loops claim (500) -> send -> mark until the outbox is empty, a retry is pending or 60 s have passed;
  row outcomes are written in bulk (identical patches share one `UPDATE ... IN`).
- **Quiet hours** silence `study_set_ready` only (`renderNotification`); scheduled reminders are always audible.
- **Streaks**: `touch_activity(user, minutes, cards, p_at default now())`; `record_card_review` passes the review
  time, so an offline review counts for the local day and hour it happened.
- **Planner**: `PlannerInput.nowMinutes` (local minutes); today's sessions never start before it (rounded up to 5
  min) and are dropped when they no longer fit before 22:00.
- **Jobs**: `JobHandle.complete` only updates a `running` job (a stale-failed, refunded job stays failed).
- **Billing**: checkout refuses (409 `already_subscribed`, store `stripe`) while Stripe has any trialing / active /
  past_due / unpaid / incomplete subscription for the customer and sets `expires_at` (31 min); the
  `checkout.session.completed` handler cancels any other live subscription of the customer. `StripeLike` gains
  `subscriptions.list` and `charges.retrieve` (customer of a `charge.dispute.created`); a Stripe `trialing`
  subscription with auto-renew off maps to `canceled`. `summarizeSubscription` shows `grace` for a lapsed
  `grace_period` too.
- **Retention** (pg_cron daily 04:17): `notification_log` rows older than 30 days (not pending/sending) are deleted,
  `billing_events.payload` is redacted after 90 days. Receipts: rows still unresolved after 12 h are marked checked.
- **Index**: `exams_countdown_idx (starts_at) where countdown_reminders`.
- **Not done** (tracked): RevenueCat REST verification / sandbox caps (open question 13, needs a new env name and the
  architect), nightly scan pre-filtering by push device, UI wiring (settings/subscription page, mobile
  `reviewCard`, `Purchases.logIn`, Expo token registration, Android channels).
