import { podcastSettingsSchema, type Json } from '@stoodley/core';
import { sumUsage } from '../lib/claude';
import type { WorkerDeps } from '../lib/deps';
import type { ElevenLabsLike } from '../lib/elevenlabs';
import { z } from 'zod';
import { JobError, permanent } from '../lib/errors';
import type { JobHandle } from '../lib/jobs';
import { budgetSources, loadSourceMaterials } from '../lib/sources';
import { BUCKETS, downloadObject, podcastAudioPath, removeObjects, uploadObject } from '../lib/storage';
import { PROMPT_VERSION, type TaskContext } from '../prompts';
import { concatMp3 } from './mp3';
import type { PodcastLineDraft } from '../schemas';
import { generatePodcastScript } from './script';
import { resolveVoices, synthesizeDialogue, type PartStore, type SavedPart } from './tts';

export interface PodcastDeps extends Pick<WorkerDeps, 'db' | 'claude' | 'onUsage'> {
  elevenlabs: ElevenLabsLike;
  /** voice key -> ElevenLabs voice id (ELEVENLABS_VOICE_IDS). */
  voiceIds: Record<string, string>;
}

/** The script checkpoint a retry reuses (jobs.output while the job runs). */
const scriptCheckpointSchema = z.object({
  script: z.array(z.object({ speaker: z.union([z.literal(1), z.literal(2)]), text: z.string().min(1) })).min(1),
});

const partPaths = (userId: string, studySetId: string, g: number) => ({
  audio: `${userId}/${studySetId}/part-${g}.mp3`,
  meta: `${userId}/${studySetId}/part-${g}.json`,
});

/** Finished TTS groups live in podcast-audio/{user}/{set}/part-{g}.mp3 + .json (timings) until the episode is assembled. */
function storedParts(db: PodcastDeps['db'], userId: string, studySetId: string): PartStore & { paths: Set<string> } {
  const paths = new Set<string>();
  return {
    paths,
    async load(g) {
      const p = partPaths(userId, studySetId, g);
      try {
        const [audio, meta] = await Promise.all([downloadObject(db, BUCKETS.podcastAudio, p.audio), downloadObject(db, BUCKETS.podcastAudio, p.meta)]);
        const parsed = JSON.parse(meta.toString('utf8')) as Omit<SavedPart, 'audio'>;
        paths.add(p.audio).add(p.meta);
        return { audio, segments: parsed.segments, requestId: parsed.requestId };
      } catch (err) {
        if (err instanceof JobError && err.code === 'not_found') return null;
        if (err instanceof SyntaxError) return null; // half-written part: synthesize again
        throw err;
      }
    },
    async save(g, part) {
      const p = partPaths(userId, studySetId, g);
      // Audio first, metadata last: a part only counts as saved once its metadata exists.
      await uploadObject(db, BUCKETS.podcastAudio, p.audio, part.audio, 'audio/mpeg');
      await uploadObject(db, BUCKETS.podcastAudio, p.meta, Buffer.from(JSON.stringify({ segments: part.segments, requestId: part.requestId })), 'application/json');
      paths.add(p.audio).add(p.meta);
    },
  };
}

const notFound = (what: string) => permanent('not_found', `${what} no longer exists`);

/**
 * `generate_study_set` job for a podcast study set: script (Claude, shared batch cache) -> ElevenLabs
 * text-to-dialogue -> one MP3 in the podcast-audio bucket -> podcasts row + study set ready.
 * Re-runnable: the upload upserts and the script / audio_path are replaced. docs/ai-pipeline.md 5.4.
 */
export async function generatePodcastJob(deps: PodcastDeps, job: JobHandle<'generate_study_set'>): Promise<Json> {
  const { db } = deps;
  const userId = job.userId;
  const studySetId = job.input.study_set_id;

  // ---- load (the podcasts row is authoritative for settings, not the job input)
  const { data: set, error: setError } = await db
    .from('study_sets')
    .select('id, user_id, kind, title, difficulty, course_id')
    .eq('id', studySetId)
    .maybeSingle();
  if (setError) throw new Error(`load study set: ${setError.message}`);
  if (!set) throw notFound('study set');
  if (set.kind !== 'podcast') throw permanent('internal_error', `study set ${studySetId} is ${set.kind}, not podcast`);

  const { data: podcast, error: podcastError } = await db.from('podcasts').select('*').eq('study_set_id', studySetId).maybeSingle();
  if (podcastError) throw new Error(`load podcast: ${podcastError.message}`);
  if (!podcast) throw notFound('podcast');

  const settings = podcastSettingsSchema.safeParse({
    length_minutes: podcast.length_minutes,
    style: podcast.style,
    focus_topics: podcast.focus_topics,
  });
  if (!settings.success) throw permanent('invalid_settings', `bad podcast settings: ${settings.error.message.slice(0, 300)}`);

  const [{ data: course }, { data: profile }, { data: links, error: linksError }] = await Promise.all([
    db.from('courses').select('name').eq('id', set.course_id).maybeSingle(),
    db.from('profiles').select('study_level').eq('id', set.user_id).maybeSingle(),
    db.from('study_set_materials').select('material_id').eq('study_set_id', studySetId),
  ]);
  if (linksError) throw new Error(`load study set materials: ${linksError.message}`);

  let batchSize = 1;
  if (job.row.batch_id) {
    const { count } = await db.from('jobs').select('id', { count: 'exact', head: true }).eq('batch_id', job.row.batch_id);
    batchSize = Math.max(1, count ?? 1);
  }

  // Fail on a missing voice before spending any tokens.
  const voices = resolveVoices(deps.voiceIds, podcast.host1_voice, podcast.host2_voice);

  const sources = budgetSources(await loadSourceMaterials(db, { userId, materialIds: (links ?? []).map((l) => l.material_id) }));
  const ctx: TaskContext = {
    title: set.title,
    difficulty: set.difficulty ?? 'medium',
    courseName: course?.name ?? 'Course',
    studyLevel: profile?.study_level ?? null,
    existingTopics: [],
  };

  // ---- 1. script (progress 10 -> 35)
  await job.progress(10, 'Writing the script', { force: true });
  const expectedChars = settings.data.length_minutes * 150 * 6.5;
  const reused = job.row.attempts > 1 ? scriptCheckpointSchema.safeParse(job.row.output) : null;
  const script = reused?.success
    ? { lines: reused.data.script as PodcastLineDraft[], generation: { usage: [] } }
    : await generatePodcastScript(
    {
      sources,
      ctx,
      settings: { ...settings.data, focus_topics: settings.data.focus_topics ?? [] },
      host1Voice: podcast.host1_voice,
      host2Voice: podcast.host2_voice,
      batchSize,
    },
    {
      client: deps.claude,
      onUsage: deps.onUsage,
      meta: { jobId: job.id },
      onOutputChars: (chars) => {
        void job.progress(10 + 25 * Math.min(1, chars / expectedChars), 'Writing the script').catch(() => undefined);
      },
    },
  );
  // Keep the script: a transient TTS / upload failure must not pay Claude for a new one.
  if (!reused?.success) await job.checkpoint({ script: script.lines.map((l) => ({ speaker: l.speaker, text: l.text })) });
  await job.progress(35, 'Script ready', { force: true });

  // ---- 2. TTS (progress 40 -> 90)
  await job.progress(40, 'Recording the hosts', { force: true });
  const parts = storedParts(db, userId, studySetId);
  let tts: Awaited<ReturnType<typeof synthesizeDialogue>>;
  try {
    tts = await synthesizeDialogue({
      partStore: parts,
      elevenlabs: deps.elevenlabs,
      lines: script.lines,
      voices,
      onProgress: (done, total) => job.progress(40 + (50 * done) / total, 'Recording the hosts'),
    });
  } catch (err) {
    // A permanent failure ends the job: do not leave its saved parts behind. Transient ones keep them for the retry.
    if (err instanceof JobError && !err.retryable) await removeObjects(db, BUCKETS.podcastAudio, [...parts.paths]).catch(() => undefined);
    throw err;
  }

  // ---- 3. MP3 + 4. upload
  const mp3 = concatMp3(tts.parts);
  const audioPath = podcastAudioPath(userId, studySetId);
  await uploadObject(db, BUCKETS.podcastAudio, audioPath, mp3, 'audio/mpeg');
  await removeObjects(db, BUCKETS.podcastAudio, [...parts.paths]).catch(() => undefined); // parts are no longer needed
  await job.progress(95, 'Saving the episode', { force: true });

  // ---- 5. rows (0 rows updated = the learner deleted the podcast mid-run)
  const durationSeconds = Math.round(tts.durationSeconds);
  const { data: updated, error: updateError } = await db
    .from('podcasts')
    .update({
      script: script.lines.map((l, i) => ({ speaker: l.speaker, text: l.text, start_seconds: tts.startSeconds[i] ?? 0 })),
      audio_path: audioPath,
      duration_seconds: durationSeconds,
    })
    .eq('study_set_id', studySetId)
    .select('study_set_id');
  if (updateError) {
    if (updateError.code === '23503') throw notFound('podcast');
    throw new Error(`update podcast: ${updateError.message}`);
  }
  if (!updated || updated.length === 0) {
    await removeObjects(db, BUCKETS.podcastAudio, [audioPath, ...parts.paths]).catch(() => undefined);
    throw notFound('podcast');
  }

  const { error: readyError } = await db.from('study_sets').update({ status: 'ready', item_count: 0, error: null }).eq('id', studySetId);
  if (readyError) throw new Error(`update study set: ${readyError.message}`);

  return {
    duration_seconds: durationSeconds,
    lines: script.lines.length,
    usage: sumUsage(script.generation.usage),
    tts_chars: tts.ttsChars,
    prompt_version: PROMPT_VERSION,
  };
}
