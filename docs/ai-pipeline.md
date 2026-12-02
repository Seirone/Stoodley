# Stoodley AI pipeline (Phase 2)

How uploaded material becomes study sets, podcasts, graded answers and tutor replies. Companion to
`docs/database.md` (the schema, RPCs and the jobs contract); where the two disagree on **dispatch**, this
document wins (it replaces the "Database Webhook -> Next.js route" plan in database.md 2.11 / open question 13).

Frozen contracts live in code, not prose: `workers/src/lib/**`, `workers/src/schemas/**`,
`workers/src/prompts/**`. Builders import them; they do not edit them.

---

## 1. Decisions at a glance

| Concern | Decision |
|---|---|
| Text + vision | Claude API, official `@anthropic-ai/sdk` 1.15.0, model `claude-opus-5-5` on every route (one constant per route in `workers/src/lib/models.ts`) |
| Thinking / effort | Adaptive thinking (always on for Opus 5.5); `output_config.effort` set explicitly per route (API default is `medium`) |
| JSON results | Structured outputs: `output_config.format` from zod (`outputFormatFor`), validated with zod after checking `stop_reason` |
| Tutor | Plain-text streaming with **citations** (document blocks, `citations.enabled`), no structured output (they are incompatible) |
| Refusals | `stop_reason: "refusal"` checked before reading content; server-side fallback on every request: beta `server-side-fallback-2026-07-01`, `fallbacks: "default"` |
| Streaming | Every Claude call streams (`beta.messages.stream` + `finalMessage()`); the tutor forwards deltas to the client |
| Embeddings | Voyage `voyage-4`, `outputDimension: 1024`, `inputType` document / query |
| Speech to text | Deepgram `nova-3` prerecorded from a signed Storage URL (or the link itself for direct media links); YouTube links use the public caption track (`youtubei.js`), no speech to text; live lecture streaming uses 30-second tokens minted by apps/web |
| TTS | ElevenLabs `eleven_v3` text-to-dialogue with timestamps (two voices), MP3 44.1 kHz 128 kbps |
| Background jobs | Trigger.dev v4 (`@trigger.dev/sdk` 4.8.10) in `workers/` (`@stoodley/workers`) |
| Dispatch | Postgres trigger on `jobs` -> `pg_net` POST to Trigger.dev's REST trigger API, `pg_cron` re-dispatch + stale sweep (section 4) |
| Tutor runtime | Streaming Next.js route handler in apps/web (`POST /api/tutor`), shared by web and mobile |

Installed versions (exact pins): workers: `@anthropic-ai/sdk 1.15.0`, `@trigger.dev/sdk 4.8.10`,
`@supabase/supabase-js 2.120.0`, `zod 4.6.7`, `voyageai 0.6.0`, `@deepgram/sdk 5.21.0`,
`@elevenlabs/elevenlabs-js 2.80.0`, `unpdf 2.2.3`, `mammoth 1.13.0`, `jszip 3.10.2`, `fast-xml-parser 5.12.1`,
`heic-convert 2.1.0`, `sharp 0.35.6`, `youtubei.js 18.3.0` (YouTube captions, added 2026-12-04); dev: `trigger.dev 4.8.10`, `@trigger.dev/build 4.8.10`, `vitest 5.1.2`,
`typescript 6.0.3`, `@types/node 26.6.11`, `@types/heic-convert 2.1.1`. apps/web: `@anthropic-ai/sdk`,
`@supabase/supabase-js`, `zod`, `voyageai`, `@deepgram/sdk` (same pins), `@stoodley/workers` (workspace),
dev `vitest 5.1.2` (`npm test --workspace @stoodley/web`). **Builders never run `npm install`.**

---

## 2. Code layout and ownership

```
workers/                              @stoodley/workers (Trigger.dev v4 project)
  trigger.config.ts                   architect   dirs ./src/trigger, retries 3x, maxDuration 3600, sharp external
  src/lib/**                          architect   shared code (frozen)
    index.ts                          barrel = `@stoodley/workers/lib` (safe for apps/web: no Trigger, no ElevenLabs)
    env.ts errors.ts supabase.ts models.ts claude.ts embeddings.ts storage.ts sources.ts
    jobs.ts topics.ts contracts.ts providers.ts generation.ts voices.ts deps.ts elevenlabs.ts
    trigger/run-job.ts trigger/limits.ts               Trigger-only helpers
    testing/**                        `@stoodley/workers/testing` fakes (Supabase, Claude, Voyage, Deepgram, ElevenLabs)
  src/schemas/**                      architect   zod output schemas + normalizers (`@stoodley/workers/schemas`)
  src/prompts/**                      architect   system prompts + per-kind instructions (`@stoodley/workers/prompts`)
  src/ingest/**                       ingest      extraction, chunking, embedding, topics
  src/trigger/process-material.ts     ingest
  src/transcription/**                transcription (index.ts is a frozen-signature stub today)
  src/generators/**                   generators  per-kind persistence
  src/trigger/generate-study-set.ts   generators
  src/grading/**                      generators
  src/trigger/grade-test-answer.ts    generators
  src/podcast/**                      podcast
  src/trigger/generate-podcast.ts     podcast
apps/web/src/app/api/tutor/route.ts            tutor
apps/web/src/server/tutor/**                   tutor
apps/web/src/app/api/deepgram/token/route.ts   transcription
apps/web/src/server/deepgram/**                transcription
supabase/migrations/20261202000100_job_dispatch.sql   ingest (SQL given verbatim in section 4)
```

Tests sit next to the code (`*.test.ts`, vitest). `npm run typecheck --workspace @stoodley/workers` and
`npm test --workspace @stoodley/workers` must stay green. **No test may call a real API**: use
`@stoodley/workers/testing` (`createTestDeps()`, `seedCourse()`, `seedJob()`, `FakeClaude` + `claudeJson` /
`claudeText` / `claudeRefusal` / `claudeTruncated` / `charCitation`, `FakeVoyage`, `FakeDeepgram` +
`deepgramResponse`, `FakeElevenLabs`, `fakeRunContext`). `vitest.config.ts` blanks every API key.

---

## 3. The jobs contract in code (`workers/src/lib/jobs.ts`, `lib/trigger/run-job.ts`)

Every Trigger.dev task has payload `{ jobId }` (nothing else: all inputs are read from the DB) and its whole
body is `runJob(...)`:

```ts
export const generateStudySet = task({
  id: TASK_IDS.generateStudySet,                // 'generate-study-set'
  concurrency: TASK_CONCURRENCY.generate,
  machine: TASK_MACHINES.generate,
  onFailure: onJobFailureWith(adminDb),
  run: (payload: JobPayload, { ctx }) =>
    runJob({ kind: 'generate_study_set', jobId: payload.jobId, ctx, db: workerDeps().db }, (job) => generate(workerDeps(), job)),
});
```

| Step | What happens |
|---|---|
| claim | `claimJob`: read the row; **skip** (succeed the run, do nothing) when it is gone (learner deleted the material/study set: the job cascades), already `succeeded/failed/canceled`, or `running` under another run id with a write in the last 15 min. Otherwise `status='running'`, `started_at` (first attempt), `attempts+1`, `trigger_run_id=ctx.run.id`, `stage`; optimistic lock on `updated_at`. Input is validated against `jobInputSchemas[kind]`; a bad input fails the job permanently. Then the target row goes to its running state: `materials.status='processing'`, `study_sets.status='generating'`, `tutor_messages.status='streaming'`; `test_answers` stays `submitted`. |
| progress | `job.progress(pct, stage)`: monotonic, capped at 99, max one write/second (or a jump of 10+), mirrored to `materials.progress`. Stages are short learner-facing text ("Writing flashcards"). |
| complete | `runJob` calls `job.complete(output)` with the handler's return value. **The handler writes its results and the target's success state itself** (e.g. `study_sets.status='ready'`, `item_count`) before returning. |
| fail | `job.fail(err)`: `jobs.status='failed'`, `error='<code>: <message>'`, `finished_at`; target row -> `failed` with `error = <code>` (`test_answers.status='failed'`). Idempotent; only from non-terminal states. |

**Retries and idempotency**
- Trigger.dev retries an attempt up to 3 times (5 s -> 60 s backoff). `runJob` decides per error with `isRetryable`:
  `JobError.retryable`, Anthropic 408/409/429/5xx/connection errors, other SDKs' 408/429/5xx and unknown errors are
  **transient** (rethrown; the last attempt fails the job). `JobError` with `retryable:false`, `RefusalError`,
  `TruncatedOutputError` and other 4xx are **permanent**: the job + target fail and the run ends with
  `AbortTaskRunError`. `onJobFailureWith` (task `onFailure`) covers crashes (OOM, maxDuration).
- The SDKs retry on their own first (Anthropic `maxRetries: 2`, Voyage 3, Deepgram auth 2, ElevenLabs 2). The Deepgram
  **prerecorded** request is sent with `maxRetries: 0`: a client timeout does not stop Deepgram (or its billing), so
  Trigger.dev's backoff is the only retry layer.
- **Retries do not repeat paid work.** `process_material` saves `materials.transcript` / `duration_seconds` right after
  Deepgram and `jobs.output.extracted` after vision; on `attempts > 1` it reuses them. `generate_podcast` saves the
  script in `jobs.output.script` and each finished TTS group as `podcast-audio/{user}/{set}/part-{g}.mp3` + `.json`
  (timings); a retry skips them, and the parts are deleted once the episode is assembled (or on a permanent failure).
  `runJob` retries `job.complete()` a few times by itself so a failed status write never re-runs the handler.
- Duplicate runs are prevented at dispatch (`idempotencyKey = 'job:<id>'`) and by the claim rule above.
- **Every handler must be re-runnable**: replace, don't append. Delete the set's previous children before inserting
  (`flashcards` / `quiz_questions` / `test_questions` / `lesson_parts` by `study_set_id`; `material_chunks` by
  `material_id`), upsert uploads (`uploadObject` upserts), update rows by id.
- The learner may delete the target mid-run. Updates then touch 0 rows; inserts fail on the foreign key (23503):
  treat that as `permanent('not_found')` and stop quietly.

**Error codes** (`JOB_ERROR_CODES`, written to target `error` columns; the apps map them to copy):
`unsupported_file, file_too_large, empty_material, extraction_failed, transcription_failed, empty_transcript,
quota_exceeded, materials_failed, invalid_settings, content_refused, generation_failed, tts_failed,
grading_failed, not_found, dispatch_timeout (SQL sweep only), internal_error`.

**Rule for every worker**: take `user_id`, course and material ids from the job row and its foreign keys
(`study_set_materials`, `podcasts`, `test_answers -> test_attempts`), never from `settings`.

---

## 4. Dispatch: jobs -> Trigger.dev

**Mechanism: an `AFTER INSERT` trigger on `public.jobs` calls `pg_net` to POST the Trigger.dev REST endpoint
`/api/v1/tasks/{taskId}/trigger`; a `pg_cron` job re-dispatches anything missed and fails stale jobs.**

Why this one (over a Supabase Database Webhook to a Next.js route, or a Trigger.dev polling cron):
- **Fewest moving parts.** Everything is in one migration under version control; no dashboard-only webhook
  config, no extra Next.js endpoint and shared secret, and job execution does not depend on the web app being up.
- **Transactional.** `pg_net` queues the request in the inserting transaction; a rolled-back RPC never dispatches.
- **Gating in SQL.** A `generate_study_set` job is only dispatched once its materials are settled (`ready` or
  `failed`): an `AFTER UPDATE OF status ON materials` trigger dispatches waiting generate jobs. No worker sits in a
  wait loop holding a concurrency slot while a 500 MB video is transcribed.
- **Idempotent by construction.** `idempotencyKey = 'job:<id>'`: re-sending (cron, double trigger) returns the
  existing run. The worker writes `trigger_run_id` itself at claim time, so the dispatcher never needs the response.
- Cost: the Trigger.dev secret key lives in Supabase Vault (encrypted; read only by a `SECURITY DEFINER` function).

Task ids (mirrored in `workers/src/lib/contracts.ts` `taskIdForJob`, tested):
`process_material -> process-material`, `generate_study_set -> generate-study-set` (or `generate-podcast` when
`input.kind = 'podcast'`), `grade_test_answer -> grade-test-answer`, `generate_plan -> generate-plan`,
`tutor_reply -> (none: apps/web produces it)`.

Concurrency keys (`lib/trigger/limits.ts`): generation jobs use `batch_id` (one job at a time per batch, so the
material cache written by the first is read by the rest: section 8); process-material and grading use `user_id`.

### Migration `supabase/migrations/20261202000100_job_dispatch.sql` (ingest builder writes it verbatim)

```sql
-- Job dispatch: jobs -> Trigger.dev REST API via pg_net, with a pg_cron safety net. See docs/ai-pipeline.md section 4.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
end $$;

alter table public.jobs
  add column dispatched_at  timestamptz,
  add column dispatch_count smallint not null default 0 check (dispatch_count >= 0);

create index jobs_queued_created_idx on public.jobs (created_at) where status = 'queued';

-- Trigger.dev task id for a job (mirror: workers/src/lib/contracts.ts taskIdForJob). null = not dispatched.
create function private.job_task_id(p_kind public.job_kind, p_input jsonb)
returns text language sql immutable set search_path = '' as $$
  select case p_kind
    when 'process_material'   then 'process-material'
    when 'generate_study_set' then case when p_input ->> 'kind' = 'podcast' then 'generate-podcast'
                                        else 'generate-study-set' end
    when 'grade_test_answer'  then 'grade-test-answer'
    when 'generate_plan'      then 'generate-plan'
    else null end;   -- tutor_reply: produced by the apps/web streaming route
$$;

-- Generate jobs wait until none of their materials is still uploading/uploaded/processing.
create function private.job_ready_to_dispatch(p_job public.jobs)
returns boolean language sql stable set search_path = '' as $$
  select p_job.kind <> 'generate_study_set'
      or not exists (
        select 1 from public.study_set_materials ssm
        join public.materials m on m.id = ssm.material_id
        where ssm.study_set_id = p_job.study_set_id
          and m.status in ('uploading', 'uploaded', 'processing'));
$$;

-- Send one queued job to Trigger.dev. Returns true when a request was queued.
create function private.dispatch_job(p_job_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_job  public.jobs;
  v_task text;
  v_url  text;
  v_key  text;
begin
  select * into v_job from public.jobs where id = p_job_id for update skip locked;
  if not found or v_job.status <> 'queued' then return false; end if;
  v_task := private.job_task_id(v_job.kind, v_job.input);
  if v_task is null or not private.job_ready_to_dispatch(v_job) then return false; end if;

  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'trigger_api_url';
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'trigger_secret_key';
  if v_key is null then
    raise warning 'dispatch_job: vault secret trigger_secret_key is missing; job % stays queued', p_job_id;
    return false;
  end if;

  perform net.http_post(
    url     := rtrim(coalesce(v_url, 'https://api.trigger.dev'), '/') || '/api/v1/tasks/' || v_task || '/trigger',
    body    := jsonb_build_object(
                 'payload', jsonb_build_object('jobId', v_job.id),
                 'options', jsonb_build_object(
                   'idempotencyKey', 'job:' || v_job.id::text,
                   'concurrencyKey', case when v_job.kind = 'generate_study_set'
                                          then coalesce(v_job.batch_id, v_job.id)::text
                                          else v_job.user_id::text end,
                   'tags', jsonb_build_array('job:' || v_job.id::text, 'kind:' || v_job.kind::text))),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    timeout_milliseconds := 10000);

  update public.jobs set dispatched_at = now(), dispatch_count = dispatch_count + 1 where id = v_job.id;
  return true;
end $$;

create function private.on_job_inserted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.dispatch_job(new.id);
  return null;
end $$;
create trigger jobs_dispatch after insert on public.jobs
  for each row when (new.status = 'queued') execute function private.on_job_inserted();

-- A material finished (ready/failed): dispatch the generate jobs that were waiting for it.
create function private.on_material_settled()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_job uuid;
begin
  for v_job in
    select j.id from public.study_set_materials ssm
    join public.jobs j on j.study_set_id = ssm.study_set_id
    where ssm.material_id = new.id and j.status = 'queued' and j.kind = 'generate_study_set'
  loop
    perform private.dispatch_job(v_job);
  end loop;
  return null;
end $$;
create trigger materials_settled_dispatch after update of status on public.materials
  for each row when (new.status in ('ready', 'failed') and old.status is distinct from new.status)
  execute function private.on_material_settled();

-- Cron: re-send queued jobs whose request was lost (idempotent thanks to the idempotency key).
create function private.redispatch_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n integer := 0;
begin
  for v_id in
    select j.id from public.jobs j
    where j.status = 'queued' and j.kind <> 'tutor_reply'
      and j.created_at < now() - interval '2 minutes'
      and (j.dispatched_at is null or j.dispatched_at < now() - interval '5 minutes')
    order by j.created_at
    limit 200
  loop
    if private.dispatch_job(v_id) then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;

-- Cron: fail jobs no worker will finish, and mirror the failure onto the target (as workers/src/lib/jobs.ts does).
create function private.fail_stale_jobs()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_job public.jobs; v_n integer := 0;
begin
  for v_job in
    select * from public.jobs j
    where (j.kind = 'tutor_reply' and j.status in ('queued', 'running') and j.updated_at < now() - interval '15 minutes')
       or (j.kind <> 'tutor_reply' and j.status = 'queued' and j.created_at < now() - interval '6 hours')
       or (j.kind <> 'tutor_reply' and j.status = 'running' and j.updated_at < now() - interval '2 hours')
    for update skip locked
  loop
    update public.jobs
    set status = 'failed', error = 'dispatch_timeout: no worker finished this job', finished_at = now()
    where id = v_job.id;
    case v_job.kind
      when 'process_material' then
        update public.materials set status = 'failed', error = 'dispatch_timeout'
        where id = v_job.material_id and status in ('uploaded', 'processing');
      when 'generate_study_set' then
        update public.study_sets set status = 'failed', error = 'dispatch_timeout'
        where id = v_job.study_set_id and status in ('queued', 'generating');
      when 'grade_test_answer' then
        update public.test_answers set status = 'failed', graded_at = now()
        where id = (v_job.input ->> 'test_answer_id')::uuid and status = 'submitted';
      when 'tutor_reply' then
        update public.tutor_messages set status = 'failed', error = 'dispatch_timeout'
        where id = (v_job.input ->> 'assistant_message_id')::uuid and status in ('pending', 'streaming');
      else null;
    end case;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke execute on function
  private.job_task_id(public.job_kind, jsonb), private.job_ready_to_dispatch(public.jobs),
  private.dispatch_job(uuid), private.on_job_inserted(), private.on_material_settled(),
  private.redispatch_jobs(), private.fail_stale_jobs()
from public, anon, authenticated;
grant execute on function private.dispatch_job(uuid), private.redispatch_jobs(), private.fail_stale_jobs() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('stoodley-jobs-redispatch', '* * * * *',
                          'select private.redispatch_jobs(); select private.fail_stale_jobs();');
  end if;
end $$;
```

Notes for the migration owner:
- The PGlite harness has neither `pg_net`, `pg_cron` nor Vault. Append stubs to `supabase/tests/supabase-stubs.sql`
  (before migrations): schema `net` with a table `net._test_requests(id bigserial, url text, body jsonb, headers jsonb)`
  and `net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
  timeout_milliseconds integer default 5000) returns bigint` that inserts into it; schema `vault` with a table
  `vault.decrypted_secrets(name text primary key, decrypted_secret text)`. Real Supabase never runs the stubs.
- Per environment, once (SQL editor): `select vault.create_secret('https://api.trigger.dev', 'trigger_api_url');
  select vault.create_secret('<tr_dev_... or tr_prod_...>', 'trigger_secret_key');`. Dev and prod Supabase
  projects point at the matching Trigger.dev environment.
- `dispatch_job` updates the job row (`dispatched_at`), which bumps `updated_at`; `claimJob` re-reads on a lost
  optimistic lock, so that race is harmless.
- `generate_plan` has no task yet (no builder this phase). Its jobs are re-sent every 5 minutes and failed by the
  6-hour sweep until a `generate-plan` task exists.

---

## 5. Flows per job kind

### 5.1 `process_material` (ingest) -> task `process-material`

Input `{ material_id }`. Concurrency `{ perKey: 3, total: 20 }` keyed by user; machine `medium-1x`.

1. Claim (material -> `processing`). Load the material row (kind, storage_path, mime_type, size_bytes,
   text_content, duration_seconds, title, course_id, user_id).
2. Extract text into **page-located segments**:

| kind | extraction | locator |
|---|---|---|
| `pdf` | download; `unpdf` `extractText(pdf, { mergePages: false })` per page. A page is "scanned" only when it draws an image (pdf.js operator list) AND has <= 10 non-space chars; blank pages, dividers and short text slides are not sent anywhere. Scanned pages go to Claude vision (route `ingestVision`) as a sub-PDF built with `pdf-lib` that holds ONLY those pages (the rest of the file is never billed), at most 20 pages per request, at most 300 per material (the rest is logged and skipped). `document` block, base64 when the sub-PDF is <= 24 MB raw, else Files API `client.files.upload` + `{type:'file', file_id}` and delete after. Vision is best effort: a refusal, truncation, 400 or an unbuildable subset keeps the text layer and continues; the job fails only when no page has text at all. Encrypted / unreadable -> `unsupported_file`. | `page` = page number; `page_count` set |
| `slides` (PPTX) | `jszip`; slide order from `ppt/presentation.xml` + `ppt/_rels/presentation.xml.rels`; text = all `a:t` runs of `ppt/slides/slideN.xml` (via `fast-xml-parser`) plus speaker notes from the slide's `notesSlide` relation, appended as "Notes: ...". Slides with no text are skipped. | `page` = slide number; `page_count` = slide count |
| `doc` (DOCX) | `mammoth.extractRawText`; split on blank lines into paragraphs | `page` null |
| `image` (photo scans) | `listMaterialPages` (original = photo 1, `page-N`); HEIC -> JPEG with `heic-convert`; `sharp` resize to <= 2000 px long edge, JPEG q85; batches of <= 10 photos per Claude call (image blocks, `ingestVision`, `pageTranscriptionSchema`, `visionTranscribeUserText(pages,'photo')`) | `page` = photo number; `page_count` = photos |
| `text` | `materials.text_content` | `page` null |
| `audio` `video` `recording` | `transcribeMaterial(deps, {...})` from `src/transcription` (section 5.2) -> segments; write `materials.transcript` (`[{start,end,text}]`) and `duration_seconds` (measured); for `recording` call `assertRecordingDuration(kind, claimed, measured)` first | `start_seconds` / `end_seconds` |

   Limits: documents (pdf/slides/doc) over **150 MB** -> `file_too_large` (they are parsed in memory); media is never
   downloaded by the worker (Deepgram fetches the signed URL). Empty result -> `empty_material`. Parser crash ->
   `extraction_failed` (permanent).

**Links** (`materials.source_url`, migration `20261204000100_link_materials`; created by `create_link_material`, job
input `{ material_id, title_from_source }`). The worker re-classifies the stored URL with `@stoodley/core`
`classifyLink` (anything not importable -> `unsupported_file`, no provider called), then:

| link | transcript source | notes |
|---|---|---|
| YouTube (`classifyLink(...).type === 'youtube'`) | `transcribeYouTube({ youtube }, { materialId, videoId })` (`src/transcription/youtube.ts`): `YouTubeLike.getVideo` (`src/lib/youtube.ts`, real one = `createYouTube()` on `youtubei.js` InnerTube: transcript panel first, then the player's caption track as timedtext json3 / XML; manual track in the spoken language preferred over auto-generated) -> cues cleaned (entities, tags, `[Music]`-only cues dropped) -> `mergeSegments` (5-30 s, same as Deepgram) | no Deepgram, nothing downloaded. Stage "Reading captions". `title_from_source` -> `materials.title` = the YouTube title (saved with the transcript). `duration_seconds` = YouTube duration (else last cue end). |
| direct https audio / video file | `transcribeMaterial(deps, { ..., storagePath: null, sourceUrl })`: Deepgram `transcribeUrl` with the link itself | SSRF guard first (`isPublicHttpsUrl`, `src/lib/url-guard.ts`: https on 443, a DNS name whose every address is public); ffprobe runs with `-protocol_whitelist https,tls,tcp`. |

Failures (`materials.error` = code; `jobs.error` = `code: message`; learner copy in core `LINK_ERROR_MESSAGES`):
`no_captions` (permanent; "This video has no captions, so it can't be turned into notes yet. Upload the video file
instead."), `link_unavailable` (permanent for private / removed / restricted videos, a non-public link or a Deepgram
400 on a link; transient for YouTube / network errors, so Trigger.dev retries), `unsupported_file` (live or upcoming
stream, or a link that is not importable), `file_too_large` (over 4 h, YouTube duration or ffprobe), and the usual
`empty_transcript` / `transcription_failed`. Quota: one `uploads` unit, charged by `create_link_material`, refunded on
failure like any upload. Tests: `src/lib/youtube.test.ts` (fixtures, fake youtubei.js), `src/transcription/links.test.ts`,
`src/ingest/process-material.test.ts` ("link materials"); `FakeYouTube` in `src/lib/testing`.
3. **Chunk** (`CHUNKING` in `lib/contracts.ts`): no overlap; never cross a page/slide/photo boundary; target 1,600
   chars, hard max 2,400 (split long pages on paragraph, then sentence boundaries); transcript chunks close at
   1,600 chars or 120 s of speech, whichever first; at most 2,000 chunks per material (log + keep the first 2,000).
   `token_count = estimateTokens(content)`. Output `ChunkDraft[]` with consecutive `chunkIndex` from 0.
4. **Embed** with `embedDocuments(deps.voyage, texts)` where each text is `"<material title> (<locator>)\n<content>"`
   (context header improves retrieval; `content` stored without it). Progress 60 -> 90 via the batch callback.
5. **Write**: delete existing `material_chunks` for the material, insert in batches of 200 with
   `user_id, course_id, material_id, chunk_index, content, page, start_seconds, end_seconds, token_count,
   embedding: toPgVector(v)`.
6. **Topics**: Claude `ingestTopics` with `TOPICS_SYSTEM`, the rendered material (`renderMaterial` of the first
   ~60,000 chars) and `topicsUserText(existing names)`, `topicExtractionSchema` -> `toTopicNames` ->
   `ensureTopics`. A refusal or failure here is logged and skipped (topics are optional), never fails the job.
7. Material -> `status='ready', progress=100, processed_at=now(), error=null`, plus `page_count` /
   `duration_seconds`. Return `{ chunk_count, page_count, duration_seconds, topics, usage, prompt_version }`.

Stages: "Reading your file" (5) -> "Extracting text" / "Transcribing audio" (10-55) -> "Indexing" (60-90) ->
"Finding topics" (95). Marking the material `ready`/`failed` fires the dispatch trigger for waiting generate jobs.

### 5.2 Transcription (transcription builder)

**Prerecorded** (`src/transcription/index.ts`, called by ingest; signatures frozen in the stub):
`transcribeMaterial(deps: { db, deepgram }, { userId, materialId, kind, storagePath, sourceUrl?, mimeType })`:
1. `createSignedUrl(db, 'materials', storagePath, 3600)`; for a direct media link (`sourceUrl`, section 5.1 "Links")
   the link itself after the `isPublicHttpsUrl` SSRF check (a Deepgram 400 on a link -> `permanent('link_unavailable')`).
2. `deepgram.listen.v1.media.transcribeUrl({ url, model: 'nova-3', smart_format: true, punctuate: true,
   paragraphs: true, utterances: true, detect_language: true })` (timeout 900 s from `createDeepgram`).
3. Segments from `results.utterances` (fallback: `channels[0].alternatives[0].paragraphs.paragraphs[].sentences`),
   merged so each segment is 5-30 s, `text` trimmed, empty dropped; `durationSeconds = metadata.duration`;
   `language = channels[0].detected_language ?? null`; `requestId = metadata.request_id`.
4. No words -> `permanent('empty_transcript')`. Deepgram 400 (unsupported/corrupt media) ->
   `permanent('unsupported_file')`; 5xx/429/timeouts -> transient (`transcription_failed`).
`assertRecordingDuration(kind, claimed, measured)`: only for `recording`; throws `permanent('quota_exceeded')`
when `measured > claimed + max(60, 0.1 * claimed)`.

**Live lecture tokens**: `POST /api/deepgram/token` (apps/web, `runtime = 'nodejs'`), body `{ material_id }`,
header `Authorization: Bearer <supabase access token>`:
1. `bearerToken()` -> 401 if missing; `createUserClient(jwt)` + `getUserIdFromJwt` -> 401 if invalid.
2. With the user client (RLS): the material must exist, be `kind='recording'`, `status='uploading'`, created < 24 h
   ago -> else 404 / 409. Also 409 `session_too_long` once the time since `created_at` exceeds the remaining
   `lecture_seconds` + 300 s (never more than 4 h, `MAX_LIVE_SESSION_SECONDS`).
3. Quota with the user client: `rpc('get_usage')` -> `metrics.lecture_seconds`; when `limit !== null && used >= limit`
   -> 402 `{ error: 'quota_exceeded', metric: 'lecture_seconds', limit, used }`.
4. `rpc('reserve_live_token', { p_material_id })` counts the mint (max 10 per material, 5 s cooldown, 40 per learner per
   24 h; 429 `too_many_tokens` with `reason` otherwise) and every mint is logged. Then
   `createDeepgram().auth.v1.tokens.grant({ ttl_seconds: DEEPGRAM_TOKEN_TTL_SECONDS })` -> 200
   `{ access_token, expires_in, max_seconds: limit === null ? null : limit - used, max_session_seconds: 14400, model: 'nova-3' }`
   (the client must stop recording at `min(max_seconds, max_session_seconds)`), header
   `Cache-Control: no-store`. The client opens `wss://api.deepgram.com/v1/listen` with the token (Bearer) within
   30 s and requests a new token to reconnect. The live transcript is display-only; the stored transcript comes from
   the prerecorded pass after `finish_material_upload`.

### 5.3 `generate_study_set` (generators) -> task `generate-study-set`

Input `{ study_set_id, kind, material_ids, settings }`; podcast kind goes to section 5.4. Concurrency
`TASK_CONCURRENCY.generate` keyed by `batch_id` (serial within a batch).

1. Claim (study set -> `generating`). Load `study_sets` (title, kind, difficulty, settings, course_id, user_id),
   `courses.name`, `profiles.study_level`, the material ids from `study_set_materials`, the batch size
   (`count(*) from jobs where batch_id = job.batch_id`, 1 when null), and existing topic names (`listCourseTopics`).
2. Validate `settings` with the core schema for the kind (`notesSettingsSchema`, `flashcardSettingsSchema`,
   `quizSettingsSchema`, `writtenTestSettingsSchema`, `lessonSettingsSchema`) -> `permanent('invalid_settings')`.
3. `sources = budgetSources(await loadSourceMaterials(db, { userId, materialIds }))` (only `ready` materials). If
   none is ready -> `permanent('materials_failed')`. If some failed, continue with the ready ones.
4. `instructions = <kind>Instructions(taskContext, settings)`; `generateStudyOutput({ kind, sources, instructions,
   batchSize }, { client, onUsage, onOutputChars })`. Progress 10 -> 85 from streamed characters vs an expected size;
   stage "Writing flashcards" etc.
5. Normalize and persist (delete previous children first):

| kind | normalizer | writes |
|---|---|---|
| notes | `toNotesContent(output, sources)` | `study_sets.content`, `item_count = sections` |
| flashcards | `toFlashcardDrafts(output, settings.count)` | `flashcards` rows (`topic_id` via `ensureTopics` + `topicIdFor`); `item_count` is kept by the DB trigger |
| quiz | `toQuizQuestionDrafts(output, sources, settings.question_count)` | `quiz_questions` (`choices` jsonb array, `source_material_id`, `source_page`, `source_label`, `topic_id`), `item_count` |
| written_test | `toTestQuestionDrafts(output, settings.question_count)` | `test_questions` (`rubric = { key_points: [{ point, points }] }`, `topic_id`), `item_count` |
| lesson | `toLessonPartDrafts(output)` | `lesson_parts` (`content = { blocks, exam_tip?, quick_check? }`), `item_count = parts` |

   Fewer usable items than requested: accept when >= 60% of the requested count (store the real count), otherwise
   throw `transient('generation_failed')` (one more attempt). Then `study_sets.status='ready', error=null`.
6. Return `{ item_count, usage: sumUsage(usage), cache_ttl, prompt_version: PROMPT_VERSION }`.

Lesson block types the apps render: `paragraph {text}` (`**bold**` only), `bullets {items}`,
`flow {steps:[{label,caption}], connectors}` (the "Sensory -> Short-term -> Long-term" diagram), `definition {term,
definition}`, `example {title,text}`.

### 5.4 Podcast (podcast builder) -> task `generate-podcast`

Input as 5.3 with `kind='podcast'`; same concurrency (`batch_id` key) so the script reuses the batch's cache.
1. Claim; load `podcasts` row (host voices, `length_minutes`, `style`, `focus_topics`), study set, course, profile.
2. Script: `podcastInstructions(ctx, { length_minutes, style, focus_topics }, { host1: voiceInfo(host1,1), host2:
   voiceInfo(host2,2) })` -> `generateStudyOutput({ kind: 'podcast', ... })` -> `toPodcastLines`. Word count outside
   60-140% of `length_minutes * 150` -> transient retry once.
3. TTS: group consecutive lines into requests of <= `DIALOGUE_MAX_CHARS` (2,000) characters, never splitting a line
   (a single longer line is split at sentence boundaries). For each group, in order:
   `elevenlabs.textToDialogue.convertWithTimestamps({ inputs: [{ text, voiceId: elevenLabsVoiceId(map, key, slot) }],
   modelId: ELEVENLABS_MODEL, outputFormat: ELEVENLABS_OUTPUT_FORMAT, previousRequestIds: last <= 3 request ids })`
   via `.withRawResponse()` to read the `request-id` header. Decode `audioBase64`; `start_seconds` of each line =
   cumulative offset + its `voiceSegments[].startTimeSeconds` (by `dialogueInputIndex`); offset += the group's last
   `endTimeSeconds`. Strip ID3 tags from parts 2..n, concatenate the MP3 buffers. Progress 40 -> 90 per group.
4. `uploadObject(db, 'podcast-audio', podcastAudioPath(userId, studySetId), mp3, 'audio/mpeg')`.
5. Update `podcasts { script: [{ speaker, text, start_seconds }], audio_path, duration_seconds: round(total) }`;
   `study_sets { status: 'ready', item_count: 0 }` (podcasts have no items; the library shows `duration_seconds`).
   ElevenLabs 4xx -> `permanent('tts_failed')`; 429/5xx transient.

### 5.5 `grade_test_answer` (generators) -> task `grade-test-answer`

Input `{ test_answer_id }`. Concurrency `TASK_CONCURRENCY.grade` keyed by user.
1. Claim. Load the answer (must be `submitted`; `graded` -> return `{ skipped: 'already_graded' }`), its question
   (prompt, points, model_answer, rubric), attempt -> study set -> course.
2. Grounding: `embedQuery(voyage, question.prompt)` -> `db.rpc('match_chunks', { query_embedding: toPgVector(v),
   p_course_id, match_count: 4 })` (service role; scoped by course). Excerpt label via `formatSourceLabel`.
3. `callStructured({ route: 'grade', system: systemBlocks(GRADER_SYSTEM), messages: [{ role: 'user', content:
   gradingUserPrompt(...) }], schema: gradingOutputSchema })` -> `toGradeResult(output, points, model_answer)`.
4. Update `test_answers { score, feedback, graded_at: now(), status: 'graded' }`; the DB trigger totals the attempt
   when the last answer is graded. Failure -> `status='failed'` (counts as 0 in the total).

### 5.6 Tutor chat (tutor builder): `POST /api/tutor`

Route handler in `apps/web/src/app/api/tutor/route.ts` (`export const runtime = 'nodejs'`, `maxDuration = 300`);
logic in `apps/web/src/server/tutor/**`. Request: `Authorization: Bearer <supabase jwt>`, JSON
`{ course_id, content, thread_id? }` (validate with core's `tutorMessageSchema`).
1. Auth: `bearerToken` -> `createUserClient(jwt)` -> `getUserIdFromJwt` (401 on failure).
2. Quota + storage: `userClient.rpc('send_tutor_message', { p_course_id, p_content, p_thread_id })`. Map errors:
   `quota_exceeded` -> 402 with the RPC's `detail` JSON, `course_not_found` / `thread_not_found` -> 404,
   `invalid_message` -> 400, `too_many_jobs` -> 429. Result `{ thread_id, user_message_id, assistant_message_id,
   job_id }`.
3. Claim the `tutor_reply` job with the admin client: `claimJob(admin, job_id, 'tutor_reply', { runId:
   'web:<request id>' })` (marks the assistant message `streaming`).
4. Retrieval: `embedQuery(voyage, content)` -> `userClient.rpc('match_chunks', { query_embedding, p_course_id,
   match_count: TUTOR_MATCH_COUNT })` (RLS: own chunks only). Drop matches with `similarity < 0.25`.
5. History: complete messages of the thread before this user message (admin read, `created_at` order), as plain
   `user` / `assistant` text turns. Up to `TUTOR_HISTORY_MESSAGES` (12) are replayed; beyond that the oldest 6 are dropped
   at a time (`windowHistory`), so the replayed prefix only changes every few turns and stays cacheable.
6. Claude: `client.beta.messages.stream(buildParams({ route: 'tutor', system: systemBlocks(tutorSystemPrompt({
   courseName, studyLevel })), messages: [...history, { role: 'user', content: [...documents, { type: 'text', text:
   content }] }] }))` (no `autoCache`; the last history message carries one explicit `cache_control` breakpoint) and
   `{ signal: AbortSignal.timeout(270_000) }` as stream options, one document per chunk: `{ type: 'document', source: { type: 'text',
   media_type: 'text/plain', data: chunk.content }, title: formatSourceLabel(material_title, kind, page,
   start_seconds), citations: { enabled: true } }` (material kind from `materials`). No `output_config.format`.
7. Response: `text/event-stream` (or NDJSON) with events `meta {thread_id, user_message_id, assistant_message_id}`,
   `delta {text}`, `citation {chunk_id, material_id, label, page?, start_seconds?}`, `done {message_id}`,
   `error {code}`. Flush the accumulated text to `tutor_messages.content` (admin) at most every ~300 ms
   (`status='streaming'`), so other devices see it via Realtime.
8. Finish: `stop_reason` `refusal` -> message `failed` with `error='content_refused'` (the server-side fallback has
   already been tried) and job `fail`; otherwise `content` (<= 20,000 chars), `citations` = deduped
   `[{ chunk_id, material_id, label, page?, start_seconds? }]` from the text blocks' `citations[].document_index`,
   `status='complete'`; `job.complete({ usage, citations: n })`. Keep generating to the end when the client
   disconnects: the reply runs as a detached promise registered with `after()` (`deps.schedule` in route.ts, up to
   `maxDuration`); the ReadableStream only forwards its events and is not tied to `request.signal`. The 270 s stream
   timeout makes a stalled Claude call reach `job.fail` before the platform kills the function.
9. Any thrown error after step 2: `job.fail(err)` (message -> `failed`). The SQL sweep fails tutor jobs stuck
   > 15 min.

Mobile and web both call this route. `packages/core` `tutor.send` should call it instead of the RPC (see open items).

---

## 6. Claude request shape

All calls go through `workers/src/lib/claude.ts`:
- `buildParams({ route, system, messages, maxTokens?, format?, autoCache? })` ->
  `{ model, max_tokens, thinking: { type: 'adaptive' }, output_config: { effort, format? }, system, messages,
  betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }`. No `temperature`/`top_p`/prefill (400 on
  this model). No forced `tool_choice` (400 on Opus 5.5).
- `callStructured({ ..., schema })`: streams, then `assertNotRefused` (-> `RefusalError`, never retried),
  `max_tokens` -> one retry with double budget (route ceiling) -> `TruncatedOutputError`, JSON parse + zod
  `safeParse` (failure -> transient `generation_failed`). Text = concatenation of all `text` blocks (a mid-stream
  fallback continues the same text).
- Usage of every call goes to the `UsageSink` (`claude_usage` JSON log line by default); handlers put
  `sumUsage(...)` in `jobs.output.usage`.
- Structured-output schemas avoid optional/nullable fields (sentinels instead: `""`, page `0`, seconds `-1`), keep
  unions to a minimum (limits: 24 optional, 16 union params per request) and put length/count limits in
  descriptions; normalizers in `src/schemas` enforce the DB limits.

---

## 7. Model, effort and output budget per route

All routes: `claude-opus-5-5`, adaptive thinking, server-side fallback `"default"`. Change only in
`workers/src/lib/models.ts`.

| Route (`AI_ROUTES`) | Used by | Effort | max_tokens (ceiling) | Output |
|---|---|---|---|---|
| `generate` | notes, flashcards, quiz, written_test, lesson, podcast script | `medium` | per kind: notes/flashcards/quiz 32K, written_test 24K, lesson/podcast 48K (64K) | `studyOutputEnvelopeSchema` |
| `grade` | written-test grading | `medium` | 8K (16K) | `gradingOutputSchema` |
| `tutor` | tutor chat | `low` | 8K (16K) | text + citations |
| `ingestVision` | photo scans, scanned PDF pages | `low` | 32K (64K) | `pageTranscriptionSchema` |
| `ingestTopics` | topic chips | `low` | 4K (8K) | `topicExtractionSchema` |

Why: Opus 5.5 at `medium` exceeds Opus 5 at `high` on knowledge work, and every generator must share one effort
(an effort change invalidates the messages cache). Grading needs judgement but short output. The tutor is
latency-bound; transcription and topic labelling are mechanical. Raise a route only after measuring quality on
real samples.

---

## 8. Prompt caching

Cache keys are prefix matches over tools -> system -> messages, and include model, thinking/effort and the
output format. Rules applied:
1. **One generator prefix.** Every generator and the podcast script send: frozen `GENERATOR_SYSTEM` (no per-request
   text), the **same** output format (`studyOutputEnvelopeSchema`, memoised for byte-identical JSON), the same
   model/thinking/effort, then the materials as one text block per material in deterministic order
   (`created_at, id`), budgeted deterministically (`budgetSources` never depends on per-kind settings), with the
   **single cache breakpoint on the last material block**. Kind-specific instructions come after it.
2. **Serial within a batch.** Generation runs hold `generationBatchLimit` (`perKey: 1`, key = `batch_id`), so job 1
   writes the cache and jobs 2..N read it (reads refresh the TTL). TTL: 5 minutes, or 1 hour when the batch has 3+
   items (`cacheTtlForBatch`). Example: 100K tokens of material, batch of 4: 1 write (1.25x) + 3 reads (0.05x each)
   instead of 4 full reads: about 67% less input cost on the material.
3. **Fallback for the envelope.** If the API ever rejects the envelope as too complex, `generateStudyOutput` falls
   back to the per-kind schema (correct, but that batch loses the shared cache; logged as
   `envelope_schema_rejected`).
4. **Tutor.** System prompt fixed per thread (course + level); one explicit breakpoint on the last history message
   (the previous assistant turn) caches system + history; retrieved documents sit only in the newest user turn, after
   the breakpoint. No top-level `autoCache` (its breakpoint sat on the newest turn, whose documents are not replayed, so
   it paid the write premium and could never be read). Confirm with `cache_read_input_tokens` in the logs.
5. **Grading / ingest.** Small prompts; no explicit breakpoints (below or near the 512-token minimum, little reuse).
Verify with `usage.cache_read_input_tokens` in the `claude_usage` logs: a batch's 2nd job must show reads.

---

## 9. Cost controls

- Effort per route (section 7); explicit `max_tokens` per kind; one automatic retry only on truncation.
- **Material budget**: `MAX_SOURCE_CHARS = 600,000` (~150K tokens) per generation; above it, even sampling per
  material (the prompt says which material is excerpted). Chunk caps: 2,000 chunks per material; tutor retrieves 8
  chunks; grading 4.
- Generators read **extracted text** (chunks), not PDF/image blocks: images are transcribed once at ingest (vision,
  `low` effort) instead of on every generation.
- Prompt caching (section 8); serial batches.
- Embeddings: `voyage-4` at 1024 dims, batched (128 inputs / ~75K tokens per request); query embeddings only for the
  tutor and grading.
- Trigger.dev concurrency caps (`anthropic` total 20, per-user limits) keep bursts under provider rate limits.
- **Batch API: not used for learner-triggered jobs.** Learners wait for these results (minutes, not up to 24 h), and
  the Batches API rejects the server-side `fallbacks` parameter. Use it (50% off) for offline work: re-generating
  sets after a prompt-version change, re-extracting topics for all materials, evals.
- **Files API** only for PDFs over 32 MB that need vision (scanned pages); delete the file after use.
- Usage logged per call with a USD estimate (`PRICING_PER_MTOK`), summed into `jobs.output.usage`.

---

## 10. Quotas

Quotas are enforced **before** work is queued, in the RPCs, never in workers:
- `uploads` / `lecture_seconds`: `create_material` pre-checks, `finish_material_upload` charges. The worker
  re-measures recordings (`assertRecordingDuration`) and fails a material whose real length is materially longer
  than charged (`quota_exceeded`).
- `generations` (+ `podcasts`, `written_tests`): charged by `request_generation` per output.
- `tutor_messages`: charged by `send_tutor_message`, which the tutor route calls first.
- Live recording tokens: the token route refuses when `lecture_seconds` is used up and returns the remaining seconds.
- Failed jobs do **not** refund usage today (see dbChangesNeeded).

---

## 11. Status, progress and Realtime

Clients watch `jobs`, `materials`, `study_sets`, `tutor_messages`, `test_answers` (database.md section 8).
`jobs.progress/stage` drive "Building your study kit... 64%". Material progress is mirrored. Study sets go
`queued -> generating -> ready/failed`; generate jobs stay `queued` (not dispatched) until their materials settle,
so the UI should show "Waiting for your files" when `jobs.status='queued'` and any source material is processing.

---

## 12. Open items for later phases

> Phase 3 (`docs/product-logic.md`) resolves the first three items below: the `generate-plan` task and the
> re-enabled dispatch (section 5), the study-set-ready push via a `study_sets` trigger + notification outbox
> (section 7), and usage refunds for permanently failed jobs (section 4).

- `generate-plan` task (planner) has no owner yet.
- Push notification "study set ready" (`notify_study_set_ready`) is not sent by any worker yet.
- **Blocking for any client release:** `packages/core` `tutor.send` must call `POST /api/tutor` (streaming) instead of the
  RPC directly. Until then a message sent through core charges `tutor_messages` quota, leaves the assistant message
  `pending` and a queued job that the sweep fails after 15 minutes. (Orphan `tutor_reply` / `generate_plan` jobs no
  longer count toward the 20-open-jobs limit, `private.job_has_worker`.) Optionally revoke EXECUTE on
  `public.send_tutor_message` from `authenticated` and let the route call a service-role wrapper.
- Media length: audio / video is checked with ffprobe (ffmpeg build extension) and rejected over 4 h with
  `file_too_large`; when ffprobe is missing the check is skipped. Consider charging `lecture_seconds` for audio / video.
- database.md 2.11 "Dispatch" and open question 13 should point here.
