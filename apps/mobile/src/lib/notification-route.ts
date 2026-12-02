import { client } from '@/lib/client';

import { studySetHref } from '@/features/home-create/helpers';

/**
 * Maps the deep link in a notification (`data.url`, written by core notificationText for the web app) to a mobile
 * route:
 *   /study-sets/{id}   -> the study set's own screen (looked up by kind: deck, quiz, test, notes, podcast, lesson)
 *   /courses/{id}      -> /courses/{id}
 *   /planner           -> /planner
 *   /                  -> /home (the mobile root is the splash redirect)
 * Anything else falls back to the inbox.
 */
export async function resolveNotificationUrl(url: string | undefined | null): Promise<string> {
  const path = (url ?? '').split(/[?#]/)[0] ?? '';
  const set = /^\/study-sets\/([^/]+)$/.exec(path);
  if (set) {
    try {
      const { data } = await client.from('study_sets').select('kind, course_id').eq('id', set[1]!).single();
      if (data) return studySetHref(data.kind, set[1]!, data.course_id) ?? '/library';
    } catch {
      // fall through
    }
    return '/library';
  }
  if (/^\/courses\/[^/]+$/.test(path) || path === '/planner') return path;
  if (path === '/' || path === '') return '/home';
  return '/notifications';
}
