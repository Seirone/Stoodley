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
    begin
      perform private.enqueue_replan(old.user_id, 'exam_deleted', old.id);
    exception when raise_exception then null;   -- too_many_jobs must never block deleting an exam
    end;
  end if;
  return null;
end $$;
create trigger exams_replan_on_delete after delete on public.exams
  for each row execute function private.replan_on_exam_delete();

create function private.replan_on_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.has_planner_exam(new.id) then
    begin
      perform private.enqueue_replan(new.id, 'settings_changed');
    exception when raise_exception then null;   -- too_many_jobs must never block saving settings
    end;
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
    begin
      perform private.enqueue_replan(new.user_id, 'course_changed');
    exception when raise_exception then null;   -- too_many_jobs must never block archiving a course
    end;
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
