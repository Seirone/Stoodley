import type { StoodleyClient } from '@stoodley/core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { client } from '@/lib/client';
import { demoResolve, isDemo } from '@/lib/demo';
import { friendlyError } from '@/lib/supabase';

/**
 * The data-fetch pattern for every screen.
 *
 *   const { data, loading, error, refreshing, refresh, reload } = useQuery(
 *     ['courses'],                         // cache key: string or array of primitives
 *     (c) => listCourses(c),               // fetcher gets the typed @stoodley/core client
 *     { demo: demoCourses },               // fixture used in demo mode (NEXT_PUBLIC_DEMO=1 or no Supabase)
 *   );
 *   if (loading) return <LoadingState />;
 *   if (error) return <ErrorState message={error} onRetry={reload} />;
 *
 * - Returns cached data for the key immediately (stale-while-revalidate) so back-navigation feels instant.
 * - `refresh()` is for pull-to-refresh (keeps data, sets `refreshing`); `reload()` shows the loading state.
 * - After a mutation call `invalidateQueries('courses')` to refetch every mounted query whose key starts with it.
 */
export interface QueryOptions<T> {
  /** Fixture used in demo mode. Without one, demo mode shows an error so missing fixtures are obvious. */
  demo?: T | (() => T);
  /** Set false to wait (for example until a route param exists). */
  enabled?: boolean;
}

export interface QueryResult<T> {
  data: T | undefined;
  /** First load with nothing to show yet. */
  loading: boolean;
  /** Pull-to-refresh or background revalidation in progress. */
  refreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  reload: () => Promise<void>;
  /** Replace the cached value locally (optimistic updates). */
  setData: (next: T) => void;
}

interface State<T> {
  key: string;
  data: T | undefined;
  error: string | null;
  loading: boolean;
  refreshing: boolean;
}

const cache = new Map<string, unknown>();
const listeners = new Set<(prefix: string) => void>();

/** Drop cached results whose key starts with `prefix` and refetch mounted queries that match. */
export function invalidateQueries(prefix = ''): void {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
  listeners.forEach((l) => l(prefix));
}

function keyOf(key: readonly unknown[] | string): string {
  if (typeof key === 'string') return key;
  return key.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join('/');
}

function resolveDemo<T>(demo: T | (() => T) | undefined): T {
  if (demo === undefined) throw new Error('No demo data for this screen. Add a fixture in src/features/<group>/demo.ts (web).');
  return typeof demo === 'function' ? (demo as () => T)() : demo;
}

export function useQuery<T>(
  key: readonly unknown[] | string,
  fetcher: (client: StoodleyClient) => Promise<T>,
  options: QueryOptions<T> = {},
): QueryResult<T> {
  const { demo, enabled = true } = options;
  const cacheKey = keyOf(key);
  const fetcherRef = useRef(fetcher);
  const demoRef = useRef(demo);
  const requestId = useRef(0);
  useEffect(() => {
    fetcherRef.current = fetcher;
    demoRef.current = demo;
  });

  const [state, setState] = useState<State<T>>(() => ({
    key: cacheKey,
    data: cache.get(cacheKey) as T | undefined,
    error: null,
    loading: enabled && !cache.has(cacheKey),
    refreshing: false,
  }));

  const cancelPending = useCallback(() => {
    requestId.current++;
  }, []);

  const run = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const id = ++requestId.current;
      setState((s) => {
        const data = s.key === cacheKey ? s.data : (cache.get(cacheKey) as T | undefined);
        return { key: cacheKey, data, error: null, loading: mode === 'initial' && data === undefined, refreshing: mode === 'refresh' || data !== undefined };
      });
      try {
        const result = isDemo ? await demoResolve(resolveDemo(demoRef.current)) : await fetcherRef.current(client);
        if (id !== requestId.current) return;
        cache.set(cacheKey, result);
        setState({ key: cacheKey, data: result, error: null, loading: false, refreshing: false });
      } catch (e) {
        if (id !== requestId.current) return;
        setState((s) => ({ key: cacheKey, data: s.key === cacheKey ? s.data : undefined, error: friendlyError(e), loading: false, refreshing: false }));
      }
    },
    [cacheKey],
  );

  useEffect(() => {
    if (!enabled) return;
    void run('initial');
    const onInvalidate = (prefix: string) => {
      if (cacheKey.startsWith(prefix)) void run('refresh');
    };
    listeners.add(onInvalidate);
    return () => {
      listeners.delete(onInvalidate);
      cancelPending();
    };
  }, [enabled, cacheKey, run, cancelPending]);

  const refresh = useCallback(() => run('refresh'), [run]);
  const reload = useCallback(async () => {
    cache.delete(cacheKey);
    await run('initial');
  }, [cacheKey, run]);
  const setData = useCallback(
    (next: T) => {
      cache.set(cacheKey, next);
      setState((s) => ({ ...s, key: cacheKey, data: next }));
    },
    [cacheKey],
  );

  // While the key changed but the effect has not run yet, show the cache for the new key rather than stale data.
  const current: State<T> =
    state.key === cacheKey
      ? state
      : { key: cacheKey, data: cache.get(cacheKey) as T | undefined, error: null, loading: enabled && !cache.has(cacheKey), refreshing: false };

  return { data: current.data, loading: current.loading, refreshing: current.refreshing, error: current.error, refresh, reload, setData };
}
