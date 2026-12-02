import type { AdminClient } from './supabase';

/**
 * Course topics (topics table: unique per course on lower(name)). Written by the ingest worker
 * (topic extraction) and the generators (topic per card / question). Never by clients.
 */
export interface Topic {
  id: string;
  name: string;
}

export async function listCourseTopics(db: AdminClient, courseId: string): Promise<Topic[]> {
  const { data, error } = await db.from('topics').select('id, name').eq('course_id', courseId).order('created_at', { ascending: true });
  if (error) throw new Error(`list topics: ${error.message}`);
  return data ?? [];
}

/**
 * Make sure every name exists for the course; returns lower(name) -> topic id for all of them.
 * Safe under concurrency: a duplicate insert (23505 from another job) just re-reads.
 */
export async function ensureTopics(db: AdminClient, args: { userId: string; courseId: string; names: (string | null | undefined)[] }): Promise<Map<string, string>> {
  const wanted = new Map<string, string>();
  for (const raw of args.names) {
    const name = raw?.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (name && !wanted.has(name.toLowerCase())) wanted.set(name.toLowerCase(), name);
  }
  const byLower = new Map<string, string>();
  if (wanted.size === 0) return byLower;

  for (const t of await listCourseTopics(db, args.courseId)) byLower.set(t.name.toLowerCase(), t.id);
  for (const [lower, name] of wanted) {
    if (byLower.has(lower)) continue;
    const { data, error } = await db
      .from('topics')
      .insert({ user_id: args.userId, course_id: args.courseId, name })
      .select('id')
      .single();
    if (data) {
      byLower.set(lower, data.id);
    } else if (error && error.code !== '23505') {
      throw new Error(`insert topic: ${error.message}`);
    }
  }
  if ([...wanted.keys()].some((k) => !byLower.has(k))) {
    for (const t of await listCourseTopics(db, args.courseId)) byLower.set(t.name.toLowerCase(), t.id);
  }
  return byLower;
}

/** topic name from a model output -> topic_id (null when empty or unknown). */
export function topicIdFor(map: Map<string, string>, name: string | null | undefined): string | null {
  if (!name) return null;
  return map.get(name.trim().replace(/\s+/g, ' ').toLowerCase()) ?? null;
}
