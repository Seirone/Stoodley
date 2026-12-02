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
