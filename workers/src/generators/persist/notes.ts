import type { Json, NotesContent } from '@stoodley/core';
import type { AdminClient } from '../../lib/supabase';
import { markReady, type SetRef } from './common';

/** notes -> study_sets.content, item_count = sections. */
export async function persistNotes(db: AdminClient, ref: SetRef, args: { content: NotesContent; itemCount: number }): Promise<number> {
  await markReady(db, ref.studySetId, args.itemCount, args.content as unknown as Json);
  return args.itemCount;
}
