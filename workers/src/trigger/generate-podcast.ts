import { task } from '@trigger.dev/sdk';
import { TASK_IDS } from '../lib/contracts';
import { adminDb, workerDeps } from '../lib/deps';
import { createElevenLabs } from '../lib/elevenlabs';
import { permanent } from '../lib/errors';
import { EnvError, readEnv } from '../lib/env';
import { jobPayloadSchema, type JobPayload } from '../lib/jobs';
import { TASK_CONCURRENCY, TASK_MACHINES } from '../lib/trigger/limits';
import { onJobFailureWith, runJob } from '../lib/trigger/run-job';
import { generatePodcastJob } from '../podcast/generate-podcast';

/** Created lazily inside the handler: a missing ElevenLabs key / voice map is a permanent tts_failed, not a crash. */
function ttsDeps() {
  try {
    return { elevenlabs: createElevenLabs(), voiceIds: readEnv(['ELEVENLABS_VOICE_IDS']).ELEVENLABS_VOICE_IDS };
  } catch (err) {
    if (err instanceof EnvError) throw permanent('tts_failed', err.message, err);
    throw err;
  }
}

export const generatePodcast = task({
  id: TASK_IDS.generatePodcast,
  concurrency: TASK_CONCURRENCY.generate,
  machine: TASK_MACHINES.generatePodcast,
  onFailure: onJobFailureWith(adminDb),
  run: (payload: JobPayload, { ctx }) =>
    runJob({ kind: 'generate_study_set', jobId: jobPayloadSchema.parse(payload).jobId, ctx, db: workerDeps().db }, (job) =>
      generatePodcastJob({ ...workerDeps(), ...ttsDeps() }, job),
    ),
});
