-- Account, courses, materials, chunks
-- Source: docs/database.md sections 2.1-2.3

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
  period_start date not null,                     -- day or month start in the user's timezone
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

create table public.materials (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_id        uuid not null,
  kind             public.material_kind not null,
  status           public.material_status not null default 'uploading',
  title            text not null check (char_length(title) between 1 and 200),
  storage_path     text unique,      -- primary object in bucket "materials": {user_id}/{material_id}/{file}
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
-- No HNSW index: match_chunks searches one course exactly (see public.match_chunks). A single HNSW index over
-- every learner's chunks post-filters by course/RLS and returns too few rows.

