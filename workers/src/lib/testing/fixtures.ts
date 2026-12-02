import { randomUUID } from 'node:crypto';
import type { UsageRecord } from '../claude';
import type { WorkerDeps } from '../deps';
import type { JobKind } from '../jobs';
import { FakeClaude } from './fake-anthropic';
import { FakeDeepgram, FakeElevenLabs, FakeVoyage, fakeVector } from './fake-providers';
import { FakeSupabase } from './fake-supabase';
import { toPgVector } from '../embeddings';

/** Worker deps wired to fakes, plus handles to the fakes for setup and assertions. */
export interface TestDeps extends WorkerDeps {
  fakes: { db: FakeSupabase; claude: FakeClaude; voyage: FakeVoyage; deepgram: FakeDeepgram; elevenlabs: FakeElevenLabs };
  usage: UsageRecord[];
}

export function createTestDeps(): TestDeps {
  const db = new FakeSupabase();
  const claude = new FakeClaude();
  const voyage = new FakeVoyage();
  const usage: UsageRecord[] = [];
  return {
    db: db.asClient(),
    claude: claude.asClient(),
    voyage: voyage.asClient(),
    onUsage: (r) => usage.push(r),
    usage,
    fakes: { db, claude, voyage, deepgram: new FakeDeepgram(), elevenlabs: new FakeElevenLabs() },
  };
}

export interface SeededCourse {
  userId: string;
  courseId: string;
  /** Ready PDF "Lecture 12 – Cellular Respiration", 3 pages, one chunk per page. */
  pdfId: string;
  /** Ready recording "Lecture recording · Nov 30", 3 timed chunks + one bookmark at 31:44. */
  recordingId: string;
  topicIds: Record<string, string>;
}

/**
 * A learner with one course, two ready materials (with chunks + embeddings) and two topics.
 * Matches the demo data in docs/database.md section 10.
 */
export function seedCourse(db: FakeSupabase, opts: { plan?: 'free' | 'pro' } = {}): SeededCourse {
  const userId = randomUUID();
  const courseId = randomUUID();
  db.seed('profiles', { id: userId, full_name: 'Maya Reyes', study_level: 'college', timezone: 'America/Los_Angeles', podcast_host1_voice: 'sam', podcast_host2_voice: 'jo', default_difficulty: 'medium' });
  db.seed('entitlements', { user_id: userId, plan: opts.plan ?? 'pro', status: 'active' });
  db.seed('courses', { id: courseId, user_id: userId, name: 'Biology 101', code: 'BIO 101', color: 'green', is_archived: false });

  const [pdf] = db.seed('materials', {
    user_id: userId,
    course_id: courseId,
    kind: 'pdf',
    status: 'ready',
    title: 'Lecture 12 – Cellular Respiration',
    storage_path: null,
    page_count: 3,
    progress: 100,
  });
  const pdfId = String(pdf!.id);
  db.storage.put('materials', `${userId}/${pdfId}/original`, Buffer.from('%PDF-1.7 fake'), 'application/pdf');
  const pages = [
    'Glycolysis splits one glucose into two pyruvate in the cytoplasm. Net gain: 2 ATP and 2 NADH.',
    'The Krebs cycle runs in the mitochondrial matrix. Each turn releases 2 CO2 and loads 3 NADH and 1 FADH2.',
    'The electron transport chain uses oxygen as the final electron acceptor and makes about 26-28 ATP.',
  ];
  pages.forEach((content, i) =>
    db.seed('material_chunks', {
      user_id: userId,
      course_id: courseId,
      material_id: pdfId,
      chunk_index: i,
      content,
      page: i + 1,
      start_seconds: null,
      end_seconds: null,
      token_count: Math.ceil(content.length / 4),
      embedding: toPgVector(fakeVector(content)),
    }),
  );

  const [rec] = db.seed('materials', {
    user_id: userId,
    course_id: courseId,
    kind: 'recording',
    status: 'ready',
    title: 'Lecture recording · Nov 30',
    duration_seconds: 3060,
    progress: 100,
  });
  const recordingId = String(rec!.id);
  const segments = [
    { start: 0, end: 95, text: 'Today we review how cells turn glucose into ATP, starting with glycolysis.' },
    { start: 1880, end: 1910, text: 'Remember: oxygen is the final electron acceptor. This will be on the exam.' },
    { start: 2900, end: 3050, text: 'Without oxygen, cells fall back on fermentation, which regenerates NAD+.' },
  ];
  segments.forEach((s, i) =>
    db.seed('material_chunks', {
      user_id: userId,
      course_id: courseId,
      material_id: recordingId,
      chunk_index: i,
      content: s.text,
      page: null,
      start_seconds: s.start,
      end_seconds: s.end,
      token_count: Math.ceil(s.text.length / 4),
      embedding: toPgVector(fakeVector(s.text)),
    }),
  );
  db.seed('material_bookmarks', { user_id: userId, material_id: recordingId, at_seconds: 1904, label: 'This will be on the exam' });

  const topicIds: Record<string, string> = {};
  for (const name of ['Glycolysis', 'Krebs cycle']) {
    const [t] = db.seed('topics', { user_id: userId, course_id: courseId, name, mastery: 0 });
    topicIds[name] = String(t!.id);
  }
  return { userId, courseId, pdfId, recordingId, topicIds };
}

/** Insert a queued job row (as the RPCs would) and return its id. */
export function seedJob(
  db: FakeSupabase,
  args: { userId: string; kind: JobKind; input: Record<string, unknown>; courseId?: string; materialId?: string; studySetId?: string; batchId?: string },
): string {
  const [row] = db.seed('jobs', {
    user_id: args.userId,
    kind: args.kind,
    status: 'queued',
    progress: 0,
    stage: null,
    input: args.input,
    output: null,
    error: null,
    attempts: 0,
    batch_id: args.batchId ?? null,
    course_id: args.courseId ?? null,
    material_id: args.materialId ?? null,
    study_set_id: args.studySetId ?? null,
    trigger_run_id: null,
    started_at: null,
    finished_at: null,
  });
  return String(row!.id);
}

/** Minimal Trigger.dev run context for runJob(). */
export function fakeRunContext(attempt = 1, maxAttempts = 3, runId = `run_${randomUUID().slice(0, 8)}`) {
  return { run: { id: runId, maxAttempts }, attempt: { number: attempt } };
}
