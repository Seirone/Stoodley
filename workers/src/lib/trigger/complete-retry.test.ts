import { describe, expect, it, vi } from 'vitest';
import { completeWithRetry } from './run-job';

describe('completeWithRetry (F5)', () => {
  it('retries job.complete on its own instead of failing the whole handler', async () => {
    const complete = vi.fn().mockRejectedValueOnce(new Error('network')).mockRejectedValueOnce(new Error('network')).mockResolvedValue(undefined);
    await completeWithRetry({ complete }, { ok: true }, 0);
    expect(complete).toHaveBeenCalledTimes(3);
  });

  it('gives up after a few tries', async () => {
    const complete = vi.fn().mockRejectedValue(new Error('down'));
    await expect(completeWithRetry({ complete }, {}, 0)).rejects.toThrow('down');
    expect(complete).toHaveBeenCalledTimes(4);
  });
});
