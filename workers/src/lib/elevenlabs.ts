import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { readEnv } from './env';

/** ElevenLabs (two-host podcast TTS). Workers only. */
export const ELEVENLABS_MODEL = 'eleven_v3';
export const ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128' as const;
/** text-to-dialogue is reliable up to ~2,000 characters per request (SDK docs); the podcast worker splits the script. */
export const DIALOGUE_MAX_CHARS = 2000;

export type ElevenLabsLike = Pick<ElevenLabsClient, 'textToDialogue'>;

export function createElevenLabs(env: { ELEVENLABS_API_KEY: string } = readEnv(['ELEVENLABS_API_KEY'])): ElevenLabsClient {
  return new ElevenLabsClient({ apiKey: env.ELEVENLABS_API_KEY, timeoutInSeconds: 300, maxRetries: 2 });
}
