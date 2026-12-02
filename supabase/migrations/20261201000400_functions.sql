-- Trigger functions and private helpers
-- Source: docs/database.md section 3

-- 3.1 New auth user -> profile + free entitlement
create function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')), ''),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  );
  insert into public.entitlements (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 3.2 Small helpers (SQL, invoker)
create function private.metric_period(p_metric public.usage_metric)
returns text language sql immutable set search_path = '' as $$
  select case p_metric
    when 'tutor_messages' then 'day'
    when 'generations' then 'day'
    when 'courses' then 'total'
    else 'month' end;
$$;

create function private.user_today(p_user_id uuid)
returns date language sql stable set search_path = '' as $$
  select (now() at time zone coalesce(
    (select p.timezone from public.profiles p where p.id = p_user_id), 'UTC'))::date;
$$;

-- Quota periods are UTC, never the profile timezone: clients can change their timezone, and a per-user
-- period would let them land in a fresh (empty) period by switching it. user_today is for display and streaks.
create function private.period_start(p_user_id uuid, p_metric public.usage_metric)
returns date language sql stable set search_path = '' as $$
  select case private.metric_period(p_metric)
    when 'day'   then (now() at time zone 'UTC')::date
    when 'month' then date_trunc('month', now() at time zone 'UTC')::date
    else date '1970-01-01' end;
$$;

create function private.effective_plan(p_user_id uuid)
returns public.plan language sql stable set search_path = '' as $$
  select coalesce((
    select case
      when e.plan = 'pro'
       and e.status in ('active', 'grace_period', 'canceled')   -- canceled = renewal off, access until period end
       and case when e.store = 'promotional'
                then coalesce(e.current_period_end, 'infinity'::timestamptz) > now()
                else e.current_period_end > now() end
      then 'pro'::public.plan else 'free'::public.plan end
    from public.entitlements e where e.user_id = p_user_id
  ), 'free'::public.plan);
$$;

-- Current and best streak. A day counts if anything was studied (minutes or cards).
-- The current streak survives until the end of today if yesterday was studied.
create function private.streak(p_user_id uuid, out current_streak integer, out best_streak integer)
language sql stable set search_path = '' as $$
  with days as (
    select a.day from public.study_activity a
    where a.user_id = p_user_id and (a.minutes_studied > 0 or a.cards_reviewed > 0)
  ), islands as (
    select max(d.day) as end_day, count(*)::integer as len
    from (select day, day - (row_number() over (order by day))::integer as grp from days) d
    group by d.grp
  )
  select
    coalesce(max(len) filter (where end_day >= private.user_today(p_user_id) - 1), 0),
    coalesce(max(len), 0)
  from islands;
$$;

-- 3.3 Quota (called only from SECURITY DEFINER contexts)
create function private.assert_quota(p_user_id uuid, p_metric public.usage_metric, p_amount bigint default 1)
returns void language plpgsql set search_path = '' as $$
declare
  v_plan  public.plan := private.effective_plan(p_user_id);
  v_limit bigint;
  v_used  bigint;
begin
  -- serialise quota checks per user for the rest of the transaction
  perform pg_advisory_xact_lock(hashtextextended('quota:' || p_user_id::text, 0));

  select l.limit_value into v_limit
  from public.plan_limits l where l.plan = v_plan and l.metric = p_metric;
  if v_limit is null then return; end if;            -- no row or null = unlimited

  if p_metric = 'courses' then
    select count(*) into v_used from public.courses c
    where c.user_id = p_user_id and not c.is_archived;
  else
    select coalesce(sum(u.used), 0) into v_used from public.usage_counters u
    where u.user_id = p_user_id and u.metric = p_metric
      and u.period_start = private.period_start(p_user_id, p_metric);
  end if;

  if v_used + p_amount > v_limit then
    raise exception using
      errcode = 'P0001',
      message = 'quota_exceeded',
      detail  = json_build_object('metric', p_metric, 'limit', v_limit, 'used', v_used, 'plan', v_plan)::text,
      hint    = 'upgrade';
  end if;
end $$;

create function private.bump_usage(p_user_id uuid, p_metric public.usage_metric, p_amount bigint default 1)
returns void language sql set search_path = '' as $$
  insert into public.usage_counters as u (user_id, metric, period_start, used)
  values (p_user_id, p_metric, private.period_start(p_user_id, p_metric), p_amount)
  on conflict (user_id, metric, period_start)
  do update set used = u.used + excluded.used, updated_at = now();
$$;

create function private.enqueue_job(
  p_user_id uuid, p_kind public.job_kind, p_input jsonb,
  p_course_id uuid default null, p_material_id uuid default null,
  p_study_set_id uuid default null, p_batch_id uuid default null)
returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  -- one learner cannot fill the shared worker queue: cap their unfinished jobs
  perform pg_advisory_xact_lock(hashtextextended('jobs:' || p_user_id::text, 0));
  if (select count(*) from public.jobs j
      where j.user_id = p_user_id and j.status in ('queued', 'running')) >= 20 then
    raise exception 'too_many_jobs' using errcode = 'P0001', hint = 'wait';
  end if;
  insert into public.jobs (user_id, kind, input, course_id, material_id, study_set_id, batch_id)
  values (p_user_id, p_kind, p_input, p_course_id, p_material_id, p_study_set_id, p_batch_id)
  returning id into v_id;
  return v_id;
end $$;

create function private.award_badge(p_user_id uuid, p_badge text)
returns void language sql set search_path = '' as $$
  insert into public.user_badges (user_id, badge) values (p_user_id, p_badge)
  on conflict do nothing;
$$;

-- Daily roll-up + activity badges.
create function private.touch_activity(p_user_id uuid, p_minutes integer, p_cards integer)
returns void language plpgsql set search_path = '' as $$
declare
  v_local  timestamp := now() at time zone coalesce(
             (select p.timezone from public.profiles p where p.id = p_user_id), 'UTC');
  v_streak record;
  v_cards  bigint;
begin
  insert into public.study_activity as a (user_id, day, minutes_studied, cards_reviewed, last_activity_at)
  values (p_user_id, v_local::date, p_minutes, p_cards, now())
  on conflict (user_id, day) do update set
    minutes_studied  = a.minutes_studied + excluded.minutes_studied,
    cards_reviewed   = a.cards_reviewed + excluded.cards_reviewed,
    last_activity_at = now();

  if extract(hour from v_local) >= 23 or extract(hour from v_local) < 4 then
    perform private.award_badge(p_user_id, 'night_owl');
  end if;

  select * into v_streak from private.streak(p_user_id);
  if v_streak.current_streak >= 7 then
    perform private.award_badge(p_user_id, 'streak_7');
  end if;

  if p_cards > 0 then
    select coalesce(sum(a.cards_reviewed), 0) into v_cards
    from public.study_activity a where a.user_id = p_user_id;
    if v_cards >= 1000 then perform private.award_badge(p_user_id, 'cards_1000'); end if;
  end if;
end $$;

-- 3.4 Mastery (first-cut formula, see Open questions)
-- topic = mean of (accuracy of the last 20 quiz answers on the topic) and (% of topic cards in Review state),
-- using whichever signals exist. Course = mean of its topics.
create function private.refresh_topic_mastery(p_topic_id uuid)
returns void language plpgsql set search_path = '' as $$
declare
  v_quiz  numeric;
  v_cards numeric;
begin
  select avg(case when x.is_correct then 100 else 0 end) into v_quiz
  from (
    select a.is_correct
    from public.quiz_answers a
    join public.quiz_questions q on q.id = a.question_id
    where q.topic_id = p_topic_id
    order by a.answered_at desc
    limit 20
  ) x;

  select 100.0 * count(*) filter (where f.state = 2) / nullif(count(*), 0) into v_cards
  from public.flashcards f where f.topic_id = p_topic_id;

  update public.topics
  set mastery = round(coalesce((coalesce(v_quiz, v_cards) + coalesce(v_cards, v_quiz)) / 2, 0), 2)
  where id = p_topic_id;
end $$;

create function private.refresh_course_mastery(p_course_id uuid)
returns void language sql set search_path = '' as $$
  update public.courses c
  set mastery = coalesce((select round(avg(t.mastery), 2) from public.topics t where t.course_id = c.id), 0)
  where c.id = p_course_id;
$$;

-- 3.5 Table triggers

-- Free plan: max N active courses (insert, or un-archiving).
create function private.enforce_course_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not new.is_archived then perform private.assert_quota(new.user_id, 'courses', 1); end if;
  elsif old.is_archived and not new.is_archived then
    perform private.assert_quota(new.user_id, 'courses', 1);
  end if;
  return new;
end $$;
create trigger courses_limit before insert or update of is_archived on public.courses
  for each row execute function private.enforce_course_limit();

-- Keep study_sets.item_count in sync when learners add/delete cards.
create function private.sync_flashcard_count()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_set uuid;
begin
  if tg_op = 'DELETE' then v_set := old.study_set_id; else v_set := new.study_set_id; end if;
  update public.study_sets s
  set item_count = (select count(*) from public.flashcards f where f.study_set_id = s.id)
  where s.id = v_set;
  return null;
end $$;
create trigger flashcards_count after insert or delete on public.flashcards
  for each row execute function private.sync_flashcard_count();

-- Quiz answers: compute is_correct server-side; no answers after finishing; question must belong to the quiz.
create function private.quiz_answer_before_insert()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_attempt_set uuid;
  v_finished    timestamptz;
  v_question_set uuid;
  v_correct     smallint;
begin
  select a.study_set_id, a.finished_at into v_attempt_set, v_finished
  from public.quiz_attempts a where a.id = new.attempt_id;
  if v_finished is not null then
    raise exception 'attempt_finished' using errcode = 'P0001';
  end if;

  select q.study_set_id, q.correct_index into v_question_set, v_correct
  from public.quiz_questions q where q.id = new.question_id;
  if v_question_set is distinct from v_attempt_set then
    raise exception 'question_not_in_quiz' using errcode = 'P0001';
  end if;

  new.is_correct  := coalesce(new.selected_index = v_correct, false);
  new.answered_at := now();
  return new;
end $$;
create trigger quiz_answers_check before insert on public.quiz_answers
  for each row execute function private.quiz_answer_before_insert();

-- Written answers are editable by the learner only while in draft.
create function private.guard_test_answer()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.status <> 'draft' then
    raise exception 'answer_locked' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger test_answers_guard before update on public.test_answers
  for each row execute function private.guard_test_answer();

-- When the last answer of an attempt is graded (by the worker), total the attempt.
create function private.total_test_attempt()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_set    uuid;
  v_total  integer;
  v_max    integer;
  v_done   integer;
  v_points numeric;
begin
  if new.status not in ('graded', 'failed') or new.status = old.status then return null; end if;

  select a.study_set_id into v_set from public.test_attempts a where a.id = new.attempt_id;
  select count(*), coalesce(sum(q.points), 0) into v_total, v_max
  from public.test_questions q where q.study_set_id = v_set;
  select count(*), coalesce(sum(t.score), 0) into v_done, v_points
  from public.test_answers t
  where t.attempt_id = new.attempt_id and t.status in ('graded', 'failed');

  if v_done >= v_total then
    update public.test_attempts
    set finished_at   = now(),
        score_points  = v_points,
        max_points    = v_max,
        score_percent = case when v_max > 0 then round(100 * v_points / v_max, 2) else 0 end
    where id = new.attempt_id and finished_at is null;
    update public.study_sets set last_studied_at = now() where id = v_set;
  end if;
  return null;
end $$;
create trigger test_answers_total after update of status on public.test_answers
  for each row execute function private.total_test_attempt();

-- Exams with "Add to study planner" ask the worker to (re)build sessions.
create function private.enqueue_plan_for_exam()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.add_to_planner and new.starts_at > now() then
      perform private.enqueue_job(new.user_id, 'generate_plan', jsonb_build_object('exam_id', new.id), new.course_id);
    end if;
  elsif (new.starts_at is distinct from old.starts_at or new.add_to_planner is distinct from old.add_to_planner)
        and not exists (select 1 from public.jobs j     -- a queued rebuild for this exam already covers the change
                        where j.user_id = new.user_id and j.kind = 'generate_plan' and j.status = 'queued'
                          and j.input ->> 'exam_id' = new.id::text) then
    perform private.enqueue_job(new.user_id, 'generate_plan', jsonb_build_object('exam_id', new.id), new.course_id);
  end if;
  return null;
end $$;
create trigger exams_enqueue_plan after insert or update of starts_at, add_to_planner on public.exams
  for each row execute function private.enqueue_plan_for_exam();


-- request_generation input validation: bounded size, known keys per kind, bounded topic lists, safe voice ids.
-- (Workers must take user_id and material ids from the job row and its foreign keys, never from settings.)
create function private.validate_generation_output(p_output jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  v_kind     text := p_output ->> 'kind';
  v_settings jsonb := coalesce(p_output -> 'settings', '{}'::jsonb);
  v_allowed  text[];
  v_key      text;
begin
  if jsonb_typeof(p_output) is distinct from 'object' or jsonb_typeof(v_settings) is distinct from 'object'
     or octet_length(p_output::text) >= 4096 then
    raise exception 'invalid_outputs' using errcode = '22023';
  end if;

  v_allowed := case v_kind
    when 'notes'        then array['focus_topics']
    when 'lesson'       then array['focus_topics']
    when 'flashcards'   then array['count', 'focus_topics']
    when 'quiz'         then array['question_count', 'topics', 'timed', 'seconds_per_question']
    when 'written_test' then array['question_count', 'topics', 'time_limit_minutes']
    when 'podcast'      then array['length_minutes', 'style', 'focus_topics', 'host1_voice', 'host2_voice']
    else array[]::text[] end;

  for v_key in select jsonb_object_keys(v_settings) loop
    if v_key <> all (v_allowed) then
      raise exception 'invalid_settings' using errcode = '22023', detail = 'unknown key ' || left(v_key, 40);
    end if;
  end loop;

  foreach v_key in array array['focus_topics', 'topics'] loop
    if v_settings ? v_key and (
         jsonb_typeof(v_settings -> v_key) is distinct from 'array'
         or jsonb_array_length(v_settings -> v_key) > 10
         or exists (select 1 from jsonb_array_elements(v_settings -> v_key) t
                    where jsonb_typeof(t.value) is distinct from 'string' or char_length(t.value #>> '{}') > 80)) then
      raise exception 'invalid_settings' using errcode = '22023', detail = v_key;
    end if;
  end loop;

  foreach v_key in array array['host1_voice', 'host2_voice'] loop
    if v_settings ? v_key and (v_settings ->> v_key) !~ '^[a-z0-9_]{1,32}$' then
      raise exception 'invalid_settings' using errcode = '22023', detail = v_key;
    end if;
  end loop;
end $$;

-- Cron (service role only): materials that never finished uploading expire after 24 hours (the Storage policy
-- stops accepting objects at the same time). Deletes the rows and returns their Storage folders; the worker removes
-- the objects through the Storage API (deleting storage.objects rows in SQL would leave the files behind).
create function private.expire_pending_materials()
returns setof text language sql security definer set search_path = '' as $$
  with gone as (
    delete from public.materials m
    where m.status = 'uploading' and m.created_at < now() - interval '1 day'
    returning m.user_id, m.id
  )
  select g.user_id::text || '/' || g.id::text || '/' from gone g;
$$;
