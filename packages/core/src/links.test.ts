import { describe, expect, it } from 'vitest';
import { LINK_ERROR_MESSAGES, MAX_LINK_LENGTH, classifyLink } from './links';

const ID = 'dQw4w9WgXcQ';
const CANON = `https://www.youtube.com/watch?v=${ID}`;

describe('classifyLink: YouTube', () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `http://www.youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc&t=10`,
    `youtu.be/${ID}`,
    `www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}?start=5`,
    `https://www.youtube.com/live/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `  https://YOUTU.BE/${ID}  `,
  ])('%s -> canonical video link', (url) => {
    expect(classifyLink(url)).toEqual({ ok: true, type: 'youtube', kind: 'video', url: CANON, videoId: ID, suggestedTitle: 'YouTube video' });
  });

  it.each([
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/@channel',
    'https://www.youtube.com/watch?v=short',
    'https://youtu.be/',
    'https://www.youtube.com/',
  ])('%s -> not a single video', (url) => {
    expect(classifyLink(url)).toEqual({ ok: false, error: 'unsupported_link', message: LINK_ERROR_MESSAGES.youtube_playlist });
  });
});

describe('classifyLink: direct media files', () => {
  it.each([
    ['https://cdn.example.org/lectures/week-1.mp3', 'audio', 'week-1'],
    ['https://cdn.example.org/a/Lecture%2012%20-%20Cells.M4A?token=abc', 'audio', 'Lecture 12 - Cells'],
    ['https://cdn.example.org/a/podcast_episode_3.ogg', 'audio', 'podcast episode 3'],
    ['https://media.example.edu/v/lecture.mp4', 'video', 'lecture'],
    ['https://media.example.edu/v/lecture.MOV#t=3', 'video', 'lecture'],
    ['https://media.example.edu/v/clip.webm', 'video', 'clip'],
    ['media.example.edu/v/clip.mkv', 'video', 'clip'],
  ])('%s -> %s', (url, kind, title) => {
    const r = classifyLink(url);
    expect(r).toMatchObject({ ok: true, type: 'media', kind, suggestedTitle: title });
    if (r.ok) expect(r.url.startsWith('https://')).toBe(true);
  });

  it('requires https for direct files', () => {
    expect(classifyLink('http://cdn.example.org/a.mp3')).toEqual({ ok: false, error: 'unsupported_link', message: LINK_ERROR_MESSAGES.not_https });
  });

  it.each([
    'https://example.org/article',
    'https://example.org/notes.pdf',
    'https://example.org/',
    'https://vimeo.com/123456',
    'https://drive.google.com/file/d/abc/view',
    'https://localhost/a.mp3',
    'https://127.0.0.1/a.mp3',
    'https://10.0.0.5/a.mp3',
    'https://[::1]/a.mp3',
    'https://files.local/a.mp3',
    'https://metadata.internal/a.mp3',
    'https://cdn.example.org:8443/a.mp3',
    'https://user:pass@cdn.example.org/a.mp3',
    'ftp://cdn.example.org/a.mp3',
    'file:///C:/a.mp3',
    'javascript:alert(1)',
  ])('%s -> unsupported or invalid', (url) => {
    const r = classifyLink(url);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(['unsupported_link', 'invalid_url']).toContain(r.error);
  });
});

describe('classifyLink: not a link', () => {
  it.each(['', '   ', 'hello world', 'notalink', 'https://', 'https://exa mple.org/a.mp3', `https://x.org/${'a'.repeat(MAX_LINK_LENGTH)}.mp3`])(
    '%j -> invalid_url',
    (url) => {
      expect(classifyLink(url)).toEqual({ ok: false, error: 'invalid_url', message: LINK_ERROR_MESSAGES.invalid_url });
    },
  );

  it('never throws on odd input', () => {
    for (const s of ['%', 'https://%zz/a.mp3', 'https://cdn.example.org/%E0%A4%A.mp3', null as unknown as string]) {
      expect(() => classifyLink(s)).not.toThrow();
    }
  });

  it('accepted links match the database check on materials.source_url', () => {
    const re = /^https:\/\/[^/?#@\s]+([/?#][^\s]*)?$/;
    for (const url of [CANON, 'https://cdn.example.org/a/Lecture%2012.m4a?token=abc', 'media.example.edu/v/clip.mkv']) {
      const r = classifyLink(url);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.url).toMatch(re);
        expect(r.url.length).toBeGreaterThanOrEqual(12);
      }
    }
  });
});
