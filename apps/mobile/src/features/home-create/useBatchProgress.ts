import { watchJobs } from '@stoodley/core';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { client } from '@/lib/client';
import { isDemo } from '@/lib/demo';

import { fetchBatchJobs } from './actions';
import { demoBatchJobs } from './demo';
import type { Flow } from './flow';
import type { BatchJob } from './types';

/**
 * Live status of every job in a generation batch. Real mode: one read plus a realtime subscription (and a re-read
 * when the channel reconnects). Demo mode: a timer walks the fixture jobs forward so the screen animates.
 */
export function useBatchProgress(flow: Pick<Flow, 'batchId' | 'jobs'>): { jobs: BatchJob[]; error: string | null } {
  const { batchId, jobs: items } = flow;
  const kinds = useMemo(() => new Map(items.map((i) => [i.job_id, i.kind])), [items]);
  const [live, setLive] = useState<BatchJob[] | null>(null);
  const [demoJobs, setDemoJobs] = useState<BatchJob[]>(() => demoBatchJobs);
  const [error, setError] = useState<string | null>(null);

  const reread = useCallback(() => {
    if (!batchId) return;
    fetchBatchJobs(batchId, kinds)
      .then((rows) => {
        setLive(rows);
        setError(null);
      })
      .catch(() => setError('We could not check progress. Your study sets keep building in the background.'));
  }, [batchId, kinds]);

  useEffect(() => {
    if (isDemo || !batchId) return;
    reread();
    return watchJobs(
      client,
      { batch_id: batchId },
      (p) => {
        const row = p.new as { id?: string; status?: BatchJob['status']; progress?: number };
        if (!row?.id) return;
        const kind = kinds.get(row.id);
        if (!kind) return;
        const next: BatchJob = { job_id: row.id, kind, status: row.status ?? 'running', progress: row.progress ?? 0 };
        setLive((prev) => {
          const base = prev ?? [];
          return base.some((j) => j.job_id === next.job_id) ? base.map((j) => (j.job_id === next.job_id ? next : j)) : [...base, next];
        });
      },
      (status) => {
        if (status === 'SUBSCRIBED') reread();
      },
    );
  }, [batchId, kinds, reread]);

  useEffect(() => {
    if (!isDemo) return;
    const id = setInterval(() => {
      setDemoJobs((prev) => {
        const active = prev.find((j) => j.status === 'running') ?? prev.find((j) => j.status === 'queued');
        if (!active) return prev;
        return prev.map((j) => {
          if (j.job_id !== active.job_id) return j;
          const progress = Math.min(100, j.progress + 6);
          return { ...j, status: progress >= 100 ? 'succeeded' : 'running', progress };
        });
      });
    }, 700);
    return () => clearInterval(id);
  }, []);

  return { jobs: isDemo ? demoJobs : (live ?? []), error };
}
