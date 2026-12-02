import { DeepgramClient } from '@deepgram/sdk';
import { readEnv } from './env';

/**
 * Deepgram client factory (speech to text). Used by the transcription worker (prerecorded, via a signed
 * Storage URL) and by the apps/web route that mints short-lived tokens for live lecture streaming.
 * ElevenLabs lives in ./elevenlabs.ts so apps/web never bundles it.
 */
export const DEEPGRAM_MODEL = 'nova-3';

export type DeepgramLike = Pick<DeepgramClient, 'listen' | 'auth'>;

export function createDeepgram(env: { DEEPGRAM_API_KEY: string } = readEnv(['DEEPGRAM_API_KEY'])): DeepgramClient {
  // Prerecorded requests for long lectures can take minutes: generous timeout, SDK retries on 5xx/429.
  return new DeepgramClient({ apiKey: env.DEEPGRAM_API_KEY, timeoutInSeconds: 900, maxRetries: 2 });
}

/** Live streaming token lifetime. The client must open its WebSocket within this window. */
export const DEEPGRAM_TOKEN_TTL_SECONDS = 30;
