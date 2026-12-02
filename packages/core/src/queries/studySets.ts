import type { StoodleyClient } from '../client';
import type { Json } from '../database.types';
import { StoodleyError } from '../errors';
import { generationRequestSchema, studySetTitleSchema, type GenerationRequestInput } from '../schemas';
import type { DbStudySetKind, GenerationResult, Material, NotesContent, StudySet, StudySetOverview } from '../types';
import { check, parseInput, toJson, unwrap, unwrapList } from './_util';

export interface ListStudySetsArgs {
  course_id?: string;
  kind?: DbStudySetKind;
  /** ilike on title */
  search?: string;
}

export async function listStudySets(client: StoodleyClient, args: ListStudySetsArgs = {}): Promise<StudySetOverview[]> {
  let q = client.from('study_set_overview').select('*');
  if (args.course_id) q = q.eq('course_id', args.course_id);
  if (args.kind) q = q.eq('kind', args.kind);
  if (args.search?.trim()) q = q.ilike('title', `%${args.search.trim().replace(/[%_\\]/g, '\\$&')}%`);
  return unwrapList(await q.order('created_at', { ascending: false })) as StudySetOverview[];
}

/** Sets with last_studied_at, most recent first ("Continue where you left off"). */
export async function listRecentStudySets(client: StoodleyClient, limit = 5): Promise<StudySetOverview[]> {
  return unwrapList(
    await client
      .from('study_set_overview')
      .select('*')
      .not('last_studied_at', 'is', null)
      .order('last_studied_at', { ascending: false })
      .limit(limit),
  ) as StudySetOverview[];
}

export async function getStudySet(client: StoodleyClient, id: string): Promise<StudySet & { materials: Material[] }> {
  const set = unwrap(await client.from('study_sets').select('*').eq('id', id).single());
  const links = unwrapList(await client.from('study_set_materials').select('material_id').eq('study_set_id', id));
  let materials: Material[] = [];
  if (links.length > 0) {
    materials = unwrapList(
      await client
        .from('materials')
        .select('*')
        .in(
          'id',
          links.map((l) => l.material_id),
        ),
    );
  }
  return { ...set, materials };
}

/** "Generate N study sets". Quotas (podcasts, written tests) are enforced by the server: throws quota_exceeded. */
export async function generateStudySets(client: StoodleyClient, input: GenerationRequestInput): Promise<GenerationResult> {
  const v = parseInput(generationRequestSchema, input);
  const data = unwrap(
    await client.rpc('request_generation', {
      p_course_id: v.course_id,
      p_material_ids: v.material_ids,
      p_outputs: toJson(v.outputs),
    }),
  );
  return data as unknown as GenerationResult;
}

export async function renameStudySet(client: StoodleyClient, id: string, title: string): Promise<StudySet> {
  const t = parseInput(studySetTitleSchema, title);
  return unwrap(await client.from('study_sets').update({ title: t }).eq('id', id).select('*').single());
}

export async function removeStudySet(client: StoodleyClient, id: string): Promise<void> {
  check(await client.from('study_sets').delete().eq('id', id));
}

/** Stamp "last studied" (also done server-side by review / finish RPCs). */
export async function markStudySetStudied(client: StoodleyClient, id: string): Promise<void> {
  check(await client.from('study_sets').update({ last_studied_at: new Date().toISOString() }).eq('id', id));
}

/** Typed notes content for a kind = 'notes' set. */
export async function getNotes(client: StoodleyClient, id: string): Promise<{ set: StudySet; content: NotesContent }> {
  const set = unwrap(await client.from('study_sets').select('*').eq('id', id).single());
  if (set.kind !== 'notes') throw new StoodleyError('validation', 'study set is not notes');
  if (!set.content) throw new StoodleyError('not_found', 'notes are not ready yet');
  return { set, content: set.content as unknown as NotesContent };
}

export type { Json };
