/**
 * Podcast voices. Profiles and podcasts store a voice KEY (`^[a-z0-9_]{1,32}$`, default 'sam' / 'jo');
 * the ElevenLabs voice id for each key comes from ELEVENLABS_VOICE_IDS (JSON) so ids never live in the DB
 * or the app. Add a voice: add it here and to ELEVENLABS_VOICE_IDS in every environment.
 */
export interface VoiceInfo {
  key: string;
  /** Name the hosts use on air and the transcript shows. */
  name: string;
  /** Persona used in the script prompt (design: "Warm · explains" / "Bright · asks"). */
  persona: string;
}

export const VOICES: Record<string, VoiceInfo> = {
  sam: { key: 'sam', name: 'Sam', persona: 'warm; explains ideas clearly' },
  jo: { key: 'jo', name: 'Jo', persona: 'bright and curious; asks the questions a learner would ask' },
};

export const DEFAULT_HOST1 = 'sam';
export const DEFAULT_HOST2 = 'jo';

/** Voice info for a key; unknown keys fall back to the default for that host slot. */
export function voiceInfo(key: string | null | undefined, slot: 1 | 2): VoiceInfo {
  const found = key ? VOICES[key] : undefined;
  return found ?? VOICES[slot === 1 ? DEFAULT_HOST1 : DEFAULT_HOST2]!;
}

/** ElevenLabs voice id for a key, from the env map. Throws when not configured. */
export function elevenLabsVoiceId(voiceIds: Record<string, string>, key: string, slot: 1 | 2): string {
  const id = voiceIds[key] ?? voiceIds[slot === 1 ? DEFAULT_HOST1 : DEFAULT_HOST2];
  if (!id) throw new Error(`ELEVENLABS_VOICE_IDS has no voice for "${key}"`);
  return id;
}
