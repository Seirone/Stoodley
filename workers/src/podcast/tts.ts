import { DIALOGUE_MAX_CHARS, ELEVENLABS_MODEL, ELEVENLABS_OUTPUT_FORMAT, type ElevenLabsLike } from '../lib/elevenlabs';
import { JobError, permanent, statusOf, transient } from '../lib/errors';
import { elevenLabsVoiceId } from '../lib/voices';
import type { PodcastLineDraft } from '../schemas';

/** One text-to-dialogue input: a whole script line, or one sentence-boundary piece of an over-long line. */
export interface DialoguePiece {
  lineIndex: number;
  /** First piece of its line: its start time is the line's start_seconds. */
  first: boolean;
  speaker: 1 | 2;
  text: string;
}

/** Split text at sentence boundaries into chunks of at most `max` characters (words as a last resort). */
export function splitLongText(text: string, max = DIALOGUE_MAX_CHARS): string[] {
  const sentences = text.match(/[^.!?]+(?:[.!?]+["')\]]*)?\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  const atoms: string[] = [];
  for (const s of sentences) {
    if (s.length <= max) {
      atoms.push(s);
      continue;
    }
    let cur = '';
    for (const word of s.split(/\s+/)) {
      if (word.length > max) {
        if (cur) atoms.push(cur);
        cur = '';
        for (let i = 0; i < word.length; i += max) atoms.push(word.slice(i, i + max));
      } else if (cur && cur.length + 1 + word.length > max) {
        atoms.push(cur);
        cur = word;
      } else {
        cur = cur ? `${cur} ${word}` : word;
      }
    }
    if (cur) atoms.push(cur);
  }
  const out: string[] = [];
  for (const a of atoms) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + a.length <= max) out[out.length - 1] = `${last} ${a}`;
    else out.push(a);
  }
  return out;
}

/** Script lines -> pieces (lines over the limit are split into same-speaker pieces). */
export function toPieces(lines: PodcastLineDraft[], max = DIALOGUE_MAX_CHARS): DialoguePiece[] {
  return lines.flatMap((line, lineIndex) => {
    const texts = line.text.length <= max ? [line.text] : splitLongText(line.text, max);
    return texts.map((text, i) => ({ lineIndex, first: i === 0, speaker: line.speaker, text }));
  });
}

/** Pack consecutive pieces into groups of at most `max` characters; a piece is never split. */
export function groupPieces(pieces: DialoguePiece[], max = DIALOGUE_MAX_CHARS): DialoguePiece[][] {
  const groups: DialoguePiece[][] = [];
  let current: DialoguePiece[] = [];
  let size = 0;
  for (const p of pieces) {
    if (current.length > 0 && size + p.text.length > max) {
      groups.push(current);
      current = [];
      size = 0;
    }
    current.push(p);
    size += p.text.length;
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

/** ElevenLabs 400/401/403/422 (and other 4xx) are permanent; 408/429/5xx and network errors transient. */
export function classifyTtsError(err: unknown): Error {
  if (err instanceof JobError) return err;
  const status = statusOf(err);
  const message = `elevenlabs${status ? ` ${status}` : ''}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 500);
  if (status === undefined || status === 408 || status === 429 || status >= 500) return transient('tts_failed', message, err);
  return permanent('tts_failed', message, err);
}

/** Resolve both host voices up front (so a missing voice fails before any tokens are spent). */
export function resolveVoices(voiceIds: Record<string, string>, host1: string, host2: string): { 1: string; 2: string } {
  try {
    return { 1: elevenLabsVoiceId(voiceIds, host1, 1), 2: elevenLabsVoiceId(voiceIds, host2, 2) };
  } catch (err) {
    throw permanent('tts_failed', err instanceof Error ? err.message : 'voice not configured', err);
  }
}

export interface SynthesisResult {
  /** Same length as the script lines. */
  startSeconds: number[];
  durationSeconds: number;
  parts: Buffer[];
  ttsChars: number;
}

/** One finished TTS group, kept in storage so a retry does not pay ElevenLabs for it again (F6). */
export interface SavedPart {
  audio: Buffer;
  segments: { dialogueInputIndex: number; startTimeSeconds: number; endTimeSeconds: number }[];
  requestId: string | null;
}

export interface PartStore {
  load(group: number): Promise<SavedPart | null>;
  save(group: number, part: SavedPart): Promise<void>;
}

export interface SynthesizeArgs {
  elevenlabs: ElevenLabsLike;
  lines: PodcastLineDraft[];
  /** ElevenLabs voice id per host slot. */
  voices: { 1: string; 2: string };
  onProgress?: (done: number, total: number) => Promise<void> | void;
  /** Per-group persistence: groups that load are not synthesized (and not billed) again. */
  partStore?: PartStore;
}

/** Step 2: one text-to-dialogue request per group, in order, chained with previousRequestIds. */
export async function synthesizeDialogue(args: SynthesizeArgs): Promise<SynthesisResult> {
  const groups = groupPieces(toPieces(args.lines));
  const startSeconds: number[] = new Array<number>(args.lines.length).fill(0);
  const parts: Buffer[] = [];
  const requestIds: string[] = [];
  let offset = 0;
  let ttsChars = 0;

  for (const [g, group] of groups.entries()) {
    let saved = (await args.partStore?.load(g)) ?? null;
    if (!saved) {
      try {
        const res = await args.elevenlabs.textToDialogue
          .convertWithTimestamps({
            inputs: group.map((p) => ({ text: p.text, voiceId: args.voices[p.speaker] })),
            modelId: ELEVENLABS_MODEL,
            outputFormat: ELEVENLABS_OUTPUT_FORMAT,
            ...(requestIds.length > 0 ? { previousRequestIds: requestIds.slice(-3) } : {}),
          })
          .withRawResponse();
        saved = {
          audio: Buffer.from(res.data.audioBase64, 'base64'),
          segments: res.data.voiceSegments ?? [],
          requestId: res.rawResponse.headers.get('request-id'),
        };
      } catch (err) {
        throw classifyTtsError(err);
      }
      if (saved.audio.length === 0) throw transient('tts_failed', 'elevenlabs returned empty audio');
      await args.partStore?.save(g, saved);
    }
    const { audio, segments, requestId } = saved;
    if (requestId) requestIds.push(requestId);
    parts.push(audio);

    for (const [i, piece] of group.entries()) {
      if (!piece.first) continue;
      const seg = segments.find((s) => s.dialogueInputIndex === i);
      startSeconds[piece.lineIndex] = Math.round((offset + (seg?.startTimeSeconds ?? 0)) * 100) / 100;
    }
    offset += segments.reduce((m, s) => Math.max(m, s.endTimeSeconds), 0);
    ttsChars += group.reduce((n, p) => n + p.text.length, 0);
    await args.onProgress?.(g + 1, groups.length);
  }
  return { startSeconds, durationSeconds: offset, parts, ttsChars };
}
