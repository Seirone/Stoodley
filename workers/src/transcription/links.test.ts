import { describe, expect, it } from 'vitest';
import { LINK_ERROR_MESSAGES } from '@stoodley/core';
import { FakeDeepgram, FakeSupabase, FakeYouTube } from '../lib/testing';
import { JobError } from '../lib/errors';
import { MAX_MEDIA_SECONDS, transcribeMaterial, transcribeYouTube } from './index';

async function failure(p: Promise<unknown>): Promise<JobError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(JobError);
    return e as JobError;
  }
  throw new Error('expected rejection');
}

const LINK = 'https://cdn.example.org/lectures/week-1.mp3';

describe('transcribeMaterial with a direct link (sourceUrl)', () => {
  function setup(publicUrl = true) {
    const db = new FakeSupabase();
    const dg = new FakeDeepgram();
    const probed: string[] = [];
    const checked: string[] = [];
    const deps = {
      db: db.asClient(),
      deepgram: dg.asClient(),
      probeDuration: async (url: string) => {
        probed.push(url);
        return 600;
      },
      isPublicUrl: async (url: string) => {
        checked.push(url);
        return publicUrl;
      },
    };
    return { dg, deps, probed, checked };
  }
  const input = { userId: 'u1', materialId: 'm1', kind: 'audio' as const, storagePath: null, sourceUrl: LINK, mimeType: null };

  it('hands the link itself to ffprobe and Deepgram (no signed Storage URL)', async () => {
    const t = setup();
    const out = await transcribeMaterial(t.deps, input);
    expect(t.checked).toEqual([LINK]);
    expect(t.probed).toEqual([LINK]);
    expect(t.dg.transcribeCalls[0]).toMatchObject({ url: LINK, model: 'nova-3' });
    expect(out.segments.length).toBeGreaterThan(0);
  });

  it('a non-public link is link_unavailable before anything fetches it', async () => {
    const t = setup(false);
    const err = await failure(transcribeMaterial(t.deps, input));
    expect([err.code, err.retryable]).toEqual(['link_unavailable', false]);
    expect(t.probed).toHaveLength(0);
    expect(t.dg.transcribeCalls).toHaveLength(0);
  });

  it('the 4 h cap applies to links too', async () => {
    const t = setup();
    const err = await failure(transcribeMaterial({ ...t.deps, probeDuration: async () => MAX_MEDIA_SECONDS + 1 }, input));
    expect(err.code).toBe('file_too_large');
    expect(t.dg.transcribeCalls).toHaveLength(0);
  });

  it('Deepgram 400 on a link (cannot fetch / not media) is link_unavailable; 5xx stays transient', async () => {
    const t = setup();
    t.dg.response = Object.assign(new Error('Bad Request'), { statusCode: 400 });
    expect((await failure(transcribeMaterial(t.deps, input))).code).toBe('link_unavailable');
    t.dg.response = Object.assign(new Error('oops'), { statusCode: 503 });
    const e = await failure(transcribeMaterial(t.deps, input));
    expect([e.code, e.retryable]).toEqual(['transcription_failed', true]);
  });

  it('no file and no link is not_found', async () => {
    const t = setup();
    expect((await failure(transcribeMaterial(t.deps, { ...input, sourceUrl: null }))).code).toBe('not_found');
  });
});

describe('transcribeYouTube', () => {
  const input = { materialId: 'm1', videoId: 'dQw4w9WgXcQ' };

  it('merges caption cues into 5-30 s segments and returns title + duration', async () => {
    const yt = new FakeYouTube();
    const out = await transcribeYouTube({ youtube: yt }, input);
    expect(yt.calls).toEqual(['dQw4w9WgXcQ']);
    expect(out).toMatchObject({ title: 'The Krebs cycle explained', durationSeconds: 754, language: 'en', requestId: null });
    expect(out.segments).toEqual([
      { start: 0, end: 7.9, text: 'Welcome back. Today: the Krebs cycle.' },
      { start: 7.9, end: 14.5, text: 'It runs in the mitochondrial matrix.' },
    ]);
  });

  it('falls back to the last cue for the duration', async () => {
    const yt = new FakeYouTube();
    yt.video = { durationSeconds: null };
    expect((await transcribeYouTube({ youtube: yt }, input)).durationSeconds).toBe(14.5);
  });

  it('no captions -> permanent no_captions with the learner-facing message', async () => {
    const yt = new FakeYouTube();
    yt.video = { segments: [] };
    const err = await failure(transcribeYouTube({ youtube: yt }, input));
    expect([err.code, err.retryable, err.message]).toEqual(['no_captions', false, LINK_ERROR_MESSAGES.no_captions]);
    expect(err.message).toBe("This video has no captions, so it can't be turned into notes yet. Upload the video file instead.");
  });

  it('private / removed -> permanent link_unavailable; live -> unsupported_file; too long -> file_too_large', async () => {
    const yt = new FakeYouTube();
    yt.video = { playable: false, unavailableReason: 'Video unavailable' };
    const a = await failure(transcribeYouTube({ youtube: yt }, input));
    expect([a.code, a.retryable]).toEqual(['link_unavailable', false]);
    expect(a.message).toContain('Video unavailable');
    yt.video = { isLive: true };
    expect((await failure(transcribeYouTube({ youtube: yt }, input))).code).toBe('unsupported_file');
    yt.video = { durationSeconds: MAX_MEDIA_SECONDS + 60 };
    expect((await failure(transcribeYouTube({ youtube: yt }, input))).code).toBe('file_too_large');
  });

  it('provider / network errors are transient link_unavailable (Trigger.dev retries)', async () => {
    const yt = new FakeYouTube();
    yt.video = new Error('fetch failed');
    const err = await failure(transcribeYouTube({ youtube: yt }, input));
    expect([err.code, err.retryable]).toEqual(['link_unavailable', true]);
  });
});
