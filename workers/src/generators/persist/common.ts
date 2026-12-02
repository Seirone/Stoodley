import type { Json } from '@stoodley/core';
import { permanent } from '../../lib/errors';
import type { AdminClient } from '../../lib/supabase';

/** The authoritative owner of a study set (from the study_sets row, never from job input). */
export interface SetRef {
  userId: string;
  studySetId: string;
  courseId: string;
}

export type ChildTable = 'flashcards' | 'quiz_questions' | 'test_questions' | 'lesson_parts';

/** Replace, don't append: drop the set's previous children before inserting the new ones. */
export async function deleteChildren(db: AdminClient, table: ChildTable, studySetId: string): Promise<void> {
  const { error } = await db.from(table).delete().eq('study_set_id', studySetId);
  if (error) throw new Error(`delete ${table}: ${error.message}`);
}

/** Insert child rows. FK violation (23503) means the learner deleted the study set mid-run. */
export async function insertChildren(db: AdminClient, table: ChildTable, rows: Record<string, unknown>[]): Promise<void> {
  if (rows.length === 0) return;
  // The row shapes are checked by the per-kind persist functions; the generic table name defeats the typed client.
  const { error } = await (db.from(table) as unknown as { insert(r: unknown): PromiseLike<{ error: { code?: string; message: string } | null }> }).insert(rows);
  if (error) {
    if (error.code === '23503') throw permanent('not_found', 'study set was deleted while generating');
    throw new Error(`insert ${table}: ${error.message}`);
  }
}

/** Mark the set ready. Zero rows updated = the set was deleted mid-run. */
export async function markReady(db: AdminClient, studySetId: string, itemCount: number, content?: Json): Promise<void> {
  const patch = { status: 'ready' as const, error: null, item_count: itemCount, ...(content !== undefined ? { content } : {}) };
  const { data, error } = await db.from('study_sets').update(patch).eq('id', studySetId).select('id');
  if (error) throw new Error(`update study_sets: ${error.message}`);
  if (!data || data.length === 0) throw permanent('not_found', 'study set was deleted while generating');
}
