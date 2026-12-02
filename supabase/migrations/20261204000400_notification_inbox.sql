-- In-app notification inbox + unread badge on top of the push outbox (docs/database.md 13.4).
--
-- Security model. Reads use an RLS select policy plus a COLUMN-level select grant, not a security-definer RPC:
--   * every other learner-readable table is read through PostgREST under RLS, so the inbox gets the same
--     pagination, `count: 'exact', head: true` for the badge, and Realtime (which evaluates RLS per subscriber);
--   * the outbox internals stay hidden: the grant covers only id, user_id, kind, data, created_at, read_at
--     (never tickets / error / dedupe_key / attempts / claim and receipt timestamps / status / quiet);
--   * the policy shows the learner's own rows that are, or were meant to be, delivered (pending, sending, sent,
--     skipped) and never 'failed' rows.
-- Writes stay RPC-only (the table is server-written): mark_notifications_read only ever sets read_at on the
-- caller's own rows, so no update grant or policy is needed.
--
-- Inbox-only rows. private.queue_notification used to drop a notification when the learner had no iOS/Android
-- device, so a web-only learner's inbox would always be empty. It now stores the row as status 'skipped',
-- error 'no_device' (nothing to send, no drain poke) and still returns null to the producers. The scheduled
-- producers (daily reminder, streak, exam countdown) keep requiring a device in their own filters, so in practice
-- the inbox-only rows are "study set ready" notifications.
--
-- Retention: private.cleanup_engagement_data deletes settled rows after 30 days, so the inbox shows 30 days.

alter table public.notification_log add column read_at timestamptz;

create index notification_log_inbox_idx on public.notification_log (user_id, created_at desc, id desc);
create index notification_log_unread_idx on public.notification_log (user_id) where read_at is null;

grant select (id, user_id, kind, data, created_at, read_at) on public.notification_log to authenticated;
create policy notification_log_select on public.notification_log for select to authenticated
  using ((select auth.uid()) = user_id and status in ('pending', 'sending', 'sent', 'skipped'));

create or replace function private.queue_notification(p_user_id uuid, p_kind text, p_dedupe_key text, p_data jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not private.has_push_device(p_user_id) then
    -- inbox only: nothing to send
    insert into public.notification_log (user_id, kind, dedupe_key, data, status, error)
    values (p_user_id, p_kind, p_dedupe_key, coalesce(p_data, '{}'::jsonb), 'skipped', 'no_device')
    on conflict (user_id, kind, dedupe_key) do nothing;
    return null;
  end if;
  insert into public.notification_log (user_id, kind, dedupe_key, data)
  values (p_user_id, p_kind, p_dedupe_key, coalesce(p_data, '{}'::jsonb))
  on conflict (user_id, kind, dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function private.queue_notification(uuid, text, text, jsonb) from public, anon, authenticated;

-- Mark the caller's notifications read. p_ids null = all of them. Returns how many rows changed
-- (already-read, failed and other learners' ids are ignored). Raises not_authenticated, invalid_ids (> 500 ids).
create function public.mark_notifications_read(p_ids bigint[] default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_n   integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_ids is not null and cardinality(p_ids) > 500 then
    raise exception 'invalid_ids' using errcode = '22023';
  end if;
  update public.notification_log n
  set read_at = now()
  where n.user_id = v_uid
    and n.read_at is null
    and n.status in ('pending', 'sending', 'sent', 'skipped')
    and (p_ids is null or n.id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

-- Realtime: new rows (and read_at changes) reach the signed-in learner's inbox / badge live.
alter publication supabase_realtime add table public.notification_log;
