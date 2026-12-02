import { callStructured, systemBlocks, type UsageRecord } from '../lib/claude';
import type { ChunkDraft } from '../lib/contracts';
import type { WorkerDeps } from '../lib/deps';
import { renderMaterial, type MaterialKind, type SourceMaterial } from '../lib/sources';
import { ensureTopics, listCourseTopics } from '../lib/topics';
import { TOPICS_SYSTEM, topicsUserText } from '../prompts';
import { toTopicNames, topicExtractionSchema } from '../schemas';

/** How much of the material the topic labeller reads (~15K tokens). */
export const TOPICS_MAX_CHARS = 60_000;

export interface TopicsArgs {
  userId: string;
  courseId: string;
  materialId: string;
  title: string;
  kind: MaterialKind;
  pageCount: number | null;
  durationSeconds: number | null;
  chunks: ChunkDraft[];
}

/** The first ~60,000 characters of the material, rendered the way every other Claude call sees it. */
export function topicSource(args: TopicsArgs): SourceMaterial {
  const kept: ChunkDraft[] = [];
  let chars = 0;
  for (const c of args.chunks) {
    if (chars >= TOPICS_MAX_CHARS) break;
    kept.push(c);
    chars += c.content.length;
  }
  return {
    id: args.materialId,
    ref: 'M1',
    title: args.title,
    kind: args.kind,
    pageCount: args.pageCount,
    durationSeconds: args.durationSeconds,
    chunks: kept.map((c, i) => ({ chunkId: i, index: c.chunkIndex, content: c.content, page: c.page, startSeconds: c.startSeconds, endSeconds: c.endSeconds })),
    bookmarks: [],
    omittedChunks: args.chunks.length - kept.length,
  };
}

/**
 * Topic chips for the course (route ingestTopics). BEST EFFORT: any failure, including a refusal, is logged
 * and yields no topics; topics are optional and never fail the job.
 */
export async function extractTopics(deps: WorkerDeps, args: TopicsArgs): Promise<{ topics: string[]; usage: UsageRecord[] }> {
  const usage: UsageRecord[] = [];
  try {
    const existing = (await listCourseTopics(deps.db, args.courseId)).map((t) => t.name);
    const result = await callStructured(
      {
        route: 'ingestTopics',
        system: systemBlocks(TOPICS_SYSTEM),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: renderMaterial(topicSource(args)) },
              { type: 'text', text: topicsUserText(existing) },
            ],
          },
        ],
        schema: topicExtractionSchema,
      },
      { client: deps.claude, onUsage: deps.onUsage, meta: { step: 'topics' } },
    );
    usage.push(...result.usage);
    const names = toTopicNames(result.data);
    await ensureTopics(deps.db, { userId: args.userId, courseId: args.courseId, names });
    return { topics: names, usage };
  } catch (err) {
    console.warn('topic extraction skipped', { materialId: args.materialId, error: err instanceof Error ? err.message : String(err) });
    return { topics: [], usage };
  }
}
