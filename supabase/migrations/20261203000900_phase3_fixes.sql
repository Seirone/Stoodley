-- Phase 3 review fixes (append-only). See docs/product-logic.md 5.1/5.4, 7.2, 7.3, 8.

-- P3-01 / P3-02: the replan producers must never abort a batch or block a user write on too_many_jobs.
-- enqueue_replan: the trigger path passes no reason (absent in job input, as before).
create or replace function private.enqueue_replan(p_user_id uuid, p_reason text, p_exam_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select j.id into v_id from public.jobs j
  where j.user_id = p_user_id and j.kind = 'generate_plan' and j.status = 'queued'
  limit 1;
  if v_id is not null then return v_id; end if;
  return private.enqueue_job(p_user_id, 'generate_plan',
           jsonb_build_object('exam_id', p_exam_id)
           || case when p_reason is null then '{}'::jsonb else jsonb_build_object('reason', p_reason) end);
end $$;

-- Exam insert / reschedule: one global queued re-plan per learner; never blocks the exam write.
create or replace function private.enqueue_plan_for_exam()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' and new.add_to_planner and new.starts_at > now())
     or (tg_op = 'UPDATE'
         and (new.starts_at is distinct from old.starts_at or new.add_to_planner is distinct from old.add_to_planner)) then
    begin
      perform private.enqueue_replan(new.user_id, null, new.id);
    exception when raise_exception then null;   -- too_many_jobs must never block an exam write
    end;
  end if;
  return null;
end $$;

create or replace function private.enqueue_daily_replans()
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
    begin
      perform private.enqueue_replan(v_user, 'daily');
      v_n := v_n + 1;
    exception when raise_exception then null;   -- one learner at the job limit must not abort the cohort
    end;
  end loop;
  return v_n;
end $$;

-- P3-04: refusals and invalid settings are driven by the learner's own input: not refundable.
create or replace function private.refund_job_usage(p_job_id uuid)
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
  if v_code in ('quota_exceeded', 'not_found', 'content_refused', 'invalid_settings') then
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

-- P3-05: at most 8 devices per learner (the most recently seen win).
create or replace function public.register_push_token(
  p_token       text,
  p_platform    public.push_platform,
  p_device_name text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if coalesce(char_length(p_token), 0) not between 10 and 4096 then
    raise exception 'invalid_token' using errcode = '22023';
  end if;
  insert into public.push_tokens as t (user_id, token, platform, device_name)
  values (v_uid, p_token, p_platform, p_device_name)
  on conflict (token) do update
    set platform = excluded.platform, device_name = excluded.device_name, last_seen_at = now()
    where t.user_id = excluded.user_id;
  if not found then raise exception 'token_in_use' using errcode = 'P0001'; end if;
  delete from public.push_tokens d
  where d.user_id = v_uid
    and d.id in (select x.id from public.push_tokens x where x.user_id = v_uid
                 order by x.last_seen_at desc, x.created_at desc, x.id offset 8);
end $$;

-- P3-09: a card review counts toward the local day (and hour) it happened, not the day it synced.
drop function private.touch_activity(uuid, integer, integer);
create function private.touch_activity(p_user_id uuid, p_minutes integer, p_cards integer,
                                       p_at timestamptz default now())
returns void language plpgsql set search_path = '' as $$
declare
  v_local  timestamp := p_at at time zone coalesce(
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
revoke execute on function private.touch_activity(uuid, integer, integer, timestamptz) from public, anon, authenticated;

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
     or (p_next ->> 'reps')::integer is distinct from v_card.reps + 1
     or v_lapses is null or v_lapses not between v_card.lapses and v_card.lapses + 1
     or (v_rating > 1 and v_lapses <> v_card.lapses)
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

  perform private.touch_activity(v_uid, 0, 1, least(v_review, now()));
  if v_card.topic_id is not null then perform private.refresh_topic_mastery(v_card.topic_id); end if;
  perform private.refresh_course_mastery(v_course);

  return v_card;
end $$;

-- P3-14: the exam countdown scan can use an index on starts_at.
create index exams_countdown_idx on public.exams (starts_at) where countdown_reminders;

-- P3-15: retention. notification_log: 30 days. billing_events: payload (customer PII) redacted after 90 days.
create function private.cleanup_engagement_data()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notification_log where created_at < now() - interval '30 days' and status not in ('pending', 'sending');
  update public.billing_events set payload = jsonb_build_object('redacted', true)
  where received_at < now() - interval '90 days' and payload <> jsonb_build_object('redacted', true);
end $$;
revoke execute on function private.cleanup_engagement_data() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('stoodley-cleanup', '17 4 * * *', 'select private.cleanup_engagement_data();');
  end if;
end $$;
