-- Grants and Row Level Security
-- Source: docs/database.md section 4

-- ===== profiles =====
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, avatar_path, study_level, subjects, goals, daily_goal_minutes, onboarded_at, timezone,
              notify_daily_reminder, daily_reminder_time, notify_exam_countdown, notify_streak_at_risk,
              notify_study_set_ready, theme, podcast_host1_voice, podcast_host2_voice, podcast_default_speed,
              default_difficulty)
  on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy profiles_update on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
-- no insert / delete policy: rows are created by on_auth_user_created and removed by the auth.users cascade

-- ===== entitlements (server-only writes) =====
alter table public.entitlements enable row level security;
revoke all on public.entitlements from anon, authenticated;
grant select on public.entitlements to authenticated;
create policy entitlements_select on public.entitlements for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== billing_events (no client access) =====
alter table public.billing_events enable row level security;
revoke all on public.billing_events from anon, authenticated;

-- ===== plan_limits (read-only reference) =====
alter table public.plan_limits enable row level security;
revoke all on public.plan_limits from anon, authenticated;
grant select on public.plan_limits to authenticated;
create policy plan_limits_select on public.plan_limits for select to authenticated using (true);

-- ===== usage_counters (server-only writes) =====
alter table public.usage_counters enable row level security;
revoke all on public.usage_counters from anon, authenticated;
grant select on public.usage_counters to authenticated;
create policy usage_counters_select on public.usage_counters for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== push_tokens (insert via register_push_token) =====
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
grant select, delete on public.push_tokens to authenticated;
create policy push_tokens_select on public.push_tokens for select to authenticated
  using ((select auth.uid()) = user_id);
create policy push_tokens_delete on public.push_tokens for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== courses =====
alter table public.courses enable row level security;
revoke all on public.courses from anon, authenticated;
grant select, delete on public.courses to authenticated;
grant insert (id, name, code, instructor, color, term, is_archived) on public.courses to authenticated;
grant update (name, code, instructor, color, term, is_archived) on public.courses to authenticated;
create policy courses_select on public.courses for select to authenticated
  using ((select auth.uid()) = user_id);
create policy courses_insert on public.courses for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy courses_update on public.courses for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy courses_delete on public.courses for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== exams =====
alter table public.exams enable row level security;
revoke all on public.exams from anon, authenticated;
grant select, delete on public.exams to authenticated;
grant insert (id, course_id, name, starts_at, has_time, score_percent, add_to_planner, countdown_reminders)
  on public.exams to authenticated;
grant update (name, starts_at, has_time, score_percent, add_to_planner, countdown_reminders)
  on public.exams to authenticated;
create policy exams_select on public.exams for select to authenticated
  using ((select auth.uid()) = user_id);
create policy exams_insert on public.exams for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy exams_update on public.exams for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy exams_delete on public.exams for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== topics (server-only writes) =====
alter table public.topics enable row level security;
revoke all on public.topics from anon, authenticated;
grant select on public.topics to authenticated;
create policy topics_select on public.topics for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== materials (insert via create_material) =====
alter table public.materials enable row level security;
revoke all on public.materials from anon, authenticated;
grant select, delete on public.materials to authenticated;
grant update (title) on public.materials to authenticated;
create policy materials_select on public.materials for select to authenticated
  using ((select auth.uid()) = user_id);
create policy materials_update on public.materials for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy materials_delete on public.materials for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== material_bookmarks =====
alter table public.material_bookmarks enable row level security;
revoke all on public.material_bookmarks from anon, authenticated;
grant select, delete on public.material_bookmarks to authenticated;
grant insert (id, material_id, at_seconds, label) on public.material_bookmarks to authenticated;
grant update (at_seconds, label) on public.material_bookmarks to authenticated;
create policy material_bookmarks_select on public.material_bookmarks for select to authenticated
  using ((select auth.uid()) = user_id);
create policy material_bookmarks_insert on public.material_bookmarks for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy material_bookmarks_update on public.material_bookmarks for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy material_bookmarks_delete on public.material_bookmarks for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== material_chunks (server-only writes) =====
alter table public.material_chunks enable row level security;
revoke all on public.material_chunks from anon, authenticated;
grant select on public.material_chunks to authenticated;
create policy material_chunks_select on public.material_chunks for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== study_sets (insert via request_generation) =====
alter table public.study_sets enable row level security;
revoke all on public.study_sets from anon, authenticated;
grant select, delete on public.study_sets to authenticated;
grant update (title, last_studied_at) on public.study_sets to authenticated;
create policy study_sets_select on public.study_sets for select to authenticated
  using ((select auth.uid()) = user_id);
create policy study_sets_update on public.study_sets for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy study_sets_delete on public.study_sets for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== study_set_materials (server-only writes) =====
alter table public.study_set_materials enable row level security;
revoke all on public.study_set_materials from anon, authenticated;
grant select on public.study_set_materials to authenticated;
create policy study_set_materials_select on public.study_set_materials for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== flashcards (content client-editable; FSRS columns only via record_card_review) =====
alter table public.flashcards enable row level security;
revoke all on public.flashcards from anon, authenticated;
grant select, delete on public.flashcards to authenticated;
grant insert (id, study_set_id, topic_id, position, front, back, explanation, memory_tip)
  on public.flashcards to authenticated;
grant update (topic_id, position, front, back, explanation, memory_tip) on public.flashcards to authenticated;
create policy flashcards_select on public.flashcards for select to authenticated
  using ((select auth.uid()) = user_id);
create policy flashcards_insert on public.flashcards for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy flashcards_update on public.flashcards for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy flashcards_delete on public.flashcards for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== card_reviews (RPC-only writes) =====
alter table public.card_reviews enable row level security;
revoke all on public.card_reviews from anon, authenticated;
grant select on public.card_reviews to authenticated;
create policy card_reviews_select on public.card_reviews for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== quiz_questions (server-only writes) =====
alter table public.quiz_questions enable row level security;
revoke all on public.quiz_questions from anon, authenticated;
grant select on public.quiz_questions to authenticated;
create policy quiz_questions_select on public.quiz_questions for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== quiz_attempts (client starts; finish_quiz_attempt scores) =====
alter table public.quiz_attempts enable row level security;
revoke all on public.quiz_attempts from anon, authenticated;
grant select on public.quiz_attempts to authenticated;
grant insert (id, study_set_id, timed, time_limit_seconds) on public.quiz_attempts to authenticated;
create policy quiz_attempts_select on public.quiz_attempts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy quiz_attempts_insert on public.quiz_attempts for insert to authenticated
  with check ((select auth.uid()) = user_id);
-- no update / delete policy

-- ===== quiz_answers =====
alter table public.quiz_answers enable row level security;
revoke all on public.quiz_answers from anon, authenticated;
grant select on public.quiz_answers to authenticated;
grant insert (id, attempt_id, question_id, selected_index, time_ms) on public.quiz_answers to authenticated;
create policy quiz_answers_select on public.quiz_answers for select to authenticated
  using ((select auth.uid()) = user_id);
create policy quiz_answers_insert on public.quiz_answers for insert to authenticated
  with check ((select auth.uid()) = user_id);
-- no update / delete policy: answers are final

-- ===== test_questions (server-only writes) =====
alter table public.test_questions enable row level security;
revoke all on public.test_questions from anon, authenticated;
grant select on public.test_questions to authenticated;
create policy test_questions_select on public.test_questions for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== test_attempts =====
alter table public.test_attempts enable row level security;
revoke all on public.test_attempts from anon, authenticated;
grant select on public.test_attempts to authenticated;
grant insert (id, study_set_id, time_limit_seconds) on public.test_attempts to authenticated;
create policy test_attempts_select on public.test_attempts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy test_attempts_insert on public.test_attempts for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- ===== test_answers (draft text client-editable; status/score/feedback server) =====
alter table public.test_answers enable row level security;
revoke all on public.test_answers from anon, authenticated;
grant select on public.test_answers to authenticated;
grant insert (id, attempt_id, question_id, answer_text) on public.test_answers to authenticated;
grant update (answer_text) on public.test_answers to authenticated;
create policy test_answers_select on public.test_answers for select to authenticated
  using ((select auth.uid()) = user_id);
create policy test_answers_insert on public.test_answers for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy test_answers_update on public.test_answers for update to authenticated
  using ((select auth.uid()) = user_id and status = 'draft') with check ((select auth.uid()) = user_id);

-- ===== lesson_parts =====
alter table public.lesson_parts enable row level security;
revoke all on public.lesson_parts from anon, authenticated;
grant select on public.lesson_parts to authenticated;
grant update (completed_at) on public.lesson_parts to authenticated;
create policy lesson_parts_select on public.lesson_parts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy lesson_parts_update on public.lesson_parts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ===== podcasts =====
alter table public.podcasts enable row level security;
revoke all on public.podcasts from anon, authenticated;
grant select on public.podcasts to authenticated;
grant update (playback_position_seconds, last_played_at) on public.podcasts to authenticated;
create policy podcasts_select on public.podcasts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy podcasts_update on public.podcasts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ===== tutor_threads =====
alter table public.tutor_threads enable row level security;
revoke all on public.tutor_threads from anon, authenticated;
grant select, delete on public.tutor_threads to authenticated;
grant insert (id, course_id, title) on public.tutor_threads to authenticated;
grant update (title) on public.tutor_threads to authenticated;
create policy tutor_threads_select on public.tutor_threads for select to authenticated
  using ((select auth.uid()) = user_id);
-- Archived courses are read-only history: no new tutor threads (the Free 2-course limit counts active courses).
create policy tutor_threads_insert on public.tutor_threads for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.courses c
                where c.id = course_id and c.user_id = (select auth.uid()) and not c.is_archived));
create policy tutor_threads_update on public.tutor_threads for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy tutor_threads_delete on public.tutor_threads for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== tutor_messages (user messages via send_tutor_message; assistant server-only) =====
alter table public.tutor_messages enable row level security;
revoke all on public.tutor_messages from anon, authenticated;
grant select on public.tutor_messages to authenticated;
create policy tutor_messages_select on public.tutor_messages for select to authenticated
  using ((select auth.uid()) = user_id);

-- ===== study_sessions =====
alter table public.study_sessions enable row level security;
revoke all on public.study_sessions from anon, authenticated;
grant select, delete on public.study_sessions to authenticated;
grant insert (id, course_id, study_set_id, exam_id, day, start_time, kind, title, duration_minutes, done, done_at)
  on public.study_sessions to authenticated;
grant update (course_id, study_set_id, day, start_time, kind, title, duration_minutes, done, done_at)
  on public.study_sessions to authenticated;
create policy study_sessions_select on public.study_sessions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy study_sessions_insert on public.study_sessions for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy study_sessions_update on public.study_sessions for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy study_sessions_delete on public.study_sessions for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ===== study_activity, user_badges, jobs (server/RPC-only writes) =====
alter table public.study_activity enable row level security;
revoke all on public.study_activity from anon, authenticated;
grant select on public.study_activity to authenticated;
create policy study_activity_select on public.study_activity for select to authenticated
  using ((select auth.uid()) = user_id);

alter table public.user_badges enable row level security;
revoke all on public.user_badges from anon, authenticated;
grant select on public.user_badges to authenticated;
create policy user_badges_select on public.user_badges for select to authenticated
  using ((select auth.uid()) = user_id);

alter table public.jobs enable row level security;
revoke all on public.jobs from anon, authenticated;
grant select on public.jobs to authenticated;
create policy jobs_select on public.jobs for select to authenticated
  using ((select auth.uid()) = user_id);

