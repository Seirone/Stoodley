# Stoodley database (Phase 1)

> Phase 3 additions (billing subscriptions, usage refunds, planner, FSRS bounds, notifications, badges) are specified
> in `docs/product-logic.md`, which wins where the two differ.
>
> Product gaps (link materials, media list, profile school, notification inbox, library search; migrations
> `20261204000100`..`0500`) are in section 13.

The Supabase schema shared by `apps/mobile`, `apps/web`, the Trigger.dev workers and `packages/core`.
This is a spec, not a migration. The SQL below is meant to be copied into `supabase/migrations/` in the
order of the sections (suggested split at the end). Postgres 15+, Supabase conventions.

Grounded in: `design/Onboarding`, `HomeCreate`, `Courses`, `LibraryNotes`, `QuizTest`, `TutorPodcast`,
`LectureVideo`, `PlannerProfile`, `WebCreate` (`.dc.html`).

---

## 0. Conventions

- **One learner, many rows.** Every user-owned row has
  `user_id uuid not null default auth.uid() references auth.users (id) on delete cascade`, child tables included,
  so every RLS policy is the same one-column check `(select auth.uid()) = user_id` with no joins.
  (`profiles` uses `id` as its key, and that `id` is the user id.)
- **Children can't point at someone else's parent.** Parents declare `unique (id, user_id)` and children use a
  *composite* foreign key `(parent_id, user_id) references parent (id, user_id)`. With RLS forcing
  `user_id = auth.uid()` on insert, that one constraint proves ownership of the parent with no join in the policy.
  Optional links use Postgres 15's `on delete set null (col)` so only the link column is cleared.
- **Who writes what.** Each table has one of three write modes:
  - *client*: the learner writes directly through PostgREST (RLS plus column grants);
  - *rpc*: the learner writes only through a `SECURITY DEFINER` function that checks ownership and quota;
  - *server*: only the service role (the Trigger.dev workers, webhooks and the Next.js server) writes. No client policy exists.
- **Column grants.** Every table starts from `revoke all ... from anon, authenticated`, then grants back exactly
  what the client may touch. Where only some columns are client-editable the grant lists them.
  **Gotcha for `packages/core`:** column-level grants only restrict writes here (select is always table-level), so
  `select('*')` keeps working. `upsert` needs *update* on every column you send.
- `service_role` bypasses RLS and keeps Supabase's default full grants. Workers must always pass `user_id`
  explicitly, because `auth.uid()` is null for them, so the `not null` default fails loudly instead of writing orphan rows.
- Timestamps are `timestamptz not null default now()`. Edited tables get an `updated_at` trigger.
- Statuses and kinds are enums. Free-form-but-bounded values (colour keys, badge keys) are `text` with checks.
- Helpers that must not be callable over the API live in schema `private` (not exposed by PostgREST).
- Every function has `set search_path = ''` and fully-qualified names. `SECURITY DEFINER` only where the
  function writes server-only columns or enforces quota.
- Errors raised by RPCs use stable `message` codes (`quota_exceeded`, `course_not_found`, ...). `packages/core`
  maps them to typed errors. `quota_exceeded` carries JSON in `detail` and `hint = 'upgrade'`.

---

## 1. Extensions, schemas, enums

```sql
create extension if not exists vector with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Supabase grants EXECUTE on new public functions to anon by default; stop that.
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

create type public.study_level        as enum ('high_school', 'college', 'grad_school', 'professional_cert', 'other');
create type public.difficulty         as enum ('easy', 'medium', 'hard');
create type public.theme_preference   as enum ('light', 'dark', 'system');
create type public.plan               as enum ('free', 'pro');
create type public.billing_period     as enum ('monthly', 'yearly');
create type public.usage_metric       as enum ('courses', 'uploads', 'lecture_seconds', 'tutor_messages', 'podcasts', 'written_tests', 'generations');
create type public.material_kind      as enum ('pdf', 'slides', 'doc', 'audio', 'video', 'image', 'text', 'recording');
create type public.material_status    as enum ('uploading', 'uploaded', 'processing', 'ready', 'failed');
create type public.study_set_kind     as enum ('notes', 'flashcards', 'quiz', 'written_test', 'lesson', 'podcast');
create type public.study_set_status   as enum ('queued', 'generating', 'ready', 'failed');
create type public.podcast_style      as enum ('casual_chat', 'deep_dive', 'exam_review');
create type public.test_answer_status as enum ('draft', 'submitted', 'graded', 'failed');
create type public.tutor_role         as enum ('user', 'assistant');
create type public.tutor_message_status as enum ('pending', 'streaming', 'complete', 'failed');
create type public.job_kind           as enum ('process_material', 'generate_study_set', 'grade_test_answer', 'tutor_reply', 'generate_plan');
create type public.job_status         as enum ('queued', 'running', 'succeeded', 'failed', 'canceled');
create type public.push_platform      as enum ('ios', 'android', 'web');

-- Generic updated_at trigger (plpgsql, so it can be created before the tables).
create function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
```

`material_kind` notes: `image` = photo scan (one material can hold several page photos in its storage folder),
`text` = typed/pasted notes (no file), `recording` = live lecture recorded in-app. Links (YouTube, direct audio/video files) are `audio` / `video`
materials with `source_url` set (section 13.1); meeting links are still not supported.

---

## 2. Tables

### 2.1 Account: profiles, entitlements, plan limits, usage, push tokens

```sql
create table public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  full_name              text check (char_length(full_name) <= 120),
  avatar_url             text,                       -- from the OAuth provider (Google picture)
  avatar_path            text,                       -- uploaded avatar: avatars/{user_id}/...
  -- onboarding
  study_level            public.study_level,
  subjects               text[] not null default '{}' check (cardinality(subjects) <= 30),
  goals                  text[] not null default '{}'
                           check (goals <@ array['ace_exams', 'keep_up_with_lectures', 'understand_tough_topics', 'daily_habit']::text[]),
  daily_goal_minutes     smallint not null default 30 check (daily_goal_minutes between 5 and 240),
  onboarded_at           timestamptz,
  timezone               text not null default 'UTC', -- IANA name; "today", streaks and usage periods use it
  -- settings: notifications
  notify_daily_reminder  boolean not null default true,
  daily_reminder_time    time not null default '18:00',
  notify_exam_countdown  boolean not null default true,
  notify_streak_at_risk  boolean not null default true,
  notify_study_set_ready boolean not null default true,
  -- settings: appearance, podcast, study
  theme                  public.theme_preference not null default 'system',
  podcast_host1_voice    text not null default 'sam' check (podcast_host1_voice ~ '^[a-z0-9_]{1,32}$'),
  podcast_host2_voice    text not null default 'jo'  check (podcast_host2_voice ~ '^[a-z0-9_]{1,32}$'),
  podcast_default_speed  numeric(3,2) not null default 1.00 check (podcast_default_speed between 0.50 and 2.50),
  default_difficulty     public.difficulty not null default 'medium',
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

create function private.validate_timezone()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform now() at time zone new.timezone;
  return new;
exception when others then
  raise exception 'invalid_timezone' using errcode = '22023';
end $$;
create trigger profiles_timezone before insert or update of timezone on public.profiles
  for each row execute function private.validate_timezone();

-- Server-only. Written by the RevenueCat and Stripe webhooks.
create table public.entitlements (
  user_id                uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  plan                   public.plan not null default 'free',
  billing_period         public.billing_period,
  store                  text check (store in ('app_store', 'play_store', 'stripe', 'promotional')),
  product_id             text,
  status                 text not null default 'active'
                           check (status in ('active', 'grace_period', 'billing_issue', 'canceled', 'expired')),
  current_period_end     timestamptz,              -- "Renews Jan 12, 2027" / "You'll keep Pro until ..."
  will_renew             boolean not null default false,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  updated_at             timestamptz not null default now(),
  check (plan = 'free' or store is not null)
);
create trigger entitlements_updated_at before update on public.entitlements
  for each row execute function private.set_updated_at();

-- Server-only webhook idempotency log. Not user-owned (user_id may be unknown on arrival); no client access at all.
create table public.billing_events (
  id           text primary key,                   -- provider event id
  provider     text not null check (provider in ('revenuecat', 'stripe')),
  user_id      uuid references auth.users (id) on delete set null,
  type         text not null,
  payload      jsonb not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz
);

-- Reference data. limit_value null = unlimited; 0 = not included in the plan.
create table public.plan_limits (
  plan        public.plan not null,
  metric      public.usage_metric not null,
  limit_value bigint check (limit_value >= 0),
  primary key (plan, metric)
);
insert into public.plan_limits (plan, metric, limit_value) values
  ('free', 'courses',          2),     -- active (non-archived) courses
  ('free', 'uploads',          5),     -- per calendar month
  ('free', 'lecture_seconds',  1800),  -- 30 min per calendar month
  ('free', 'tutor_messages',   10),    -- per day
  ('free', 'podcasts',         0),
  ('free', 'written_tests',    0),
  ('free', 'generations',      10),    -- study sets requested per day (every kind)
  ('pro',  'courses',          null),
  ('pro',  'uploads',          null),
  ('pro',  'lecture_seconds',  null),
  ('pro',  'tutor_messages',   null),
  ('pro',  'podcasts',         null),
  ('pro',  'written_tests',    null),
  ('pro',  'generations',      null);

-- Server-only counters (bumped inside RPCs). "Usage this month" on the subscription screen.
create table public.usage_counters (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  metric       public.usage_metric not null,
  period_start date not null,                     -- day or month start in UTC (never the profile timezone)
  used         bigint not null default 0 check (used >= 0),
  updated_at   timestamptz not null default now(),
  primary key (user_id, metric, period_start)
);

create table public.push_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token        text not null unique,              -- Expo push token or web push endpoint
  platform     public.push_platform not null,
  device_name  text check (char_length(device_name) <= 100),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
```

### 2.2 Courses, exams, topics

```sql
create table public.courses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  code        text check (char_length(code) <= 20),          -- "BIO 101"
  instructor  text check (char_length(instructor) <= 80),    -- "Dr. Alvarez"
  color       text not null default 'violet' check (color ~ '^[a-z][a-z0-9_]{0,23}$'), -- key into packages/tokens
  term        text check (char_length(term) <= 40),          -- "Fall 2026"
  is_archived boolean not null default false,
  mastery     numeric(5,2) not null default 0 check (mastery between 0 and 100), -- server-computed; "% ready"
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id)
);
create index courses_user_idx on public.courses (user_id, is_archived, created_at desc);
create trigger courses_updated_at before update on public.courses
  for each row execute function private.set_updated_at();

create table public.exams (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id           uuid not null,
  name                text not null default 'Final exam' check (char_length(name) between 1 and 80),
  starts_at           timestamptz not null,
  has_time            boolean not null default true,     -- false = date only ("Thu, Dec 17")
  score_percent       numeric(5,2) check (score_percent between 0 and 100), -- "Scored 84%" after the fact
  add_to_planner      boolean not null default true,
  countdown_reminders boolean not null default true,     -- 7, 3 and 1 day before
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (id, user_id),
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade
);
create index exams_user_starts_idx on public.exams (user_id, starts_at);
create index exams_course_idx on public.exams (course_id, starts_at);
create trigger exams_updated_at before update on public.exams
  for each row execute function private.set_updated_at();

-- Server-only. Topics are extracted from materials by the workers. They are the quiz-setup chips,
-- the "Focus" chips, "Mastery by topic" and the per-topic quiz results.
create table public.topics (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id  uuid not null,
  name       text not null check (char_length(name) between 1 and 80),
  mastery    numeric(5,2) not null default 0 check (mastery between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade
);
create unique index topics_course_name_key on public.topics (course_id, lower(name));
create trigger topics_updated_at before update on public.topics
  for each row execute function private.set_updated_at();
```

### 2.3 Materials, bookmarks, chunks

```sql
create table public.materials (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id        uuid not null,
  kind             public.material_kind not null,
  status           public.material_status not null default 'uploading',
  title            text not null check (char_length(title) between 1 and 200),
  storage_path     text unique,      -- bucket "materials": {user_id}/{material_id}/original, assigned by create_material
  mime_type        text,
  size_bytes       bigint check (size_bytes between 0 and 524288000),   -- 500 MB
  page_count       integer check (page_count >= 0),                     -- pages / slides
  duration_seconds integer check (duration_seconds >= 0),               -- audio / video / recording
  recorded_at      timestamptz,                                         -- live recordings
  text_content     text check (char_length(text_content) <= 200000),   -- typed notes only
  transcript       jsonb,            -- server: [{ "start": 31.0, "end": 44.2, "text": "..." }]
  progress         smallint not null default 0 check (progress between 0 and 100), -- server
  error            text,                                                -- server
  processed_at     timestamptz,                                         -- server
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id),
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade,
  check ((kind = 'text') = (text_content is not null))
);
create index materials_user_course_idx on public.materials (user_id, course_id, created_at desc);
create index materials_course_idx on public.materials (course_id, kind);
create trigger materials_updated_at before update on public.materials
  for each row execute function private.set_updated_at();

-- "This will be on the exam" bookmarks during/after a live recording.
create table public.material_bookmarks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  material_id uuid not null,
  at_seconds  numeric(9,2) not null check (at_seconds >= 0),
  label       text not null default 'This will be on the exam' check (char_length(label) between 1 and 200),
  created_at  timestamptz not null default now(),
  foreign key (material_id, user_id) references public.materials (id, user_id) on delete cascade
);
create index material_bookmarks_material_idx on public.material_bookmarks (material_id, at_seconds);

-- Server-only. Chunked text with Voyage embeddings; keeps page / timestamp for citations.
create table public.material_chunks (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  course_id     uuid not null,
  material_id   uuid not null,
  chunk_index   integer not null check (chunk_index >= 0),
  content       text not null,
  page          integer check (page >= 1),                 -- PDF page / slide number
  start_seconds numeric(9,2) check (start_seconds >= 0),   -- audio / video / recording
  end_seconds   numeric(9,2) check (end_seconds >= 0),
  token_count   integer check (token_count >= 0),
  embedding     extensions.vector(1024) not null,          -- voyage, normalised; cosine
  created_at    timestamptz not null default now(),
  unique (material_id, chunk_index),
  foreign key (material_id, user_id) references public.materials (id, user_id) on delete cascade,
  foreign key (course_id, user_id) references public.courses (id, user_id) on delete cascade
);
create index material_chunks_course_idx on public.material_chunks (course_id);
-- No HNSW index: match_chunks searches one course exactly (see section 6.5). A single HNSW index over every
-- learner's chunks post-filters by course/RLS and returns too few rows.
```

`materials.course_id` is not client-editable (moving a material would orphan its chunks' `course_id`).

### 2.4 Study sets (shared header) and their sources

```sql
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
```

**`settings` shapes** (validated in `packages/core` with zod, written only through `request_generation`):

| kind | settings |
|---|---|
| notes | `{ focus_topics?: string[] }` |
| flashcards | `{ count: number, focus_topics?: string[] }` |
| quiz | `{ question_count: 10\|15\|20\|30, topics?: string[], timed: boolean, seconds_per_question?: 60 }` |
| written_test | `{ question_count: number, topics?: string[], time_limit_minutes?: number }` |
| lesson | `{ focus_topics?: string[] }` |
| podcast | `{ length_minutes: 5\|10\|20, style, focus_topics?: string[], host1_voice?, host2_voice? }` |

**`content` for notes** (PDF summary, lecture notes and video summary all use it):
`{ summary: string, key_points: string[], sections: [{ title, body, page?: number, start_seconds?: number, exam_hint?: string }], key_terms: [{ term, definition }] }`.

### 2.5 Flashcards and the FSRS review log

```sql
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
```

Deck overview buckets: **new** = `state = 0`, **learning** = `state in (1, 3)`, **known** = `state = 2`.

```sql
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
```

### 2.6 Practice quizzes

```sql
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
```

Per-topic results ("Limits 100%, Chain rule 60%") and "Review wrong answers" are a join of `quiz_answers`
to `quiz_questions` for one attempt. Nothing extra is stored.

### 2.7 Written tests

```sql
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
```

### 2.8 Lessons and podcasts

```sql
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
  host1_voice               text not null check (host1_voice ~ '^[a-z0-9_]{1,32}$'),
  host2_voice               text not null check (host2_voice ~ '^[a-z0-9_]{1,32}$'),
  length_minutes            smallint not null check (length_minutes in (5, 10, 20)),
  style                     public.podcast_style not null default 'casual_chat',
  focus_topics              text[] not null default '{}' check (cardinality(focus_topics) <= 10),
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
```

### 2.9 AI tutor

```sql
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
```

### 2.10 Planner, progress, badges

```sql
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
```

### 2.11 Jobs

```sql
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
create trigger jobs_updated_at before update on public.jobs
  for each row execute function private.set_updated_at();
```

**Worker contract.** Only rows in `jobs` start work. The worker:

1. sets `status = 'running'`, `started_at`, `attempts = attempts + 1`;
2. updates `progress` and `stage` as it goes, and mirrors status onto the target row
   (`materials.status/progress`, `study_sets.status`, `tutor_messages.status/content`, `test_answers.status`);
3. ends with `succeeded` + `output` or `failed` + `error`, plus `finished_at`. On failure it also sets the target
   row's status to `failed`.

`input` per kind: `process_material {material_id}` · `generate_study_set {study_set_id, kind, material_ids, settings}` ·
`grade_test_answer {test_answer_id}` · `tutor_reply {thread_id, user_message_id, assistant_message_id}` ·
`generate_plan {exam_id}` (regenerate future, not-done, `is_generated` sessions for that exam; delete them if
`add_to_planner` is now false).

**Dispatch.** A Supabase Database Webhook on `INSERT` into `public.jobs` POSTs to a signed Next.js route
(`/api/jobs/dispatch`) that calls `tasks.trigger(kind, { jobId })` and stores `trigger_run_id`. A Trigger.dev
cron re-dispatches `queued` jobs older than 2 minutes (a webhook that never arrived). See Open questions.

---

## 3. Trigger functions and private helpers

```sql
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
```

Request validation and cron cleanup (service role only):

```sql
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
```

---

## 4. Grants and Row Level Security

Summary of who may write what:

| Table | Client select | Client insert | Client update | Client delete | Otherwise written by |
|---|---|---|---|---|---|
| profiles | own | – (trigger) | settings and onboarding columns | – (account deletion) | trigger |
| entitlements | own | – | – | – | billing webhooks |
| billing_events | – | – | – | – | billing webhooks |
| plan_limits | all | – | – | – | migrations |
| usage_counters | own | – | – | – | RPCs |
| push_tokens | own | via `register_push_token` | – | own | |
| courses | own | yes (limit trigger) | name, code, instructor, color, term, is_archived | own | `mastery` by RPCs |
| exams | own | yes | yes | own | |
| topics | own | – | – | – | workers, RPCs |
| materials | own | via `create_material` | title | own | workers, RPCs |
| material_bookmarks | own | yes | at_seconds, label | own | |
| material_chunks | own | – | – | – | workers |
| study_sets | own | via `request_generation` | title, last_studied_at | own | workers |
| study_set_materials | own | – | – | – | RPC |
| flashcards | own | yes (content columns) | content columns | own | FSRS columns via `record_card_review` |
| card_reviews | own | – | – | – | `record_card_review` |
| quiz_questions | own | – | – | – | workers |
| quiz_attempts | own | yes (start) | – | – | `finish_quiz_attempt` |
| quiz_answers | own | yes | – | – | trigger computes is_correct |
| test_questions | own | – | – | – | workers |
| test_attempts | own | yes (start) | – | – | trigger totals |
| test_answers | own | yes | answer_text (draft only) | – | `submit_test_answer`, grader |
| lesson_parts | own | – | completed_at | – | workers |
| podcasts | own | – | playback_position_seconds, last_played_at | – | RPC, workers |
| tutor_threads | own | yes | title | own | |
| tutor_messages | own | via `send_tutor_message` | – | – (thread delete cascades) | workers (assistant) |
| study_sessions | own | yes | yes | own | planner worker |
| study_activity | own | – | – | – | RPCs |
| user_badges | own | – | – | – | RPCs, workers |
| jobs | own | – | – | – | RPCs, workers |

```sql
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
```

`anon` gets nothing anywhere: every screen with data sits behind sign-in.

---

## 5. Views (read models, RLS-respecting)

```sql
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
```

`item_count` means: flashcards = cards, quiz / written_test = questions, notes = sections, lesson = parts.

---

## 6. RPCs

All take the caller from `auth.uid()`. Writers are `SECURITY DEFINER` because they write server-only
columns or enforce quota. Readers are `SECURITY INVOKER` and rely on RLS.

### 6.1 Materials

```sql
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
```

### 6.2 Generation

```sql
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
```

### 6.3 Flashcards: review

```sql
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
```

### 6.4 Quizzes and written tests

```sql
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
```

### 6.5 Tutor

```sql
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
```

`match_chunks` is an exact search inside one course: a materialized CTE reads the course's chunks through
`material_chunks_course_idx` and sorts by distance. A single HNSW index over every learner's chunks post-filters its
candidates (ef_search 40) by course and RLS, so at production size a small course came back with no rows at all.
A course holds only thousands of chunks, so the exact search is fast. If one course ever grows far beyond that,
add a per-course partial HNSW index or use `hnsw.iterative_scan = relaxed_order` (pgvector 0.8+).

### 6.6 Progress, dashboard, usage, push

```sql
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
```

### 6.7 Function privileges

```sql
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
```

Triggers fire whether or not the role has `EXECUTE` on the trigger function (the privilege is only checked
when the trigger is created).

---

## 7. Storage

Three private buckets. Path convention: the first folder is always `{user_id}`.

| Bucket | Path | Limit | Client | Server |
|---|---|---|---|---|
| `materials` | `{user_id}/{material_id}/original` (photo scans may add `page-2` .. `page-30`) | 500 MB | read, upload (only into an `uploading` material), delete | read (workers) |
| `podcast-audio` | `{user_id}/{study_set_id}.mp3` | 100 MB | read | write |
| `avatars` | `{user_id}/avatar.{ext}` | 5 MB | read, upload, replace, delete | – |

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('materials', 'materials', false, 524288000, array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg', 'image/png', 'image/heic', 'image/webp',
    'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/webm',
    'video/mp4', 'video/quicktime']),
  ('podcast-audio', 'podcast-audio', false, 104857600, array['audio/mpeg', 'audio/mp4', 'audio/aac']),
  ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- materials
create policy "materials: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "materials: owner upload into pending material" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'materials'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and exists (
      select 1 from public.materials m
      where m.id::text = (storage.foldername(name))[2]
        and m.user_id = (select auth.uid())
        and m.status = 'uploading'
        and (m.storage_path = name                         -- the path assigned by create_material
             or (m.kind = 'image'                          -- photo scan: extra pages page-2 .. page-30
                 and name ~ ('^' || m.user_id::text || '/' || m.id::text || '/page-([2-9]|[12][0-9]|30)$')))
        and m.created_at > now() - interval '1 day'));     -- unfinished uploads expire (private.expire_pending_materials)
create policy "materials: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid()::text));
-- no update policy: files are immutable (no upsert)

-- podcast-audio: written by workers with the secret key; owner may only read
create policy "podcast-audio: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'podcast-audio' and (storage.foldername(name))[1] = (select auth.uid()::text));

-- avatars
create policy "avatars: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "avatars: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "avatars: owner replace" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text))
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "avatars: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
```

Notes:
- **500 MB needs the Supabase Pro plan.** On the Free plan the project-wide upload limit is 50 MB, whatever
  the bucket says. Raise the global limit in Dashboard → Storage → Settings as well as the bucket limit.
- Files over ~6 MB should use resumable (TUS) uploads (`tus-js-client` on web; the Expo app uploads with the
  `x-upsert: false` TUS endpoint too). The insert policy above is all TUS needs without upsert.
- The apps read files through short-lived signed URLs (`createSignedUrl`, ~1 h for audio playback).
- Deleting a `materials` row does not delete its files. Postgres can't remove Storage objects (Supabase blocks direct
  deletes on `storage.objects`). `packages/core.materials.remove` deletes the folder through the Storage API first,
  and a nightly worker sweeps orphan folders and `uploading` materials older than 24 h.

---

## 8. Realtime

```sql
alter publication supabase_realtime add table
  public.jobs,            -- progress bars, "Building your study kit... 64%"
  public.materials,       -- uploaded -> processing (progress) -> ready / failed
  public.study_sets,      -- queued -> generating -> ready / failed
  public.tutor_messages,  -- assistant reply pending -> streaming -> complete
  public.test_answers;    -- submitted -> graded (feedback appears)
```

Postgres-changes respects RLS for these tables (the subscriber needs `select`, which they have on their own rows).
Clients should subscribe with a filter (`user_id=eq.{uid}`, or `batch_id=eq.{id}` / `thread_id=eq.{id}`) to keep
fan-out small. DELETE events are not RLS-filtered (they carry only the primary key), which is acceptable here.
Streaming tutor tokens by updating a row is chatty: the worker should flush `content` at most every ~300 ms.

---

## 9. API surface for `packages/core`

All functions take a typed `SupabaseClient<Database>` (generated with `supabase gen types typescript`) and
return typed rows or throw a `StoodleyError` (`code` = the RPC message: `quota_exceeded`, `not_found`, ...).
`Row<'x'>` = generated row type. Zod schemas for every input live next to the functions.

| Domain | Function | Input | Output |
|---|---|---|---|
| auth/profile | `profile.get()` | – | `Row<'profiles'>` |
| | `profile.completeOnboarding(i)` | `{ study_level, subjects, goals, daily_goal_minutes, timezone }` | `Row<'profiles'>` (sets `onboarded_at`) |
| | `profile.uploadAvatar(file)` | `Blob \| { uri }` | `{ avatar_path }` |
| | `account.delete()` | – | calls the server route (see Open questions) |
| settings | `settings.update(patch)` | `Partial<Pick<Profile, notification, theme, podcast, study columns>>` | `Row<'profiles'>` |
| | `push.register(i)` / `push.unregister(token)` | `{ token, platform, device_name? }` | `void` |
| courses | `courses.list({ archived? })` | – | `CourseOverview[]` (view) |
| | `courses.get(id)` | | `CourseOverview & { exams: Exam[] }` |
| | `courses.create(i)` / `courses.update(id, patch)` / `courses.archive(id, bool)` / `courses.remove(id)` | `{ name, code?, instructor?, color, term? }` | `Row<'courses'>` |
| | `exams.upsert(i)` / `exams.remove(id)` | `{ id?, course_id, name, starts_at, has_time, score_percent?, add_to_planner, countdown_reminders }` | `Row<'exams'>` |
| | `topics.list(courseId)` | | `Row<'topics'>[]` |
| materials | `materials.list(courseId, { kind? })` | | `Row<'materials'>[]` |
| | `materials.upload(i, onProgress)` | `{ course_id, kind, title, file }` | `{ material, job_id }` (create_material → TUS upload → finish_material_upload) |
| | `materials.addText(i)` | `{ course_id, title, text }` | `Row<'materials'>` |
| | `materials.startRecording(courseId, title)` / `materials.finishRecording(id, file, durationSec)` | | `Row<'materials'>` / `{ job_id }` |
| | `materials.rename(id, title)` / `materials.remove(id)` | | – (remove also deletes Storage folder) |
| | `materials.signedUrl(id)` | | `string` |
| | `bookmarks.list(materialId)` / `bookmarks.add(i)` / `bookmarks.update` / `bookmarks.remove` | `{ material_id, at_seconds, label? }` | `Row<'material_bookmarks'>` |
| study sets | `studySets.list({ course_id?, kind?, search? })` | | `StudySetOverview[]` (view; `search` = `ilike` on title) |
| | `studySets.get(id)` | | `Row<'study_sets'> & { materials: Material[] }` |
| | `studySets.generate(i)` | `{ course_id, material_ids, outputs: GenerationOutput[] }` | `{ batch_id, items }` |
| | `studySets.rename(id, title)` / `studySets.remove(id)` | | – |
| | `studySets.notes(id)` | | `NotesContent` (typed `content`) |
| flashcards | `flashcards.deck(setId)` | | `{ set, cards: Flashcard[], counts: { new, learning, known, due } }` |
| | `flashcards.add/update/remove/reorder` | `{ front, back, explanation?, memory_tip?, position }` | `Flashcard` |
| | `flashcards.queue(setId, { mode: 'all' \| 'unknown', shuffle })` | | `Flashcard[]` |
| | `flashcards.review(card, rating, durationMs)` | ts-fsrs `Grade` | `Flashcard` (computes with ts-fsrs, calls `record_card_review`) |
| quizzes | `quizzes.get(setId)` | | `{ set, questions: QuizQuestion[] }` |
| | `quizzes.start(setId, { timed })` | | `Row<'quiz_attempts'>` |
| | `quizzes.answer(attemptId, questionId, selectedIndex, timeMs)` | | `{ is_correct }` (returning row) |
| | `quizzes.finish(attemptId)` | | `QuizResult` (attempt + per-topic breakdown + wrong answers) |
| | `quizzes.history(setId)` | | `Row<'quiz_attempts'>[]` |
| tests | `tests.get(setId)` / `tests.start(setId)` | | `{ questions }` / `Row<'test_attempts'>` |
| | `tests.saveDraft(attemptId, questionId, text)` | | `Row<'test_answers'>` (upsert, autosave) |
| | `tests.submit(answerId)` | | `{ job_id }` |
| | `tests.result(attemptId)` | | `{ attempt, answers: TestAnswer[] }` (with feedback) |
| lessons | `lessons.get(setId)` / `lessons.completePart(partId)` | | `{ set, parts: LessonPart[], percent }` |
| podcasts | `podcasts.get(setId)` | | `Podcast & { audioUrl }` |
| | `podcasts.savePosition(setId, seconds)` | | – (throttled) |
| tutor | `tutor.threads(courseId)` / `tutor.messages(threadId)` | | `TutorThread[]` / `TutorMessage[]` |
| | `tutor.send(i)` | `{ course_id, content, thread_id? }` | `{ thread_id, user_message_id, assistant_message_id, job_id }` |
| | `tutor.renameThread` / `tutor.deleteThread` | | – |
| planner | `planner.month(year, month)` / `planner.day(date)` | | `StudySession[]` (+ exam days) |
| | `planner.add/update/remove(i)` / `planner.toggleDone(id, done)` | `{ course_id, day, kind, title, duration_minutes, start_time?, study_set_id? }` | `StudySession` |
| progress | `dashboard.get()` | | `Dashboard` (get_dashboard) |
| | `progress.get({ days, course_id? })` | | `Progress` (get_progress) |
| | `progress.logStudyTime(minutes)` | | `StudyActivity` |
| | `badges.catalogue` (const) | | 14 `{ key, name, icon, description }` |
| subscription | `subscription.usage()` | | `Usage` (get_usage) |
| | `subscription.limits()` | | `Row<'plan_limits'>[]` |
| jobs/realtime | `jobs.watch(filter, cb)` / `materials.watch` / `studySets.watch` / `tutor.watchThread` / `tests.watchAttempt` | | unsubscribe fn |

Server-side only (Next.js route handlers or workers, secret key, not in the client bundle): `billing.handleRevenueCatWebhook`,
`billing.handleStripeWebhook`, `billing.createCheckoutSession` / `createPortalSession`, `jobs.dispatch`,
`account.delete`.

---

## 10. Seed data (demo learner Maya Reyes)

Docker isn't installed, so there is no local Supabase stack. Seed a **separate dev project** (never prod) with a
Node script `supabase/seed/seed.ts` that uses the secret key:

1. `auth.admin.createUser({ email: 'maya@example.com', password: <from env>, email_confirm: true, user_metadata: { full_name: 'Maya Reyes' } })`.
   The trigger creates her profile and a free entitlement.
2. Run the SQL below (via `postgres` connection string or an `rpc` to a seed-only function) with her id.
   Make her **Pro first**, otherwise the 2-course limit blocks the 4 courses.
3. Upload a few small placeholder PDFs to `materials/{uid}/{material_id}/...` if file viewing is to be tested.
   Embeddings can be zero vectors or skipped; tutor search then returns nothing useful.

Dates match the designs (today = Tue, Dec 1 2026).

```sql
do $$
declare
  v_uid  uuid := (select id from auth.users where email = 'maya@example.com');
  v_calc uuid; v_bio uuid; v_psy uuid; v_his uuid;
  v_pdf  uuid; v_set uuid;
begin
  update public.profiles set
    study_level = 'college', subjects = array['Biology', 'Calculus', 'Psychology', 'World History'],
    goals = array['ace_exams', 'daily_habit'], daily_goal_minutes = 30, timezone = 'America/Los_Angeles',
    onboarded_at = now(), podcast_default_speed = 1.25
  where id = v_uid;

  update public.entitlements set plan = 'pro', billing_period = 'yearly', store = 'app_store',
    status = 'active', current_period_end = '2027-01-12', will_renew = true
  where user_id = v_uid;

  insert into public.courses (user_id, name, code, instructor, color, term, mastery) values
    (v_uid, 'Calculus I',          'MATH 151', 'Prof. Okafor', 'violet', 'Fall 2026', 72) returning id into v_calc;
  insert into public.courses (user_id, name, code, instructor, color, term, mastery) values
    (v_uid, 'Biology 101',         'BIO 101',  'Dr. Alvarez',  'green',  'Fall 2026', 64) returning id into v_bio;
  insert into public.courses (user_id, name, code, instructor, color, term, mastery) values
    (v_uid, 'Intro to Psychology', 'PSYC 110', 'Dr. Chen',     'pink',   'Fall 2026', 48) returning id into v_psy;
  insert into public.courses (user_id, name, code, instructor, color, term, mastery) values
    (v_uid, 'World History',       'HIST 120', 'Prof. Martin', 'orange', 'Fall 2026', 30) returning id into v_his;

  insert into public.exams (user_id, course_id, name, starts_at, has_time, score_percent, add_to_planner) values
    (v_uid, v_calc, 'Final exam', '2026-12-10 14:00 America/Los_Angeles', true,  null, false),
    (v_uid, v_bio,  'Final exam', '2026-12-14 09:00 America/Los_Angeles', true,  null, false),
    (v_uid, v_bio,  'Midterm',    '2026-10-22 09:00 America/Los_Angeles', true,  84,   false),
    (v_uid, v_psy,  'Final exam', '2026-12-17 00:00 America/Los_Angeles', false, null, false),
    (v_uid, v_his,  'Final exam', '2026-12-19 00:00 America/Los_Angeles', false, null, false);
  -- add_to_planner = false so the seed does not queue generate_plan jobs; sessions are seeded below.

  insert into public.topics (user_id, course_id, name, mastery) values
    (v_uid, v_bio, 'Glycolysis', 92), (v_uid, v_bio, 'Krebs cycle', 64), (v_uid, v_bio, 'Electron transport chain', 41),
    (v_uid, v_calc, 'Limits & continuity', 100), (v_uid, v_calc, 'Derivative rules', 83),
    (v_uid, v_calc, 'Chain rule', 60), (v_uid, v_calc, 'Related rates', 50),
    (v_uid, v_psy, 'Memory models', 48);

  insert into public.materials (user_id, course_id, kind, status, title, page_count, size_bytes, progress, processed_at)
  values (v_uid, v_bio, 'pdf', 'ready', 'Lecture 12 – Cellular Respiration', 46, 4404019, 100, now())
  returning id into v_pdf;
  insert into public.materials (user_id, course_id, kind, status, title, page_count, size_bytes, progress, processed_at) values
    (v_uid, v_bio, 'slides', 'processing', 'Week 6 Slides – Krebs Cycle', 32, 9332326, 64, null),
    (v_uid, v_bio, 'pdf',    'ready', 'Ch. 9 – Photosynthesis (textbook)', 28, 3100000, 100, now()),
    (v_uid, v_bio, 'doc',    'ready', 'Lab notes – Enzymes', 4, 319488, 100, now()),
    (v_uid, v_bio, 'image',  'ready', 'Whiteboard – ATP synthase', null, 2100000, 100, now());
  insert into public.materials (user_id, course_id, kind, status, title, duration_seconds, recorded_at, progress, processed_at)
  values (v_uid, v_bio, 'recording', 'ready', 'Lecture recording · Nov 30', 3060, '2026-11-30 10:00 America/Los_Angeles', 100, now());

  -- One deck (40 cards: 18 known / 12 learning / 10 new) built the same way for the other kinds:
  insert into public.study_sets (user_id, course_id, kind, status, title, difficulty, last_studied_at)
  values (v_uid, v_bio, 'flashcards', 'ready', 'Krebs Cycle', 'medium', now() - interval '2 hours')
  returning id into v_set;
  insert into public.study_set_materials (study_set_id, material_id, user_id) values (v_set, v_pdf, v_uid);
  insert into public.flashcards (user_id, study_set_id, position, front, back, state, reps, due)
  select v_uid, v_set, g,
         'Card ' || g, 'Answer ' || g,
         case when g <= 18 then 2 when g <= 30 then 1 else 0 end,
         case when g <= 30 then 3 else 0 end,
         now() + case when g <= 18 then interval '3 days' else interval '0' end
  from generate_series(1, 40) g;
  -- replace the first three with the real cards from the design:
  update public.flashcards set front = 'Where does the Krebs cycle take place?', back = 'In the mitochondrial matrix.'
  where study_set_id = v_set and position = 1;
  -- ... and similarly:
  --   notes    'Cellular Respiration' (4 sections, 12 key terms) from v_pdf
  --   quiz     'Derivative Rules' (Calculus I, 15 questions, best attempt 80%: 12/15)
  --   podcast  'Cellular Respiration, Explained' (10 min, exam_review, hosts sam & jo)
  --   written_test 'Electron Transport Chain' (5 questions, attempt 74%)
  --   lesson   'How Memory Works' (Intro to Psychology, 5 parts, 2 completed)

  -- Today's plan (Dec 1): 2 of 4 done
  insert into public.study_sessions (user_id, course_id, day, start_time, kind, title, duration_minutes, done) values
    (v_uid, v_bio,  '2026-12-01', null,    'flashcards',   'Flashcards · Cellular Respiration', 15, true),
    (v_uid, v_calc, '2026-12-01', '16:00', 'quiz',         'Quiz · Derivative rules',           10, true),
    (v_uid, v_calc, '2026-12-01', null,    'written_test', 'Written test · Limits & continuity', 20, false),
    (v_uid, v_psy,  '2026-12-01', '19:30', 'lesson',       'Lesson · Memory models',            20, false);

  -- 12-day current streak (Nov 20 – Dec 1) and a 19-day best (Oct 1 – Oct 19)
  insert into public.study_activity (user_id, day, minutes_studied, cards_reviewed)
  select v_uid, d::date, 30 + (random() * 40)::int, (random() * 40)::int
  from generate_series(date '2026-11-20', date '2026-12-01', interval '1 day') d
  union all
  select v_uid, d::date, 25, 20
  from generate_series(date '2026-10-01', date '2026-10-19', interval '1 day') d;

  insert into public.user_badges (user_id, badge) values
    (v_uid, 'streak_7'), (v_uid, 'perfect_quiz'), (v_uid, 'cards_1000'), (v_uid, 'night_owl');
end $$;
```

Run as `postgres` (the SQL editor or a direct connection), which bypasses RLS and column grants.

---

## 11. Suggested migration split

1. `0001_extensions_enums.sql` (§1)
2. `0002_tables.sql` (§2)
3. `0003_functions_triggers.sql` (§3)
4. `0004_rls.sql` (§4)
5. `0005_views_rpcs.sql` (§5, §6)
6. `0006_storage.sql` (§7)
7. `0007_realtime.sql` (§8)

`supabase db lint` (plpgsql_check) and the Supabase Security/Performance Advisors should both come back clean.
Add pgTAP tests for: another user's rows are invisible; client can't write server-only columns; quota raises at
limit; `record_card_review` rejects stale `reps`; storage upload is refused without an `uploading` material.

---


### Review fixes (security and efficiency)

Behaviour introduced by the hardening pass; the SQL above is authoritative.

- **Upload quota is enforced at `finish_material_upload`** (after the object exists), not only pre-checked in
  `create_material`. A learner can hold at most 10 `uploading` materials created in the last 24 h.
- **Recording time** is charged from `p_duration_seconds`, which must be positive, at most 24 h, and plausible for the
  file size (at most 1 MB per second). The `process_material` worker must re-measure the real duration with ffprobe and
  fail the material (`error = 'quota_exceeded'`) if it disagrees materially.
- **One object per material.** `create_material` assigns `storage_path = {user_id}/{id}/original`; Storage accepts only
  that name (photo scans may also add `page-2` .. `page-30`) while the material is `uploading` and under 24 h old.
  `finish_material_upload` accepts only that path. A worker cron calls `private.expire_pending_materials()` daily and
  removes the returned Storage folders through the Storage API.
- **Archived courses are read-only**: no uploads, tutor chat or new threads. Inserting an archived course is still
  allowed; un-archiving counts against the Free limit.
- **Job queue limits**: `private.enqueue_job` raises `too_many_jobs` above 20 queued or running jobs per learner;
  `generate_plan` is not queued twice for an exam while one is queued; `request_generation` needs materials in
  `uploaded`, `processing` or `ready` and charges the daily `generations` metric (Free: 10 per day). Workers must time
  out when waiting for materials.
- **Quota periods are UTC.** `period_start` ignores the profile timezone (which clients can edit); `user_today` is only
  for display, streaks and badges.
- **Push tokens are never moved between accounts**: `register_push_token` raises `token_in_use`. The app deletes its
  own token on sign-out (`unregisterPushToken`).
- **Generation settings are validated** (`private.validate_generation_output`): request under 4 KB, known keys per kind,
  at most 10 topics of 80 characters, voices match `^[a-z0-9_]{1,32}$`. Workers take `user_id` and material ids from the
  job row, never from `settings`.
- **Entitlements**: `effective_plan` needs `status in ('active', 'grace_period', 'canceled')` and a future
  `current_period_end`; only `store = 'promotional'` may have no end date. Webhooks must record refunds and chargebacks
  as `status = 'expired'`.
- **Indexes**: leading indexes on the foreign keys used by cascades and `set null` lookups, and `(user_id)` indexes on
  the child tables, so deleting a material, study set or account does not scan whole tables.

## 12. Open questions (judgement calls made above)

1. **YouTube and meeting links.** The designs show "Paste YouTube link", "Meeting recording", and a YouTube material
   ("Krebs Cycle in 9 Minutes"). The brief says no YouTube. The schema has no `url` kind, so those design
   elements need removing or replacing with "Upload video". Help text in PlannerProfile also lists YouTube.
   **Resolved (2026-12-04):** YouTube and direct media links are supported (section 13.1); meeting links are not.
2. **Free tutor limit.** The brief says Free has *no* tutor chat. The paywall design says *10 / day*. The seed of
   `plan_limits` follows the design (10/day). Set `limit_value = 0` to follow the brief.
3. **"Basic" flashcards & quizzes on Free.** The meaning isn't defined (fewer cards? fewer quizzes per month?). No limit is
   enforced yet. Add a `study_sets` metric to `plan_limits` once decided.
4. **Lecture recording on Free: 30 min per month or per recording?** The schema assumes per calendar month
   (`lecture_seconds`). Recordings don't also count as uploads. The duration is client-reported at finish; the
   worker could correct it from the real file.
5. **Usage periods** reset on the calendar month in the learner's timezone, not on the billing anniversary.
6. **Upload limit counts** every non-recording material, typed notes included. Is that intended?
7. **Course limit (Free: 2)** counts only non-archived courses, and un-archiving re-checks. Downgrading from Pro with
   4 active courses leaves them all active (no forced archive).
8. **FSRS computed on the client** (ts-fsrs in `packages/core`) and written through `record_card_review` with sanity
   checks. Alternative: compute in an Edge Function. Pinned ts-fsrs version + default parameters; per-user
   parameter optimisation is out of Phase 1.
9. **Quiz answers are readable before answering.** `correct_index`, `explanation` and `model_answer` are selectable
   by the learner (single-user app; cheating only hurts yourself). `is_correct` and scores are still computed
   server-side. If hiding is wanted, move answers behind an RPC and revoke `select` on those columns. Note that
   `select('*')` then breaks, so every query must list columns.
10. **Streak rule.** A day counts if *any* study happened (minutes or cards), not only when the daily goal is met.
    "Study time" is client-reported via `log_study_time` (capped at 240 min per call).
11. **Mastery formula** (topic = mean of recent quiz accuracy and % cards in Review; course = mean of topics) is a
    placeholder. Written-test scores don't feed it yet. Exam "% ready" = course mastery.
12. **Badges.** Only 4 of the 14 are known from the designs (`streak_7`, `perfect_quiz`, `cards_1000`, `night_owl`, and
    their rules are guesses: night owl = study between 23:00 and 04:00). The full catalogue and rules are needed; rules
    that aren't cheap to check inline should move to a nightly worker.
13. **Job dispatch.** The spec assumes a Database Webhook → Next.js route → Trigger.dev, plus a re-dispatch cron.
    The alternative is `pg_net` called from `private.enqueue_job`. This affects the Phase 1 infra owner.
14. **Tutor latency.** Routing tutor replies through a Trigger.dev job adds queue latency. A Next.js streaming route
    (still using `send_tutor_message` for quota and storage) may feel better. The schema supports both.
15. **Account deletion** (App Store requirement) must run server-side: delete the user's Storage folders in all three
    buckets (Supabase refuses to delete a user who still owns objects), cancel Stripe, then
    `auth.admin.deleteUser`. All rows cascade.
16. **Profile subtitle "University · Sophomore · Pre-med".** Year and major are not asked in onboarding. Add
    `year_label` and `major` text columns, or drop them from the design.
17. **Course colour** is stored as a token key (`violet`, `green`, ...). The palette of course colours has to be added
    to `packages/tokens`; the design file hard-codes hexes.
18. **Subjects and goals.** Subjects are free text (the list plus "Add another"). Goals are fixed keys. Should subjects
    seed courses automatically? Assumed no.
19. **Written tests with skipped questions** never reach "all graded", so the attempt never totals. Either require
    every question to be answered or add `finish_test_attempt` that grades blanks as 0.
20. **Material status `uploading`** is added before the brief's `uploaded → processing → ready / failed`, so storage
    uploads can be tied to a quota-checked row. Stale `uploading` rows are swept after 24 h.
21. **Live transcript while recording** is not stored in the DB (on-device or streaming STT). Only the final
    transcript (worker) is stored. Is offline recording required ("Can I record lectures offline?")? If so, the
    upload happens later and `recorded_at` is client-supplied.
22. **"Notify me when ready"** on the processing screen relies on the global `notify_study_set_ready` toggle. There is
    no per-request flag. Notifications are sent by worker crons; there's no `notifications` log table, so there's no
    de-duplication beyond job idempotency.
23. **Planner kinds** reuse `study_set_kind`. There's no free-form "custom" session type.
24. **HNSW and filtering.** There is no HNSW index: `match_chunks` is exact within a course. Revisit (per-course
    partial index, iterative scan) only if a single course grows far beyond a few thousand chunks.
25. **Moving a material between courses** is not allowed (chunks carry `course_id`). Is that OK?

---

## 13. Product gaps (migrations `20261204000100`..`0500`)

Five append-only migrations; tests in `supabase/tests/product-gaps.test.mjs`. Core API in `packages/core`
(signatures below); worker side in `docs/ai-pipeline.md` 5.1 "Links".

### 13.1 Link materials (`20261204000100_link_materials.sql`)

- `materials.source_url text`: `char_length between 12 and 2048`, `~ '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$'`.
- `materials_source_url_shape`: `source_url is null or (kind in ('audio','video') and storage_path is null and
  text_content is null)`. A material has exactly one source: a file, typed text or a link. Not client-writable
  (no column grant).
- `public.create_link_material(p_course_id uuid, p_url text, p_kind material_kind, p_title text default null)
  returns jsonb` (security definer): course owned and not archived (`course_not_found`), URL shape (`invalid_url`),
  kind audio/video (`unsupported_link`), title <= 200 (`invalid_title`), `assert_quota('uploads', 1)`, insert as
  `uploaded` (title = `p_title` or the placeholder `Video link` / `Audio link`), `bump_usage('uploads', 1)`,
  `enqueue_job('process_material', { material_id, title_from_source: p_title is null })`. Returns
  `{ material, job_id }`. Usage is refunded like any failed upload (`refund_job_usage`).
- `materialSignedUrl` has nothing to sign for links: play / open `material.source_url`.

### 13.2 `material_overview` view (`20261204000200_material_overview.sql`)

`security_invoker` view: every `materials` column except `transcript`, `text_content` and the live-token counters,
plus `course_name`, `course_code`, `course_color`, `course_is_archived`. Partial index
`materials_user_media_idx (user_id, created_at desc) where kind in ('audio','video','recording')`.

### 13.3 `profiles.school` (`20261204000300_profile_school.sql`)

`school text check (char_length(school) between 1 and 120 and school = btrim(school))`, in the column update grant.
Clients send `null` to clear (core maps `''` to `null`).

### 13.4 Notification inbox (`20261204000400_notification_inbox.sql`)

- `notification_log.read_at timestamptz`; indexes `(user_id, created_at desc, id desc)` and `(user_id) where read_at
  is null`.
- Read access: RLS policy `notification_log_select` (`auth.uid() = user_id and status in ('pending','sending','sent',
  'skipped')`, so `failed` rows never show) plus a COLUMN grant `select (id, user_id, kind, data, created_at, read_at)`.
  Outbox internals (tickets with push tokens, error, dedupe_key, attempts, status, claim/receipt timestamps) stay
  unreadable; `select *` is refused. Chosen over a security-definer RPC so the inbox gets PostgREST pagination,
  head counts and Realtime like every other learner table.
- `public.mark_notifications_read(p_ids bigint[] default null) returns integer` (security definer): sets `read_at`
  on the caller's unread, non-failed rows (`null` = all); `invalid_ids` over 500 ids.
- `private.queue_notification` now stores a row for a learner with no iOS/Android device as `status='skipped',
  error='no_device'` (inbox only; never claimed or sent; no drain poke) and still returns `null`. The scheduled
  producers keep their own device filter, so these inbox-only rows are study-set-ready notifications.
- `notification_log` joins the `supabase_realtime` publication. Rows are deleted after 30 days
  (`private.cleanup_engagement_data`).

### 13.5 Library search (`20261204000500_search.sql`)

- `private.search_fold(text)`: `lower(translate(...))` folding common Latin accents (immutable; no `unaccent`).
- `private.search_rank(value, term)`: 0 exact, 1 prefix, 2 word prefix (after space, `-`, `(`), 3 substring, null.
- `public.search_library(q text, max integer default 20)` (SQL, `security invoker`, explicit `user_id = auth.uid()`
  filters): courses (name or code), study sets (title, not `failed`), materials (title, not `uploading`), topics
  (name). Returns `type, id, title, subtitle, course_id, course_name, course_color, kind`; order: archived last,
  rank, type (course, study_set, material, topic), newest. Empty for queries under 2 characters; `max` clamped to
  1..50. LIKE wildcards in `q` are literal (`strpos`). No trigram index: one learner's rows are few and the
  per-table `user_id` indexes bound the scan.

### 13.6 Core API (`@stoodley/core`)

| Function | Returns | Errors (`StoodleyError.code`) |
|---|---|---|
| `classifyLink(url)` (pure) | `LinkClassification` | – (`{ ok: false, error: 'invalid_url' \| 'unsupported_link', message }`) |
| `addLinkMaterial(client, { courseId, url, title? })` | `{ material: Material; job_id: string }` | `validation`, `invalid_url`, `unsupported_link`, `course_not_found`, `quota_exceeded`, `too_many_jobs`, `invalid_title` |
| `listMediaMaterials(client, { limit?, kinds?, includeArchived? })` | `MediaMaterial[]` | – |
| `updateSettings(client, { school })` | `Profile` | `validation` |
| `listNotifications(client, { limit?, before? })` | `NotificationItem[]` | `validation` |
| `countUnreadNotifications(client)` | `number` | – |
| `markNotificationsRead(client, ids \| 'all')` | `number` (rows changed) | `validation`, `invalid_ids` |
| `notificationText(item)` / `notificationContent(kind, data)` (pure) | `{ title, body, data: PushData, url }` | – |
| `search(client, q, { limit? })` | `SearchResult[]` | – |
