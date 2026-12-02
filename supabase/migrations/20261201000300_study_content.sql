-- Study sets, flashcards, quizzes, tests, lessons, podcasts, tutor, planner, jobs
-- Source: docs/database.md sections 2.4-2.11

create table public.study_sets (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id       uuid not null,
  kind            public.study_set_kind not null,
  status          public.study_set_status not null default 'queued',   -- server
  title           text not null check (char_length(title) between 1 and 120), -- client may rename
  difficulty      public.difficulty,
  settings        jsonb not null default '{}',  -- the generation request (typed per kind in packages/core)
  content         jsonb,                        -- server; kind = 'notes' only (shape below)
  item_count      integer not null default 0 check (item_count >= 0), -- cards / questions / sections / parts
  error           text,                                                -- server
  last_studied_at timestamptz,                  -- "Continue where you left off"
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, user_id),
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade,
  check (jsonb_typeof(settings) = 'object')
);
create index study_sets_user_created_idx on public.study_sets (user_id, created_at desc);
create index study_sets_course_kind_idx on public.study_sets (course_id, kind);
create index study_sets_user_recent_idx on public.study_sets (user_id, last_studied_at desc)
  where last_studied_at is not null;
create trigger study_sets_updated_at before update on public.study_sets
  for each row execute function private.set_updated_at();

-- Server-only. Which materials a set was generated from ("from Lecture 12 PDF").
create table public.study_set_materials (
  study_set_id uuid not null,
  material_id  uuid not null,
  user_id      uuid not null references auth.users (id) on delete cascade,
  primary key (study_set_id, material_id),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade,
  foreign key (material_id, user_id) references public.materials (id, user_id) on delete cascade
);
create index study_set_materials_material_idx on public.study_set_materials (material_id);

create table public.flashcards (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  study_set_id   uuid not null,
  topic_id       uuid,
  position       integer not null default 0,
  front          text not null check (char_length(front) between 1 and 1000),
  back           text not null check (char_length(back) between 1 and 2000),
  explanation    text check (char_length(explanation) <= 2000),   -- "4 ATP are produced but 2 are invested..."
  memory_tip     text check (char_length(memory_tip) <= 500),     -- "Spend 2, earn 4."
  -- FSRS state (ts-fsrs Card). Written only by record_card_review.
  due            timestamptz not null default now(),
  stability      double precision not null default 0 check (stability >= 0),
  difficulty     double precision not null default 0,
  elapsed_days   integer not null default 0,
  scheduled_days integer not null default 0,
  learning_steps integer not null default 0,
  reps           integer not null default 0 check (reps >= 0),
  lapses         integer not null default 0 check (lapses >= 0),
  state          smallint not null default 0 check (state between 0 and 3), -- 0 New, 1 Learning, 2 Review, 3 Relearning
  last_review    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, user_id),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade,
  foreign key (topic_id, user_id) references public.topics (id, user_id) on delete set null (topic_id)
);
create index flashcards_set_position_idx on public.flashcards (study_set_id, position);
create index flashcards_set_due_idx on public.flashcards (study_set_id, due);
create index flashcards_user_due_idx on public.flashcards (user_id, due);
create index flashcards_topic_idx on public.flashcards (topic_id);
create trigger flashcards_updated_at before update on public.flashcards
  for each row execute function private.set_updated_at();

-- Server/RPC-only append log (ts-fsrs ReviewLog), for undo, stats and future FSRS parameter optimisation.
create table public.card_reviews (
  id                bigint generated always as identity primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  card_id           uuid not null,
  study_set_id      uuid not null,
  rating            smallint not null check (rating between 1 and 4), -- Again, Hard, Good, Easy
  state             smallint check (state between 0 and 3),
  due               timestamptz,
  stability         double precision,
  difficulty        double precision,
  elapsed_days      integer,
  last_elapsed_days integer,
  scheduled_days    integer,
  learning_steps    integer,
  reviewed_at       timestamptz not null default now(),
  duration_ms       integer check (duration_ms >= 0),
  foreign key (card_id, user_id) references public.flashcards (id, user_id) on delete cascade,
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade
);
create index card_reviews_user_time_idx on public.card_reviews (user_id, reviewed_at desc);
create index card_reviews_card_idx on public.card_reviews (card_id, reviewed_at desc);

-- Server-only (AI-generated).
create table public.quiz_questions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  study_set_id       uuid not null,
  topic_id           uuid,
  position           integer not null,
  prompt             text not null,
  choices            jsonb not null check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) between 2 and 6),
  correct_index      smallint not null check (correct_index between 0 and 5),
  explanation        text not null,
  source_material_id uuid,
  source_page        integer,
  source_label       text,          -- "Lecture 10 slides, p. 8"
  created_at         timestamptz not null default now(),
  unique (id, user_id),
  unique (study_set_id, position),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade,
  foreign key (topic_id, user_id) references public.topics (id, user_id) on delete set null (topic_id),
  foreign key (source_material_id, user_id) references public.materials (id, user_id) on delete set null (source_material_id)
);
create index quiz_questions_topic_idx on public.quiz_questions (topic_id);

-- Client inserts (start); score columns written by finish_quiz_attempt.
create table public.quiz_attempts (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  study_set_id       uuid not null,
  timed              boolean not null default false,
  time_limit_seconds integer check (time_limit_seconds > 0),
  question_count     integer,
  correct_count      integer,
  score_percent      numeric(5,2) check (score_percent between 0 and 100),
  duration_seconds   integer,                -- "9 min 42 s"
  started_at         timestamptz not null default now(),
  finished_at        timestamptz,
  unique (id, user_id),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade
);
create index quiz_attempts_set_idx on public.quiz_attempts (study_set_id, started_at desc);
create index quiz_attempts_user_finished_idx on public.quiz_attempts (user_id, finished_at desc);

-- Client inserts one row per answered question; is_correct is computed by a trigger.
create table public.quiz_answers (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  attempt_id     uuid not null,
  question_id    uuid not null,
  selected_index smallint check (selected_index between 0 and 5), -- null = timed out / skipped
  is_correct     boolean not null default false,
  time_ms        integer check (time_ms >= 0),
  answered_at    timestamptz not null default now(),
  unique (attempt_id, question_id),
  foreign key (attempt_id, user_id) references public.quiz_attempts (id, user_id) on delete cascade,
  foreign key (question_id, user_id) references public.quiz_questions (id, user_id) on delete cascade
);
create index quiz_answers_question_idx on public.quiz_answers (question_id, answered_at desc);

-- Server-only (AI-generated).
create table public.test_questions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  study_set_id uuid not null,
  topic_id     uuid,
  position     integer not null,
  prompt       text not null,
  points       smallint not null default 10 check (points > 0),
  hint         text,
  model_answer text not null,
  rubric       jsonb,                 -- grader's key points
  created_at   timestamptz not null default now(),
  unique (id, user_id),
  unique (study_set_id, position),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade,
  foreign key (topic_id, user_id) references public.topics (id, user_id) on delete set null (topic_id)
);

create table public.test_attempts (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  study_set_id       uuid not null,
  time_limit_seconds integer check (time_limit_seconds > 0),   -- the "14:20" timer
  score_points       numeric(6,2),      -- server (trigger when the last answer is graded)
  max_points         integer,
  score_percent      numeric(5,2) check (score_percent between 0 and 100),
  started_at         timestamptz not null default now(),
  finished_at        timestamptz,
  unique (id, user_id),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade
);
create index test_attempts_set_idx on public.test_attempts (study_set_id, started_at desc);
create index test_attempts_user_finished_idx on public.test_attempts (user_id, finished_at desc);

create table public.test_answers (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  attempt_id   uuid not null,
  question_id  uuid not null,
  answer_text  text not null default '' check (char_length(answer_text) <= 10000), -- autosaved while draft
  status       public.test_answer_status not null default 'draft',
  submitted_at timestamptz,
  score        numeric(5,2) check (score >= 0),      -- server: "8/10"
  feedback     jsonb,  -- server: { summary, detail, got_right: string[], missed: string[], model_answer }
  graded_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (attempt_id, question_id),
  foreign key (attempt_id, user_id) references public.test_attempts (id, user_id) on delete cascade,
  foreign key (question_id, user_id) references public.test_questions (id, user_id) on delete cascade
);
create trigger test_answers_updated_at before update on public.test_answers
  for each row execute function private.set_updated_at();

-- Server-generated parts; the client only marks progress.
create table public.lesson_parts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  study_set_id uuid not null,
  position     integer not null,
  title        text not null,                 -- "The multi-store model"
  subtitle     text,                          -- "Atkinson & Shiffrin"
  est_minutes  smallint check (est_minutes > 0),
  content      jsonb not null,  -- { blocks: [...], exam_tip?, quick_check?: { question, options[], answer_index } }
  completed_at timestamptz,                   -- client
  created_at   timestamptz not null default now(),
  unique (study_set_id, position),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade
);

-- 1:1 with a podcast study set. Settings are inserted by request_generation, outputs by the worker,
-- playback position by the client.
create table public.podcasts (
  study_set_id              uuid primary key,
  user_id                   uuid not null references auth.users (id) on delete cascade,
  host1_voice               text not null,
  host2_voice               text not null,
  length_minutes            smallint not null check (length_minutes in (5, 10, 20)),
  style                     public.podcast_style not null default 'casual_chat',
  focus_topics              text[] not null default '{}',
  script                    jsonb,           -- server: [{ speaker: 1|2, text, start_seconds }]
  audio_path                text,            -- server: podcast-audio/{user_id}/{study_set_id}.mp3
  duration_seconds          integer check (duration_seconds >= 0),
  playback_position_seconds numeric(9,2) not null default 0 check (playback_position_seconds >= 0),
  last_played_at            timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade
);
create trigger podcasts_updated_at before update on public.podcasts
  for each row execute function private.set_updated_at();

create table public.tutor_threads (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id       uuid not null,
  title           text not null default 'New chat' check (char_length(title) between 1 and 120),
  last_message_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, user_id),
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade
);
create index tutor_threads_course_idx on public.tutor_threads (user_id, course_id, last_message_at desc);
create trigger tutor_threads_updated_at before update on public.tutor_threads
  for each row execute function private.set_updated_at();

-- User messages: inserted only via send_tutor_message (quota). Assistant messages: server only.
create table public.tutor_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  thread_id  uuid not null,
  role       public.tutor_role not null,
  content    text not null default '' check (char_length(content) <= 20000),
  citations  jsonb not null default '[]', -- [{ chunk_id, material_id, label: "Lecture 7 slides", page?, start_seconds? }]
  status     public.tutor_message_status not null default 'complete',
  error      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (thread_id, user_id) references public.tutor_threads (id, user_id) on delete cascade,
  check (jsonb_typeof(citations) = 'array')
);
create index tutor_messages_thread_idx on public.tutor_messages (thread_id, created_at);
create trigger tutor_messages_updated_at before update on public.tutor_messages
  for each row execute function private.set_updated_at();

create table public.study_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id        uuid not null,
  study_set_id     uuid,
  exam_id          uuid,                     -- set for sessions generated toward an exam
  day              date not null,            -- local calendar day
  start_time       time,                     -- "4:00 PM"; null = any time
  kind             public.study_set_kind not null,
  title            text not null check (char_length(title) between 1 and 120), -- "Quiz · Derivative rules"
  duration_minutes smallint not null check (duration_minutes between 1 and 480),
  done             boolean not null default false,
  done_at          timestamptz,
  is_generated     boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade,
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete set null (study_set_id),
  foreign key (exam_id, user_id) references public.exams (id, user_id) on delete cascade
);
create index study_sessions_user_day_idx on public.study_sessions (user_id, day, start_time);
create index study_sessions_exam_idx on public.study_sessions (exam_id);
create trigger study_sessions_updated_at before update on public.study_sessions
  for each row execute function private.set_updated_at();

-- Server/RPC-only daily roll-up: streaks, "6h 40m studied", "312 cards reviewed".
create table public.study_activity (
  user_id          uuid not null references auth.users (id) on delete cascade,
  day              date not null,
  minutes_studied  integer not null default 0 check (minutes_studied >= 0),
  cards_reviewed   integer not null default 0 check (cards_reviewed >= 0),
  last_activity_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Server/RPC-only. The 14-badge catalogue (names, icons, rules) lives in packages/core.
create table public.user_badges (
  user_id   uuid not null references auth.users (id) on delete cascade,
  badge     text not null check (badge ~ '^[a-z0-9_]{1,40}$'),  -- 'streak_7', 'perfect_quiz', 'cards_1000', 'night_owl', ...
  earned_at timestamptz not null default now(),
  primary key (user_id, badge)
);

-- Server-only. One row per unit of background work. Clients read it (and watch it via Realtime).
create table public.jobs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  kind           public.job_kind not null,
  status         public.job_status not null default 'queued',
  progress       smallint not null default 0 check (progress between 0 and 100),
  stage          text,                    -- "Writing flashcards 19 / 30"
  input          jsonb not null default '{}',
  output         jsonb,
  error          text,
  attempts       smallint not null default 0 check (attempts >= 0),
  batch_id       uuid,                    -- groups the study sets of one "Generate N study sets" request
  course_id      uuid,
  material_id    uuid,
  study_set_id   uuid,
  trigger_run_id text,                    -- Trigger.dev run id
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  finished_at    timestamptz,
  updated_at     timestamptz not null default now(),
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade,
  foreign key (material_id, user_id) references public.materials (id, user_id) on delete cascade,
  foreign key (study_set_id, user_id) references public.study_sets (id, user_id) on delete cascade
);
create index jobs_user_created_idx on public.jobs (user_id, created_at desc);
create index jobs_batch_idx on public.jobs (batch_id) where batch_id is not null;
create index jobs_pending_idx on public.jobs (status, created_at) where status in ('queued', 'running');
create index jobs_material_idx on public.jobs (material_id) where material_id is not null;
create index jobs_study_set_idx on public.jobs (study_set_id) where study_set_id is not null;
create trigger jobs_updated_at before update on public.jobs
  for each row execute function private.set_updated_at();


-- Cascade / set-null lookups and account deletion (auth.users -> user_id FKs) must not scan whole tables.
create index quiz_questions_source_material_idx on public.quiz_questions (source_material_id) where source_material_id is not null;
create index test_questions_topic_idx    on public.test_questions (topic_id) where topic_id is not null;
create index test_answers_question_idx   on public.test_answers (question_id);
create index jobs_course_idx             on public.jobs (course_id) where course_id is not null;
create index study_sessions_set_idx      on public.study_sessions (study_set_id) where study_set_id is not null;
create index card_reviews_set_idx        on public.card_reviews (study_set_id);

create index topics_user_idx               on public.topics (user_id);
create index material_bookmarks_user_idx   on public.material_bookmarks (user_id);
create index material_chunks_user_idx      on public.material_chunks (user_id);
create index study_set_materials_user_idx  on public.study_set_materials (user_id);
create index quiz_questions_user_idx       on public.quiz_questions (user_id);
create index quiz_answers_user_idx         on public.quiz_answers (user_id);
create index test_questions_user_idx       on public.test_questions (user_id);
create index test_answers_user_idx         on public.test_answers (user_id);
create index lesson_parts_user_idx         on public.lesson_parts (user_id);
create index podcasts_user_idx             on public.podcasts (user_id);
create index tutor_messages_user_idx       on public.tutor_messages (user_id);

-- Podcast voices are passed to the TTS provider as ids (same rule as profiles.podcast_host*_voice).
alter table public.podcasts
  add constraint podcasts_host1_voice_check check (host1_voice ~ '^[a-z0-9_]{1,32}$'),
  add constraint podcasts_host2_voice_check check (host2_voice ~ '^[a-z0-9_]{1,32}$'),
  add constraint podcasts_focus_topics_check check (cardinality(focus_topics) <= 10);
