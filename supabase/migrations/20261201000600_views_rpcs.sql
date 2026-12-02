-- Views, RPCs and function privileges
-- Source: docs/database.md sections 5, 6

-- Course list + course hub header.
create view public.course_overview with (security_invoker = true) as
select
  c.id, c.user_id, c.name, c.code, c.instructor, c.color, c.term, c.is_archived, c.mastery,
  c.created_at, c.updated_at,
  (select count(*) from public.materials m where m.course_id = c.id)  as material_count,
  (select count(*) from public.study_sets s where s.course_id = c.id) as study_set_count,
  ne.id as next_exam_id, ne.name as next_exam_name, ne.starts_at as next_exam_at, ne.has_time as next_exam_has_time
from public.courses c
left join lateral (
  select e.id, e.name, e.starts_at, e.has_time
  from public.exams e
  where e.course_id = c.id and e.starts_at >= now()
  order by e.starts_at
  limit 1
) ne on true;

-- Library rows, course-hub tiles, "continue where you left off".
create view public.study_set_overview with (security_invoker = true) as
select
  s.id, s.user_id, s.course_id,
  c.name as course_name, c.code as course_code, c.color as course_color,
  s.kind, s.status, s.title, s.difficulty, s.item_count, s.last_studied_at, s.created_at,
  case s.kind
    when 'flashcards' then (select count(*) from public.flashcards f where f.study_set_id = s.id and f.state = 2)
    when 'lesson'     then (select count(*) from public.lesson_parts lp where lp.study_set_id = s.id and lp.completed_at is not null)
  end as progress_count,             -- cards known / lesson parts done
  case s.kind
    when 'quiz'         then (select max(a.score_percent) from public.quiz_attempts a where a.study_set_id = s.id and a.finished_at is not null)
    when 'written_test' then (select max(t.score_percent) from public.test_attempts t where t.study_set_id = s.id and t.finished_at is not null)
  end as best_score_percent,
  case when s.kind = 'notes' then jsonb_array_length(coalesce(s.content -> 'key_terms', '[]'::jsonb)) end as key_term_count,
  case when s.kind = 'podcast' then (select p.duration_seconds from public.podcasts p where p.study_set_id = s.id) end as duration_seconds
from public.study_sets s
join public.courses c on c.id = s.course_id;

revoke all on public.course_overview, public.study_set_overview from anon, authenticated;
grant select on public.course_overview, public.study_set_overview to authenticated;

-- Step 1 of every material. Checks course ownership and quota and returns the row.
-- For files: materials.storage_path is assigned here ({user_id}/{material.id}/original); the client uploads to
-- exactly that path (Storage policy) and calls finish_material_upload. Nothing else may be written to the folder.
-- For typed text (kind = 'text'): processing is queued immediately.
-- For live recordings: call at "Start recording" so bookmarks have a material to attach to.
create function public.create_material(
  p_course_id    uuid,
  p_kind         public.material_kind,
  p_title        text,
  p_mime_type    text default null,
  p_size_bytes   bigint default null,
  p_text_content text default null)
returns public.materials
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
  v_row public.materials;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  perform 1 from public.courses c where c.id = p_course_id and c.user_id = v_uid and not c.is_archived;
  if not found then raise exception 'course_not_found' using errcode = 'P0002'; end if;

  if p_kind = 'text' and coalesce(btrim(p_text_content), '') = '' then
    raise exception 'text_required' using errcode = '22023';
  end if;
  if p_size_bytes > 524288000 then
    raise exception 'file_too_large' using errcode = '22023';
  end if;

  if p_kind = 'recording' then
    perform private.assert_quota(v_uid, 'lecture_seconds', 1);   -- some recording time left
  else
    perform private.assert_quota(v_uid, 'uploads', 1);
  end if;

  -- usage is counted in finish_material_upload, so bound the unfinished uploads (each may hold a 500 MB object)
  if p_kind <> 'text' and (select count(*) from public.materials m
                           where m.user_id = v_uid and m.status = 'uploading'
                             and m.created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many_pending_uploads' using errcode = 'P0001';
  end if;

  v_id := gen_random_uuid();
  insert into public.materials (id, user_id, course_id, kind, title, mime_type, size_bytes, text_content, status, recorded_at, storage_path)
  values (
    v_id, v_uid, p_course_id, p_kind, btrim(p_title), p_mime_type, p_size_bytes,
    case when p_kind = 'text' then p_text_content end,
    case when p_kind = 'text' then 'uploaded'::public.material_status else 'uploading'::public.material_status end,
    case when p_kind = 'recording' then now() end,
    case when p_kind <> 'text' then v_uid::text || '/' || v_id::text || '/original' end)
  returning * into v_row;

  if p_kind = 'text' then
    perform private.bump_usage(v_uid, 'uploads', 1);
    perform private.enqueue_job(v_uid, 'process_material', jsonb_build_object('material_id', v_row.id),
                                p_course_id, v_row.id);
  end if;

  return v_row;
end $$;

-- Step 2: the file is in Storage. Verifies the object, counts usage, queues processing. Returns the job id.
create function public.finish_material_upload(
  p_material_id      uuid,
  p_storage_path     text,
  p_duration_seconds integer default null,
  p_page_count       integer default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_row  public.materials;
  v_size bigint;
  v_mime text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select * into v_row from public.materials m
  where m.id = p_material_id and m.user_id = v_uid
  for update;
  if not found then raise exception 'material_not_found' using errcode = 'P0002'; end if;
  if v_row.status <> 'uploading' then raise exception 'already_finished' using errcode = 'P0001'; end if;
  if p_storage_path is distinct from v_row.storage_path then      -- only the path assigned by create_material
    raise exception 'invalid_path' using errcode = '22023';
  end if;

  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype' into v_size, v_mime
  from storage.objects o
  where o.bucket_id = 'materials' and o.name = p_storage_path;
  if not found then raise exception 'object_not_found' using errcode = 'P0002'; end if;

  -- Usage is checked and counted here, after the file exists (create_material only pre-checks, it counts nothing).
  -- A recording needs a real duration; the worker re-measures it (ffprobe) and may fail the material.
  if v_row.kind = 'recording' then
    if coalesce(p_duration_seconds, 0) <= 0 or p_duration_seconds > 86400
       or v_size > p_duration_seconds::bigint * 1000000 then
      raise exception 'invalid_duration' using errcode = '22023';
    end if;
    perform private.assert_quota(v_uid, 'lecture_seconds', p_duration_seconds);
  else
    perform private.assert_quota(v_uid, 'uploads', 1);
  end if;

  update public.materials
  set status           = 'uploaded',
      storage_path     = p_storage_path,
      size_bytes       = v_size,
      mime_type        = coalesce(v_mime, mime_type),
      duration_seconds = coalesce(p_duration_seconds, duration_seconds),
      page_count       = coalesce(p_page_count, page_count)
  where id = p_material_id;

  if v_row.kind = 'recording' then
    perform private.bump_usage(v_uid, 'lecture_seconds', p_duration_seconds);
  else
    perform private.bump_usage(v_uid, 'uploads', 1);
  end if;

  return private.enqueue_job(v_uid, 'process_material', jsonb_build_object('material_id', p_material_id),
                             v_row.course_id, p_material_id);
end $$;

-- "Generate 3 study sets". p_outputs = [{ kind, title?, difficulty?, settings }]
-- Returns { batch_id, items: [{ study_set_id, job_id, kind }] }.
-- Materials may still be processing (WebCreate lets you pick outputs while they finish); the generate job
-- waits (with a timeout) until its materials are ready. Materials still 'uploading' (no file yet) are rejected.
create function public.request_generation(
  p_course_id    uuid,
  p_material_ids uuid[],
  p_outputs      jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_batch   uuid := gen_random_uuid();
  v_profile public.profiles;
  v_output  jsonb;
  v_kind    public.study_set_kind;
  v_title   text;
  v_set_id  uuid;
  v_job_id  uuid;
  v_items   jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  perform 1 from public.courses c where c.id = p_course_id and c.user_id = v_uid and not c.is_archived;
  if not found then raise exception 'course_not_found' using errcode = 'P0002'; end if;

  if coalesce(cardinality(p_material_ids), 0) not between 1 and 20 then
    raise exception 'invalid_materials' using errcode = '22023';
  end if;
  if (select count(*) from public.materials m
      where m.id = any (p_material_ids) and m.user_id = v_uid and m.course_id = p_course_id
        and m.status in ('uploaded', 'processing', 'ready'))
     <> (select count(distinct x) from unnest(p_material_ids) as x) then
    raise exception 'materials_not_found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_outputs) is distinct from 'array' or jsonb_array_length(p_outputs) not between 1 and 6 then
    raise exception 'invalid_outputs' using errcode = '22023';
  end if;

  select * into v_profile from public.profiles p where p.id = v_uid;
  select m.title into v_title from public.materials m where m.id = p_material_ids[1];

  for v_output in select value from jsonb_array_elements(p_outputs) loop
    v_kind := (v_output ->> 'kind')::public.study_set_kind;
    perform private.validate_generation_output(v_output);

    perform private.assert_quota(v_uid, 'generations', 1);
    perform private.bump_usage(v_uid, 'generations', 1);

    if v_kind = 'podcast' then
      perform private.assert_quota(v_uid, 'podcasts', 1);
      perform private.bump_usage(v_uid, 'podcasts', 1);
    elsif v_kind = 'written_test' then
      perform private.assert_quota(v_uid, 'written_tests', 1);
      perform private.bump_usage(v_uid, 'written_tests', 1);
    end if;

    insert into public.study_sets (user_id, course_id, kind, title, difficulty, settings)
    values (
      v_uid, p_course_id, v_kind,
      left(coalesce(nullif(btrim(v_output ->> 'title'), ''), v_title), 120),
      coalesce((v_output ->> 'difficulty')::public.difficulty, v_profile.default_difficulty),
      coalesce(v_output -> 'settings', '{}'::jsonb))
    returning id into v_set_id;

    insert into public.study_set_materials (study_set_id, material_id, user_id)
    select distinct v_set_id, x, v_uid from unnest(p_material_ids) as x;

    if v_kind = 'podcast' then
      insert into public.podcasts (study_set_id, user_id, host1_voice, host2_voice, length_minutes, style, focus_topics)
      values (
        v_set_id, v_uid,
        coalesce(v_output -> 'settings' ->> 'host1_voice', v_profile.podcast_host1_voice),
        coalesce(v_output -> 'settings' ->> 'host2_voice', v_profile.podcast_host2_voice),
        coalesce((v_output -> 'settings' ->> 'length_minutes')::smallint, 10),
        coalesce((v_output -> 'settings' ->> 'style')::public.podcast_style, 'casual_chat'),
        coalesce(array(select jsonb_array_elements_text(v_output -> 'settings' -> 'focus_topics')), '{}'));
    end if;

    v_job_id := private.enqueue_job(
      v_uid, 'generate_study_set',
      jsonb_build_object('study_set_id', v_set_id, 'kind', v_kind,
                         'material_ids', to_jsonb(p_material_ids),
                         'settings', coalesce(v_output -> 'settings', '{}'::jsonb)),
      p_course_id, null, v_set_id, v_batch);

    v_items := v_items || jsonb_build_object('study_set_id', v_set_id, 'job_id', v_job_id, 'kind', v_kind);
  end loop;

  return jsonb_build_object('batch_id', v_batch, 'items', v_items);
end $$;

-- FSRS is computed in packages/core with ts-fsrs (same code on phone and web, works offline).
-- This RPC atomically appends the review log, writes the new card state and rolls up activity.
-- p_next = ts-fsrs Card after the review; p_log = ts-fsrs ReviewLog (both JSON-serialised).
create function public.record_card_review(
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
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select * into v_card from public.flashcards f
  where f.id = p_card_id and f.user_id = v_uid
  for update;
  if not found then raise exception 'card_not_found' using errcode = 'P0002'; end if;

  if v_rating is null or v_rating not between 1 and 4
     or (p_next ->> 'state')::smallint not between 0 and 3
     or (p_next ->> 'reps')::integer is distinct from v_card.reps + 1   -- stale state from another device
     or (p_next ->> 'stability')::double precision < 0
     or (p_next ->> 'due')::timestamptz < now() - interval '1 day' then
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
    coalesce((p_log ->> 'review')::timestamptz, now()),
    p_duration_ms);

  update public.flashcards
  set due            = (p_next ->> 'due')::timestamptz,
      stability      = (p_next ->> 'stability')::double precision,
      difficulty     = (p_next ->> 'difficulty')::double precision,
      elapsed_days   = coalesce((p_next ->> 'elapsed_days')::integer, 0),
      scheduled_days = coalesce((p_next ->> 'scheduled_days')::integer, 0),
      learning_steps = coalesce((p_next ->> 'learning_steps')::integer, 0),
      reps           = (p_next ->> 'reps')::integer,
      lapses         = (p_next ->> 'lapses')::integer,
      state          = (p_next ->> 'state')::smallint,
      last_review    = coalesce((p_next ->> 'last_review')::timestamptz, now())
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

-- Client flow: insert quiz_attempts -> insert quiz_answers (one per question) -> finish_quiz_attempt.
create function public.finish_quiz_attempt(p_attempt_id uuid)
returns public.quiz_attempts
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_attempt public.quiz_attempts;
  v_total   integer;
  v_correct integer;
  v_course  uuid;
  v_topic   uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select * into v_attempt from public.quiz_attempts a
  where a.id = p_attempt_id and a.user_id = v_uid
  for update;
  if not found then raise exception 'attempt_not_found' using errcode = 'P0002'; end if;
  if v_attempt.finished_at is not null then return v_attempt; end if;   -- idempotent

  select count(*) into v_total from public.quiz_questions q where q.study_set_id = v_attempt.study_set_id;
  select count(*) filter (where a.is_correct) into v_correct
  from public.quiz_answers a where a.attempt_id = p_attempt_id;

  update public.quiz_attempts
  set finished_at      = now(),
      question_count   = v_total,
      correct_count    = v_correct,
      score_percent    = case when v_total > 0 then round(100.0 * v_correct / v_total, 2) else 0 end,
      duration_seconds = greatest(0, extract(epoch from now() - started_at))::integer
  where id = p_attempt_id
  returning * into v_attempt;

  update public.study_sets set last_studied_at = now()
  where id = v_attempt.study_set_id
  returning course_id into v_course;

  for v_topic in
    select distinct q.topic_id from public.quiz_questions q
    where q.study_set_id = v_attempt.study_set_id and q.topic_id is not null
  loop
    perform private.refresh_topic_mastery(v_topic);
  end loop;
  perform private.refresh_course_mastery(v_course);

  if v_total > 0 and v_correct = v_total then
    perform private.award_badge(v_uid, 'perfect_quiz');
  end if;

  return v_attempt;
end $$;

-- Locks a written answer and queues AI grading. Returns the job id.
create function public.submit_test_answer(p_answer_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_answer public.test_answers;
  v_set    uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

  select * into v_answer from public.test_answers t
  where t.id = p_answer_id and t.user_id = v_uid
  for update;
  if not found then raise exception 'answer_not_found' using errcode = 'P0002'; end if;
  if v_answer.status <> 'draft' then raise exception 'already_submitted' using errcode = 'P0001'; end if;
  if btrim(v_answer.answer_text) = '' then raise exception 'empty_answer' using errcode = '22023'; end if;

  update public.test_answers set status = 'submitted', submitted_at = now() where id = p_answer_id;
  select a.study_set_id into v_set from public.test_attempts a where a.id = v_answer.attempt_id;

  return private.enqueue_job(v_uid, 'grade_test_answer', jsonb_build_object('test_answer_id', p_answer_id),
                             null, null, v_set);
end $$;

-- Creates the thread if needed, stores the user message, a pending assistant message, and queues the reply.
-- The app watches tutor_messages (Realtime) for the assistant row to stream / complete.
create function public.send_tutor_message(
  p_course_id uuid,
  p_content   text,
  p_thread_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_thread   uuid := p_thread_id;
  v_user_msg uuid;
  v_reply    uuid;
  v_job      uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if coalesce(char_length(btrim(p_content)), 0) not between 1 and 4000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;

  perform 1 from public.courses c where c.id = p_course_id and c.user_id = v_uid and not c.is_archived;
  if not found then raise exception 'course_not_found' using errcode = 'P0002'; end if;

  perform private.assert_quota(v_uid, 'tutor_messages', 1);

  if v_thread is null then
    insert into public.tutor_threads (user_id, course_id, title)
    values (v_uid, p_course_id, left(btrim(p_content), 80))
    returning id into v_thread;
  else
    perform 1 from public.tutor_threads t
    where t.id = v_thread and t.user_id = v_uid and t.course_id = p_course_id;
    if not found then raise exception 'thread_not_found' using errcode = 'P0002'; end if;
  end if;

  insert into public.tutor_messages (user_id, thread_id, role, content, status)
  values (v_uid, v_thread, 'user', btrim(p_content), 'complete')
  returning id into v_user_msg;

  insert into public.tutor_messages (user_id, thread_id, role, content, status)
  values (v_uid, v_thread, 'assistant', '', 'pending')
  returning id into v_reply;

  update public.tutor_threads set last_message_at = now() where id = v_thread;

  v_job := private.enqueue_job(
    v_uid, 'tutor_reply',
    jsonb_build_object('thread_id', v_thread, 'user_message_id', v_user_msg, 'assistant_message_id', v_reply),
    p_course_id);

  perform private.bump_usage(v_uid, 'tutor_messages', 1);

  return jsonb_build_object('thread_id', v_thread, 'user_message_id', v_user_msg,
                            'assistant_message_id', v_reply, 'job_id', v_job);
end $$;

-- Vector search for the tutor (and for workers building quizzes with citations).
-- Invoker: RLS limits learners to their own chunks; workers (service role) are scoped by course_id.
create function public.match_chunks(
  query_embedding extensions.vector(1024),
  p_course_id     uuid,
  match_count     integer default 8)
returns table (
  chunk_id       bigint,
  material_id    uuid,
  material_title text,
  content        text,
  page           integer,
  start_seconds  numeric,
  similarity     double precision)
language sql stable set search_path = '' as $$
  -- Exact search inside one course (btree on course_id; RLS limits learners to their own rows). An ANN index
  -- over all learners would post-filter its candidates by course and return too few rows.
  with c as materialized (
    select k.id, k.material_id, k.content, k.page, k.start_seconds, k.embedding
    from public.material_chunks k
    where k.course_id = p_course_id
  )
  select
    c.id, c.material_id, m.title, c.content, c.page, c.start_seconds,
    1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from c
  join public.materials m on m.id = c.material_id
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 50);
$$;

-- Study timer (core sends elapsed minutes when a study screen closes; capped).
create function public.log_study_time(p_minutes integer)
returns public.study_activity
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row public.study_activity;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_minutes is null or p_minutes not between 1 and 240 then
    raise exception 'invalid_minutes' using errcode = '22023';
  end if;
  perform private.touch_activity(v_uid, p_minutes, 0);
  select * into v_row from public.study_activity a
  where a.user_id = v_uid and a.day = private.user_today(v_uid);
  return v_row;
end $$;

-- Moves a push token to the current user (a device can change accounts).
create function public.register_push_token(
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
  -- A token is never moved between accounts here (anyone who learns a token could claim it). The app deletes its
  -- own token on sign-out (unregisterPushToken); a token still owned by someone else is refused.
  insert into public.push_tokens as t (user_id, token, platform, device_name)
  values (v_uid, p_token, p_platform, p_device_name)
  on conflict (token) do update
    set platform = excluded.platform, device_name = excluded.device_name, last_seen_at = now()
    where t.user_id = excluded.user_id;
  if not found then raise exception 'token_in_use' using errcode = 'P0001'; end if;
end $$;

-- Home screen in one round-trip.
create function public.get_dashboard()
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_today  date;
  v_streak record;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  v_today := private.user_today(v_uid);
  select * into v_streak from private.streak(v_uid);

  return jsonb_build_object(
    'today', v_today,
    'full_name', (select p.full_name from public.profiles p where p.id = v_uid),
    'daily_goal_minutes', (select p.daily_goal_minutes from public.profiles p where p.id = v_uid),
    'minutes_today', coalesce((select a.minutes_studied from public.study_activity a
                               where a.user_id = v_uid and a.day = v_today), 0),
    'current_streak', v_streak.current_streak,
    'best_streak', v_streak.best_streak,
    'upcoming_exams', coalesce((
      select jsonb_agg(x order by x.starts_at) from (
        select e.id, e.name, e.starts_at, e.has_time,
               c.id as course_id, c.name as course_name, c.code as course_code, c.color as course_color,
               c.mastery as readiness
        from public.exams e
        join public.courses c on c.id = e.course_id
        where e.user_id = v_uid and e.starts_at >= now() and not c.is_archived
        order by e.starts_at
        limit 5) x), '[]'::jsonb),
    'today_sessions', coalesce((
      select jsonb_agg(s order by s.start_time nulls last, s.created_at) from (
        select ss.id, ss.kind, ss.title, ss.duration_minutes, ss.done, ss.start_time, ss.created_at,
               ss.study_set_id, ss.course_id, c.name as course_name, c.color as course_color
        from public.study_sessions ss
        join public.courses c on c.id = ss.course_id
        where ss.user_id = v_uid and ss.day = v_today) s), '[]'::jsonb),
    'continue', coalesce((
      select jsonb_agg(r order by r.last_studied_at desc) from (
        select o.* from public.study_set_overview o
        where o.user_id = v_uid and o.last_studied_at is not null
        order by o.last_studied_at desc
        limit 5) r), '[]'::jsonb)
  );
end $$;

-- Progress dashboard + profile stats.
create function public.get_progress(p_days integer default 7, p_course_id uuid default null)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_today  date;
  v_streak record;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_days not between 1 and 366 then raise exception 'invalid_days' using errcode = '22023'; end if;
  v_today := private.user_today(v_uid);
  select * into v_streak from private.streak(v_uid);

  return jsonb_build_object(
    'current_streak', v_streak.current_streak,
    'best_streak',    v_streak.best_streak,
    'daily', (
      select jsonb_agg(jsonb_build_object('day', g.d::date,
                                          'minutes', coalesce(a.minutes_studied, 0),
                                          'cards', coalesce(a.cards_reviewed, 0)) order by g.d)
      from generate_series((v_today - (p_days - 1))::timestamp, v_today::timestamp, interval '1 day') as g(d)
      left join public.study_activity a on a.user_id = v_uid and a.day = g.d::date),
    'total_minutes',  (select coalesce(sum(a.minutes_studied), 0) from public.study_activity a where a.user_id = v_uid),
    'cards_reviewed', (select coalesce(sum(a.cards_reviewed), 0) from public.study_activity a where a.user_id = v_uid),
    'cards_mastered', (select count(*) from public.flashcards f where f.user_id = v_uid and f.state = 2),
    'quiz_avg', (select round(avg(q.score_percent), 1) from public.quiz_attempts q
                 where q.user_id = v_uid and q.finished_at is not null),
    'test_avg', (select round(avg(t.score_percent), 1) from public.test_attempts t
                 where t.user_id = v_uid and t.finished_at is not null),
    'score_history', coalesce((
      select jsonb_agg(h order by h.finished_at) from (
        select 'quiz' as kind, q.study_set_id, q.finished_at, q.score_percent
        from public.quiz_attempts q
        where q.user_id = v_uid and q.finished_at >= now() - interval '90 days'
        union all
        select 'written_test', t.study_set_id, t.finished_at, t.score_percent
        from public.test_attempts t
        where t.user_id = v_uid and t.finished_at >= now() - interval '90 days') h), '[]'::jsonb),
    'topic_mastery', case when p_course_id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('topic_id', t.id, 'name', t.name, 'mastery', t.mastery) order by t.mastery desc)
      from public.topics t where t.user_id = v_uid and t.course_id = p_course_id), '[]'::jsonb) end,
    'badges', coalesce((
      select jsonb_agg(jsonb_build_object('badge', b.badge, 'earned_at', b.earned_at) order by b.earned_at)
      from public.user_badges b where b.user_id = v_uid), '[]'::jsonb)
  );
end $$;

-- Paywall / subscription screen / pre-flight checks before showing an upload or record button.
create function public.get_usage()
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_plan public.plan;
  v_ent  public.entitlements;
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
    'metrics', (
      select jsonb_object_agg(m.metric, jsonb_build_object(
        'used', case when m.metric = 'courses'
                     then (select count(*) from public.courses c where c.user_id = v_uid and not c.is_archived)
                     else coalesce(u.used, 0) end,
        'limit', l.limit_value,                       -- null = unlimited
        'period', private.metric_period(m.metric)))
      from unnest(enum_range(null::public.usage_metric)) as m(metric)
      left join public.plan_limits l on l.plan = v_plan and l.metric = m.metric
      left join public.usage_counters u
        on u.user_id = v_uid and u.metric = m.metric and u.period_start = private.period_start(v_uid, m.metric))
  );
end $$;

-- Public RPCs: signed-in users only.
revoke execute on function
  public.create_material(uuid, public.material_kind, text, text, bigint, text),
  public.finish_material_upload(uuid, text, integer, integer),
  public.request_generation(uuid, uuid[], jsonb),
  public.record_card_review(uuid, jsonb, jsonb, integer),
  public.finish_quiz_attempt(uuid),
  public.submit_test_answer(uuid),
  public.send_tutor_message(uuid, text, uuid),
  public.match_chunks(extensions.vector, uuid, integer),
  public.log_study_time(integer),
  public.register_push_token(text, public.push_platform, text),
  public.get_dashboard(),
  public.get_progress(integer, uuid),
  public.get_usage()
from public, anon;

grant execute on function
  public.create_material(uuid, public.material_kind, text, text, bigint, text),
  public.finish_material_upload(uuid, text, integer, integer),
  public.request_generation(uuid, uuid[], jsonb),
  public.record_card_review(uuid, jsonb, jsonb, integer),
  public.finish_quiz_attempt(uuid),
  public.submit_test_answer(uuid),
  public.send_tutor_message(uuid, text, uuid),
  public.match_chunks(extensions.vector, uuid, integer),
  public.log_study_time(integer),
  public.register_push_token(text, public.push_platform, text),
  public.get_dashboard(),
  public.get_progress(integer, uuid),
  public.get_usage()
to authenticated;
grant execute on function public.match_chunks(extensions.vector, uuid, integer) to service_role;

-- Private helpers: nothing by default; the read-only ones used by invoker RPCs are granted back.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.metric_period(public.usage_metric),
  private.user_today(uuid),
  private.period_start(uuid, public.usage_metric),
  private.effective_plan(uuid),
  private.streak(uuid)
to authenticated;
grant execute on all functions in schema private to service_role;

