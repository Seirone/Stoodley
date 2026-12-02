import type { StoodleyClient } from '../client';
import type { SearchResult } from '../types';
import { unwrapList } from './_util';

/** Shorter queries return [] without a request. */
export const SEARCH_MIN_QUERY_LENGTH = 2;
export const SEARCH_MAX_RESULTS = 50;

/**
 * Library search over the learner's courses (name, code), materials (title), study sets (title) and topics (name)
 * (RPC search_library, migration 20261204000500). Case- and accent-insensitive substring match, ranked:
 * exact > prefix > word prefix > substring, then courses, study sets, materials, topics, then newest; archived
 * courses and their content last. Skips materials still uploading and failed study sets.
 * `limit` 1..50 (default 20). Safe to call on every keystroke (debounce ~200 ms).
 */
export async function search(client: StoodleyClient, q: string, opts: { limit?: number } = {}): Promise<SearchResult[]> {
  const query = (q ?? '').trim().slice(0, 200);
  if (query.length < SEARCH_MIN_QUERY_LENGTH) return [];
  const max = Math.min(Math.max(Math.trunc(opts.limit ?? 20), 1), SEARCH_MAX_RESULTS);
  return unwrapList(await client.rpc('search_library', { q: query, max })) as SearchResult[];
}
