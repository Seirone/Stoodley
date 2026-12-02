import { useCallback, useState } from 'react';

import { friendlyError } from '@/lib/supabase';

export type MutationResult<R> = { ok: true; value: R } | { ok: false };

/**
 * Wraps a write (create course, submit answer, ...) with loading and error state.
 *
 *   const save = useMutation((input: CourseFormInput) => createCourse(client, input));
 *   const res = await save.run(input);
 *   if (res.ok) router.replace(`/courses/${res.value.id}`);   // on failure save.error holds the message
 *
 * In demo mode, make the action itself return `demoResolve(fakeResult)` (see lib/demo.ts).
 */
export function useMutation<A extends unknown[], R>(action: (...args: A) => Promise<R>) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (...args: A): Promise<MutationResult<R>> => {
      setLoading(true);
      setError(null);
      try {
        return { ok: true, value: await action(...args) };
      } catch (e) {
        setError(friendlyError(e));
        return { ok: false };
      } finally {
        setLoading(false);
      }
    },
    [action],
  );
  const reset = useCallback(() => setError(null), []);

  return { run, loading, error, reset };
}
