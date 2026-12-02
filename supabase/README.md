# Stoodley database

Supabase migrations for the schema in `docs/database.md` (30 tables, 2 views, RLS everywhere, RPCs, storage, realtime).

```
migrations/
  20261201000100_extensions.sql     pgvector, private schema, enums, updated_at trigger
  20261201000200_core_tables.sql    profiles, entitlements, plan_limits, usage, courses, exams, topics, materials, chunks
  20261201000300_study_content.sql  study sets, flashcards, quizzes, tests, lessons, podcasts, tutor, planner, jobs
  20261201000400_functions.sql      triggers and private helpers (quota, streak, mastery, handle_new_user)
  20261201000500_rls.sql            grants and row level security
  20261201000600_views_rpcs.sql     views, RPCs, function privileges
  20261201000700_storage.sql        buckets and storage policies
  20261201000800_realtime.sql       realtime publication
  20261202000100 .. 20261203000900  job dispatch, job limits, billing, planner, engagement, usage refunds, phase 3 fixes
  20261204000100_link_materials.sql      materials.source_url + create_link_material (YouTube / direct media links)
  20261204000200_material_overview.sql   material_overview view (media list across courses)
  20261204000300_profile_school.sql      profiles.school
  20261204000400_notification_inbox.sql  notification_log.read_at, learner read policy, mark_notifications_read, realtime
  20261204000500_search.sql              search_library RPC (courses, materials, study sets, topics)
seed.sql                            LOCAL TEST ONLY demo learner (Maya Reyes)
tests/                              PGlite harness and tests
```

## Apply to a real project (no Docker)

Never run `seed.sql` against production. Use a dev project first.

**Option A: SQL Editor.** Open the project's SQL Editor and paste each file from `migrations/` in filename order,
running each one before the next.

**Option B: Supabase CLI.**

```
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
```

`db push` applies the files in `migrations/` that the remote has not seen yet. It needs the database password.

Afterwards: Dashboard > Storage > Settings, raise the global upload limit (see below).

## Storage plan note

Files up to 500 MB need the Supabase **Pro** plan. On the Free plan the project-wide upload limit is 50 MB,
whatever the bucket limit says. Raise the global limit in Dashboard > Storage > Settings as well as the bucket limit
(already 500 MB for `materials`). Use resumable (TUS) uploads for files over about 6 MB.

## Run the tests locally

No Docker needed; the tests boot an in-process Postgres (PGlite with pgvector) and fake the Supabase roles, `auth`,
and `storage` schemas.

```
npm test --workspace @stoodley/db        # from the repo root
cd supabase && npm test                  # or from here
node --test supabase/tests/              # or without npm
```

The harness applies `tests/supabase-stubs.sql`, then every migration in order, then `seed.sql`.
`tests/migrations.test.mjs` checks that every table exists with RLS on, that the profile trigger fires, the seed loads,
quota and column-grant rules hold, and that the main RPCs run.

## Notes

- `plan_limits` follows the paywall design: Free gets 10 tutor messages per day. Set that row to `0` to follow the
  brief ("no tutor chat on Free"). See the open questions in `docs/database.md`.
- Links (YouTube, direct https audio/video files) are `audio` / `video` materials with `source_url` set; see
  `docs/database.md` section 13 and `docs/ai-pipeline.md` 5.1 "Links".
- `tests/product-gaps.test.mjs` covers the 20261204 migrations (link materials, material_overview, school, inbox, search).
- Known: `migrations.test.mjs` "anon is locked out ..." expects 4 `today_sessions`, but `seed.sql` dates its planner rows
  2026-12-01, so it only passes on that day (Maya's timezone). Pre-existing; unrelated to the schema.
- Server-only tables are written by Trigger.dev workers and webhooks with the service role (secret) key.
