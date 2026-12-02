import { ffmpeg } from '@trigger.dev/build/extensions/core';
import { defineConfig } from '@trigger.dev/sdk';

/**
 * Trigger.dev v4 project config for the Stoodley workers.
 * Tasks live in src/trigger/** (one file per task). Shared code is in src/lib/**.
 * TRIGGER_PROJECT_REF comes from workers/.env.local (dev) or the CI environment (deploy).
 */
export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? 'proj_stoodley_placeholder',
  dirs: ['./src/trigger'],
  runtime: 'node',
  logLevel: 'info',
  // Longest job: a 500 MB lecture video (download URL handed to Deepgram, then chunk + embed).
  maxDuration: 3600,
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 3,
      factor: 2,
      minTimeoutInMs: 5_000,
      maxTimeoutInMs: 60_000,
      randomize: true,
    },
  },
  build: {
    // sharp ships native binaries; install it in the deploy image instead of bundling it.
    external: ['sharp'],
    // ffprobe checks the media duration before Deepgram is paid (src/transcription).
    extensions: [ffmpeg()],
  },
});
