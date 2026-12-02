import { describe, expect, it } from 'vitest';
import { flashcardsInstructions, PROMPT_VERSION, type TaskContext } from '../prompts';
import { generateStudyOutput } from '../lib/generation';
import { JobError } from '../lib/errors';
import { claimJob } from '../lib/jobs';
import { budgetSources, loadSourceMaterials } from '../lib/sources';
import { claudeJson, createTestDeps, FAKE_MP3_FRAME, FakeElevenLabs, seedCourse, seedJob, type TestDeps } from '../lib/testing';
import { generatePodcastJob, type PodcastDeps } from './generate-podcast';
import { concatMp3, stripId3 } from './mp3';
import { classifyTtsError, groupPieces, splitLongText, synthesizeDialogue, toPieces } from './tts';

const VOICE_IDS = { sam: 'voice-sam', jo: 'voice-jo' };

/** A line of about `words` words, ending in a sentence. */
const sentence = (n: number, words = 40) => `${Array.from({ length: words - 1 }, (_, i) => `word${n}x${i}`).join(' ')} end${n}.`;

function script(lineCount = 20, words = 40) {
  return {
    kind: 'podcast',
    title: 'Cellular Respiration, Explained',
    lines: Array.from({ length: lineCount }, (_, i) => ({ speaker: (i % 2) + 1, text: sentence(i, words) })),
  };
}

async function setup(opts: { kind?: string; length?: number; batchSize?: number } = {}) {
  const deps: TestDeps = createTestDeps();
  const seeded = seedCourse(deps.fakes.db);
  const batchId = opts.batchSize ? crypto.randomUUID() : undefined;
  const [set] = deps.fakes.db.seed('study_sets', {
    user_id: seeded.userId,
    course_id: seeded.courseId,
    kind: opts.kind ?? 'podcast',
    status: 'queued',
    title: 'Respiration podcast',
    difficulty: 'medium',
    settings: {},
    item_count: 0,
  });
  const studySetId = String(set!.id);
  deps.fakes.db.seed('podcasts', {
    study_set_id: studySetId,
    user_id: seeded.userId,
    host1_voice: 'sam',
    host2_voice: 'jo',
    length_minutes: opts.length ?? 5,
    style: 'deep_dive',
    focus_topics: ['Krebs cycle'],
    script: null,
    audio_path: null,
    duration_seconds: null,
  });
  for (const materialId of [seeded.pdfId, seeded.recordingId]) {
    deps.fakes.db.seed('study_set_materials', { study_set_id: studySetId, material_id: materialId, user_id: seeded.userId });
  }
  const input = { study_set_id: studySetId, kind: 'podcast', material_ids: [seeded.pdfId, seeded.recordingId], settings: { length_minutes: 99 } };
  const jobId = seedJob(deps.fakes.db, { userId: seeded.userId, kind: 'generate_study_set', input, courseId: seeded.courseId, studySetId, batchId });
  if (batchId) {
    for (let i = 1; i < opts.batchSize!; i++) seedJob(deps.fakes.db, { userId: seeded.userId, kind: 'generate_study_set', input: { ...input, kind: 'notes' }, batchId });
  }
  const claim = await claimJob(deps.db, jobId, 'generate_study_set');
  if (claim.status !== 'claimed') throw new Error('job not claimed');
  const podcastDeps = (over: Partial<PodcastDeps> = {}): PodcastDeps => ({
    ...deps,
    elevenlabs: deps.fakes.elevenlabs.asClient(),
    voiceIds: VOICE_IDS,
    ...over,
  });
  return { deps, seeded, studySetId, job: claim.job, podcastDeps };
}

const podcastRow = (t: TestDeps, id: string) => t.fakes.db.rows('podcasts').find((r) => r.study_set_id === id)!;

/** An ElevenLabs stand-in whose request rejects with an HTTP-shaped error. */
function failingElevenLabs(status: number): PodcastDeps['elevenlabs'] {
  return {
    textToDialogue: {
      convertWithTimestamps: () => {
        const p = Promise.reject(Object.assign(new Error(`status ${status}`), { statusCode: status })) as Promise<never> & { withRawResponse: () => Promise<never> };
        p.withRawResponse = () => p;
        p.catch(() => undefined);
        return p;
      },
    },
  } as unknown as PodcastDeps['elevenlabs'];
}

describe('generatePodcastJob', () => {
  it('writes the script, uploads one MP3 and marks the study set ready', async () => {
    const { deps, seeded, studySetId, job, podcastDeps } = await setup();
    deps.fakes.claude.reply(claudeJson({ result: script() }));
    const out = (await generatePodcastJob(podcastDeps(), job)) as Record<string, unknown>;

    const calls = deps.fakes.elevenlabs.calls;
    expect(calls.length).toBeGreaterThan(1);
    // every request <= 2000 chars, never splits a line, uses the voice map for the right slots
    const sent = calls.flatMap((c) => c.inputs);
    expect(sent).toHaveLength(20);
    for (const c of calls) {
      expect(c.inputs.reduce((n, i) => n + i.text.length, 0)).toBeLessThanOrEqual(2000);
      expect(c.modelId).toBe('eleven_v3');
      expect(c.outputFormat).toBe('mp3_44100_128');
    }
    expect(sent.map((i) => i.voiceId)).toEqual(sent.map((_, i) => (i % 2 === 0 ? 'voice-sam' : 'voice-jo')));

    // upload
    const path = `${seeded.userId}/${studySetId}.mp3`;
    const stored = deps.fakes.db.storage.get('podcast-audio', path);
    expect(stored?.contentType).toBe('audio/mpeg');
    expect(stored?.data.equals(Buffer.concat(calls.flatMap((c) => c.inputs.map(() => FAKE_MP3_FRAME))))).toBe(true);

    // podcasts row
    const row = podcastRow(deps, studySetId);
    const lines = row.script as { speaker: number; text: string; start_seconds: number }[];
    expect(lines).toHaveLength(20);
    expect(lines[0]).toMatchObject({ speaker: 1, start_seconds: 0 });
    expect(lines[1]!.speaker).toBe(2);
    expect(Object.keys(lines[0]!).sort()).toEqual(['speaker', 'start_seconds', 'text']);
    expect(row.audio_path).toBe(path);
    expect(row.host1_voice).toBe('sam');
    const totalChars = lines.reduce((n, l) => n + l.text.length, 0);
    expect(row.duration_seconds).toBe(Math.round(totalChars / 15));

    // study set + job output
    const set = deps.fakes.db.rows('study_sets').find((r) => r.id === studySetId)!;
    expect(set).toMatchObject({ status: 'ready', item_count: 0, error: null, title: 'Respiration podcast' });
    expect(out).toMatchObject({ lines: 20, tts_chars: totalChars, prompt_version: PROMPT_VERSION });
    expect(out.duration_seconds).toBe(row.duration_seconds);
    expect(out.usage).toBeTruthy();

    // authoritative settings come from the podcasts row, not job.input.settings (length_minutes: 99)
    const text = (deps.fakes.claude.requests[0]!.messages[0]!.content as { text: string }[]).at(-1)!.text;
    expect(text).toContain('5 minutes');
    expect(text).toContain('Krebs cycle');
    expect(text).toContain('Sam');
  });

  it('offsets start_seconds by the audio of the previous groups and chains previousRequestIds', async () => {
    const { deps, studySetId, job, podcastDeps } = await setup();
    deps.fakes.claude.reply(claudeJson({ result: script() }));
    await generatePodcastJob(podcastDeps(), job);

    const calls = deps.fakes.elevenlabs.calls;
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(calls[0]!.previousRequestIds).toBeUndefined();
    expect(calls[1]!.previousRequestIds).toEqual(['el-req-1']);
    expect(calls[2]!.previousRequestIds).toEqual(['el-req-1', 'el-req-2']);
    if (calls.length > 3) expect(calls[3]!.previousRequestIds).toEqual(['el-req-1', 'el-req-2', 'el-req-3']);
    if (calls.length > 4) expect(calls[4]!.previousRequestIds).toEqual(['el-req-2', 'el-req-3', 'el-req-4']);

    const lines = podcastRow(deps, studySetId).script as { text: string; start_seconds: number }[];
    // each line starts after all the text before it (15 chars per second in the fake)
    let chars = 0;
    for (const l of lines) {
      expect(l.start_seconds).toBeCloseTo(chars / 15, 1);
      chars += l.text.length;
    }
    // the first line of the second group starts at the end of the first group's audio
    const firstGroup = calls[0]!.inputs.length;
    expect(lines[firstGroup]!.start_seconds).toBeGreaterThan(0);
    expect(lines[firstGroup]!.start_seconds).toBeCloseTo(calls[0]!.inputs.reduce((n, i) => n + i.text.length, 0) / 15, 1);
  });

  it('splits a single line over 2000 characters at sentence boundaries into same-speaker pieces', async () => {
    // toPodcastLines caps a line at 1500 characters, so exercise the TTS step directly.
    const fake = new FakeElevenLabs();
    const long = Array.from({ length: 30 }, (_, i) => sentence(100 + i, 12)).join(' ');
    expect(long.length).toBeGreaterThan(2000);
    const lines = [
      { speaker: 1 as const, text: sentence(1) },
      { speaker: 2 as const, text: long },
      { speaker: 1 as const, text: sentence(2) },
    ];
    const res = await synthesizeDialogue({ elevenlabs: fake.asClient(), lines, voices: { 1: 'v1', 2: 'v2' } });

    for (const c of fake.calls) expect(c.inputs.reduce((n, i) => n + i.text.length, 0)).toBeLessThanOrEqual(2000);
    const sent = fake.calls.flatMap((c) => c.inputs);
    const longPieces = sent.filter((i) => i.voiceId === 'v2');
    expect(longPieces.length).toBeGreaterThan(1);
    for (const p of longPieces) expect(p.text.endsWith('.')).toBe(true);
    expect(longPieces.map((p) => p.text).join(' ')).toBe(long);
    // one start time per script line; the long line starts at its first piece, the next line after all of it
    expect(res.startSeconds).toHaveLength(3);
    expect(res.startSeconds[1]).toBeGreaterThan(res.startSeconds[0]!);
    expect(res.startSeconds[2]).toBeCloseTo((lines[0]!.text.length + long.length) / 15, 0);
    expect(res.ttsChars).toBe(sent.reduce((n, i) => n + i.text.length, 0));
  });

  it('is re-runnable: the audio is overwritten and the script replaced', async () => {
    const { deps, seeded, studySetId, job, podcastDeps } = await setup();
    deps.fakes.claude.reply(claudeJson({ result: script() }), claudeJson({ result: script(18, 45) }));
    await generatePodcastJob(podcastDeps(), job);
    await generatePodcastJob(podcastDeps(), job);
    expect(deps.fakes.db.rows('podcasts').filter((r) => r.study_set_id === studySetId)).toHaveLength(1);
    expect((podcastRow(deps, studySetId).script as unknown[]).length).toBe(18);
    expect(deps.fakes.db.storage.get('podcast-audio', `${seeded.userId}/${studySetId}.mp3`)).toBeDefined();
  });

  it('a retry reuses the script and the finished TTS groups instead of paying Claude and ElevenLabs again (F6)', async () => {
    const t = await setup();
    t.deps.fakes.claude.reply(claudeJson({ result: script() }));
    // The second ElevenLabs request of the first attempt fails with a 429.
    const fake = t.deps.fakes.elevenlabs;
    let n = 0;
    const flaky = {
      textToDialogue: {
        convertWithTimestamps: (req: Parameters<typeof fake.textToDialogue.convertWithTimestamps>[0]) => {
          if (++n === 2) return failingElevenLabs(429).textToDialogue.convertWithTimestamps(req as never);
          return fake.textToDialogue.convertWithTimestamps(req);
        },
      },
    } as unknown as PodcastDeps['elevenlabs'];
    const err = (await generatePodcastJob(t.podcastDeps({ elevenlabs: flaky }), t.job).catch((e: unknown) => e)) as JobError;
    expect(err.retryable).toBe(true);
    expect(fake.calls).toHaveLength(1);
    expect(t.deps.fakes.db.storage.bucket('podcast-audio').size).toBe(2); // part-0 mp3 + timings

    // Trigger.dev retries: claim again (attempts = 2). No Claude reply is queued, so a new script would throw.
    const claim = await claimJob(t.deps.db, t.job.id, 'generate_study_set');
    if (claim.status !== 'claimed') throw new Error('not claimed');
    await generatePodcastJob(t.podcastDeps(), claim.job);
    expect(t.deps.fakes.claude.requests).toHaveLength(1);
    const groups = groupPieces(toPieces(script().lines.map((l) => ({ speaker: l.speaker as 1 | 2, text: l.text }))));
    expect(fake.calls).toHaveLength(groups.length); // group 0 once, the rest on the retry
    const bucket = t.deps.fakes.db.storage.bucket('podcast-audio');
    expect([...bucket.keys()]).toEqual([`${t.seeded.userId}/${t.studySetId}.mp3`]); // parts removed
    const row = podcastRow(t.deps, t.studySetId);
    expect((row.script as { start_seconds: number }[])[5]!.start_seconds).toBeGreaterThan(0);
  });

  it('rejects a script that is far too short with a transient generation_failed, before any TTS', async () => {
    const { deps, job, podcastDeps } = await setup(); // 5 min = 750 words: 450..1050 accepted
    deps.fakes.claude.reply(claudeJson({ result: script(5, 20) })); // 100 words
    const err = (await generatePodcastJob(podcastDeps(), job).catch((e: unknown) => e)) as JobError;
    expect([err.code, err.retryable]).toEqual(['generation_failed', true]);
    expect(deps.fakes.elevenlabs.calls).toHaveLength(0);
  });

  it('accepts the 60% and 140% edges and rejects just outside', async () => {
    const ok = async (words: number) => {
      const { deps, job, podcastDeps } = await setup();
      deps.fakes.claude.reply(claudeJson({ result: script(10, words / 10) }));
      return generatePodcastJob(podcastDeps(), job).then(
        () => 'ok',
        (e: unknown) => (e as JobError).code,
      );
    };
    expect(await ok(440)).toBe('generation_failed'); // < 450
    expect(await ok(460)).toBe('ok');
    expect(await ok(1040)).toBe('ok');
    expect(await ok(1100)).toBe('generation_failed'); // > 1050
  });

  it('classifies ElevenLabs 400/401/403/422 as permanent and 429/5xx as transient tts_failed', () => {
    for (const status of [400, 401, 403, 422]) {
      const e = classifyTtsError(Object.assign(new Error('x'), { statusCode: status })) as JobError;
      expect([e.code, e.retryable]).toEqual(['tts_failed', false]);
    }
    for (const status of [429, 500, 503]) {
      const e = classifyTtsError(Object.assign(new Error('x'), { statusCode: status })) as JobError;
      expect([e.code, e.retryable]).toEqual(['tts_failed', true]);
    }
    expect((classifyTtsError(new TypeError('fetch failed')) as JobError).retryable).toBe(true);
  });

  it('maps an ElevenLabs 422 to a permanent and a 429 to a transient failure of the job', async () => {
    const a = await setup();
    a.deps.fakes.claude.reply(claudeJson({ result: script() }));
    const permanentErr = (await generatePodcastJob(a.podcastDeps({ elevenlabs: failingElevenLabs(422) }), a.job).catch((e: unknown) => e)) as JobError;
    expect([permanentErr.code, permanentErr.retryable]).toEqual(['tts_failed', false]);

    const b = await setup();
    b.deps.fakes.claude.reply(claudeJson({ result: script() }));
    const transientErr = (await generatePodcastJob(b.podcastDeps({ elevenlabs: failingElevenLabs(429) }), b.job).catch((e: unknown) => e)) as JobError;
    expect([transientErr.code, transientErr.retryable]).toEqual(['tts_failed', true]);
    // nothing was uploaded or marked ready
    expect(b.deps.fakes.db.storage.bucket('podcast-audio').size).toBe(0);
    expect(b.deps.fakes.db.rows('study_sets')[0]!.status).not.toBe('ready');
  });

  it('fails permanently with tts_failed, before calling Claude, when the voice map has no usable voice', async () => {
    const { deps, job, podcastDeps } = await setup();
    const err = (await generatePodcastJob(podcastDeps({ voiceIds: {} }), job).catch((e: unknown) => e)) as JobError;
    expect([err.code, err.retryable]).toEqual(['tts_failed', false]);
    expect(deps.fakes.claude.requests).toHaveLength(0);
    expect(deps.fakes.elevenlabs.calls).toHaveLength(0);
  });

  it('fails permanently when the study set is not a podcast or is gone', async () => {
    const wrong = await setup({ kind: 'notes' });
    const e1 = (await generatePodcastJob(wrong.podcastDeps(), wrong.job).catch((e: unknown) => e)) as JobError;
    expect([e1.code, e1.retryable]).toEqual(['internal_error', false]);

    const gone = await setup();
    gone.deps.fakes.db.tables.study_sets = [];
    const e2 = (await generatePodcastJob(gone.podcastDeps(), gone.job).catch((e: unknown) => e)) as JobError;
    expect([e2.code, e2.retryable]).toEqual(['not_found', false]);
  });

  it('treats a podcast deleted mid-run as not_found and removes the orphaned audio', async () => {
    const { deps, studySetId, job, podcastDeps } = await setup();
    deps.fakes.claude.reply(claudeJson({ result: script() }));
    const eleven = deps.fakes.elevenlabs;
    const orig = eleven.textToDialogue.convertWithTimestamps;
    eleven.textToDialogue.convertWithTimestamps = (req) => {
      deps.fakes.db.tables.podcasts = []; // learner deletes the set while TTS runs
      return orig(req);
    };
    const err = (await generatePodcastJob(podcastDeps(), job).catch((e: unknown) => e)) as JobError;
    expect([err.code, err.retryable]).toEqual(['not_found', false]);
    expect(deps.fakes.db.storage.bucket('podcast-audio').size).toBe(0);
    expect(studySetId).toBeTruthy();
  });

  it('sends the same system, output_config, model and material blocks as a generator request (shared cache prefix)', async () => {
    const { deps, seeded, job, podcastDeps } = await setup({ batchSize: 3 });
    deps.fakes.claude.reply(claudeJson({ result: script() }), claudeJson({ result: { kind: 'flashcards', cards: [{ front: 'Q', back: 'A', explanation: '', memory_tip: '', topic: 'Glycolysis' }] } }));
    await generatePodcastJob(podcastDeps(), job);

    const sources = budgetSources(await loadSourceMaterials(deps.db, { userId: seeded.userId, materialIds: [seeded.pdfId, seeded.recordingId] }));
    const ctx: TaskContext = { title: 'x', difficulty: 'medium', courseName: 'Biology 101', studyLevel: 'college', existingTopics: [] };
    await generateStudyOutput({ kind: 'flashcards', sources, instructions: flashcardsInstructions(ctx, { count: 20 }), batchSize: 3 }, { client: deps.claude, onUsage: deps.onUsage });

    const [podcastReq, flashReq] = deps.fakes.claude.requests;
    expect(podcastReq!.system).toEqual(flashReq!.system);
    expect(JSON.stringify(podcastReq!.output_config)).toBe(JSON.stringify(flashReq!.output_config));
    expect(podcastReq!.model).toBe(flashReq!.model);
    expect(podcastReq!.thinking).toEqual(flashReq!.thinking);
    const a = podcastReq!.messages[0]!.content as { cache_control?: unknown }[];
    const b = flashReq!.messages[0]!.content as { cache_control?: unknown }[];
    expect(a.slice(0, -1)).toEqual(b.slice(0, -1)); // materials incl. the breakpoint (1h TTL: batch of 3)
    expect(a.at(-2)?.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });
    expect(a.at(-1)).not.toEqual(b.at(-1)); // only the instructions differ
  });
});

describe('tts grouping', () => {
  it('packs lines into groups of at most 2000 characters without splitting a line', () => {
    const lines = Array.from({ length: 10 }, (_, i) => ({ speaker: ((i % 2) + 1) as 1 | 2, text: 'a'.repeat(600) }));
    const groups = groupPieces(toPieces(lines));
    expect(groups.map((g) => g.length)).toEqual([3, 3, 3, 1]);
    for (const g of groups) expect(g.reduce((n, p) => n + p.text.length, 0)).toBeLessThanOrEqual(2000);
  });

  it('splits over-long text at sentence boundaries, then at words', () => {
    const text = Array.from({ length: 50 }, (_, i) => `Sentence number ${i} is short.`).join(' ');
    const parts = splitLongText(text, 300);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(300);
      expect(p.endsWith('.')).toBe(true);
    }
    expect(parts.join(' ')).toBe(text);
    const noStops = Array.from({ length: 200 }, (_, i) => `w${i}`).join(' ');
    for (const p of splitLongText(noStops, 100)) expect(p.length).toBeLessThanOrEqual(100);
  });
});

describe('mp3', () => {
  const id3v2 = (payload: number) => {
    const header = Buffer.alloc(10);
    header.write('ID3', 0, 'latin1');
    header[3] = 4;
    // syncsafe size
    header[6] = (payload >> 21) & 0x7f;
    header[7] = (payload >> 14) & 0x7f;
    header[8] = (payload >> 7) & 0x7f;
    header[9] = payload & 0x7f;
    return Buffer.concat([header, Buffer.alloc(payload, 0x41)]);
  };
  const id3v1 = () => {
    const tag = Buffer.alloc(128, 0x20);
    tag.write('TAG', 0, 'latin1');
    return tag;
  };
  const frame = (n: number) => Buffer.alloc(8, n);

  it('strips an ID3v2 header (syncsafe size, incl. sizes over 127) and a trailing ID3v1 tag', () => {
    const out = stripId3(Buffer.concat([id3v2(300), frame(1), id3v1()]));
    expect(out.equals(frame(1))).toBe(true);
    expect(stripId3(frame(2)).equals(frame(2))).toBe(true);
  });

  it('keeps the first part header and strips tags from parts 2..n', () => {
    const first = Buffer.concat([id3v2(20), frame(1)]);
    const out = concatMp3([first, Buffer.concat([id3v2(40), frame(2), id3v1()]), Buffer.concat([frame(3), id3v1()])]);
    expect(out.equals(Buffer.concat([first, frame(2), frame(3)]))).toBe(true);
  });

  it('does not eat audio that merely starts with the letters ID3 but is truncated', () => {
    const tiny = Buffer.from('ID3');
    expect(stripId3(tiny).equals(tiny)).toBe(true);
  });
});

describe('FakeElevenLabs sanity', () => {
  it('is the provided fake', () => {
    expect(new FakeElevenLabs().secondsPerChar).toBeGreaterThan(0);
  });
});
