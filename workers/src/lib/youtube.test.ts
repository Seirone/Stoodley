import { describe, expect, it } from 'vitest';
import {
  cleanCaptionText,
  createYouTube,
  decodeEntities,
  json3Url,
  parseJson3Captions,
  parseXmlCaptions,
  pickCaptionTrack,
  segmentsFromTranscriptPanel,
  type InnertubeLike,
} from './youtube';
import { isPrivateAddress, isPublicHttpsUrl } from './url-guard';

/* ------------------------------------------------------------------ fixtures (shapes as returned by YouTube) */

const JSON3 = {
  wireMagic: 'pb3',
  pens: [{}],
  events: [
    { tStartMs: 0, dDurationMs: 160000, id: 1, wpWinPosId: 1, wsWinStyleId: 1 }, // window event, no segs
    { tStartMs: 80, dDurationMs: 3120, segs: [{ utf8: '[Music]' }] },
    { tStartMs: 3200, dDurationMs: 4700, segs: [{ utf8: 'Today we look at' }, { utf8: ' the Krebs\ncycle' }] },
    { tStartMs: 7900, dDurationMs: 10, aAppend: 1, segs: [{ utf8: '\n' }] },
    { tStartMs: 7910, dDurationMs: 6590, segs: [{ utf8: 'It runs in the &quot;matrix&quot;.' }] },
  ],
};

const XML_FORMAT1 = `<?xml version="1.0" encoding="utf-8" ?><transcript>
<text start="0.08" dur="3.12">[Music]</text>
<text start="3.2" dur="4.7">Today we look at the Krebs&amp;#39; cycle</text>
<text start="7.91" dur="6.59">It runs in the &lt;i&gt;matrix&lt;/i&gt;.</text>
</transcript>`;

const XML_FORMAT3 = `<?xml version="1.0" encoding="utf-8" ?><timedtext format="3"><body>
<p t="3200" d="4700">Today we look at the Krebs cycle</p>
<p t="7910" d="6590"><s>It runs</s><s> in the matrix.</s></p>
</body></timedtext>`;

class FakeText {
  constructor(readonly text: string) {}
  toString() {
    return this.text;
  }
}

const panel = [
  { type: 'TranscriptSectionHeader', title: 'Intro' },
  { start_ms: '0', end_ms: '3200', snippet: new FakeText('[Music]') },
  { start_ms: '3200', end_ms: '7900', snippet: new FakeText('Today we look at the Krebs cycle') },
  { start_ms: '7910', end_ms: '14500', snippet: new FakeText('It runs in the matrix.') },
];

type Info = Awaited<ReturnType<InnertubeLike['getInfo']>>;

function fakeInnertube(over: Partial<Info> & { transcript?: unknown[] | Error } = {}) {
  const calls: string[] = [];
  const { transcript = panel, ...rest } = over;
  const info: Info = {
    basic_info: { title: ' The Krebs cycle ', duration: 754, is_live: false, is_upcoming: false },
    playability_status: { status: 'OK' },
    captions: {
      caption_tracks: [
        { base_url: 'https://www.youtube.com/api/timedtext?v=abc&lang=en&kind=asr', language_code: 'en', kind: 'asr' },
        { base_url: 'https://www.youtube.com/api/timedtext?v=abc&lang=de', language_code: 'de' },
        { base_url: 'https://www.youtube.com/api/timedtext?v=abc&lang=en-GB', language_code: 'en-GB' },
      ],
    },
    getTranscript: async () => {
      if (transcript instanceof Error) throw transcript;
      return { transcript: { content: { body: { initial_segments: transcript } } } };
    },
    ...rest,
  };
  const yt: InnertubeLike = {
    getInfo: async (id) => {
      calls.push(id);
      return info;
    },
  };
  return { yt, calls };
}

function fakeFetch(status: number, body: string) {
  const urls: string[] = [];
  const impl = (async (url: string) => {
    urls.push(String(url));
    return new Response(body, { status });
  }) as unknown as typeof fetch;
  return { impl, urls };
}

/* ------------------------------------------------------------------ pure parsers */

describe('caption parsing', () => {
  it('cleans cue text: entities, tags, line breaks, sound tags', () => {
    expect(decodeEntities('a &amp; b &#39;c&#39; &#x41; &quot;d&quot; &unknown;')).toBe(`a & b 'c' A "d" &unknown;`);
    expect(cleanCaptionText(' Hello\n<b>world</b>  ')).toBe('Hello world');
    for (const s of ['[Music]', '[Applause] [Laughter]', '(music)', '♪♪', '  ', '♪ [Music] ♪']) expect(cleanCaptionText(s)).toBe('');
    expect(cleanCaptionText('[Music] and then we start')).toBe('[Music] and then we start');
  });

  it('json3 events -> segments (window / append-newline / music events dropped)', () => {
    expect(parseJson3Captions(JSON3)).toEqual([
      { start: 3.2, end: 7.9, text: 'Today we look at the Krebs cycle' },
      { start: 7.91, end: 14.5, text: 'It runs in the "matrix".' },
    ]);
    expect(parseJson3Captions({})).toEqual([]);
    expect(parseJson3Captions(null)).toEqual([]);
  });

  it('timedtext XML (format 1 and 3) -> segments', () => {
    expect(parseXmlCaptions(XML_FORMAT1)).toEqual([
      { start: 3.2, end: 7.9, text: "Today we look at the Krebs' cycle" },
      { start: 7.91, end: 14.5, text: 'It runs in the matrix.' },
    ]);
    expect(parseXmlCaptions(XML_FORMAT3)).toEqual([
      { start: 3.2, end: 7.9, text: 'Today we look at the Krebs cycle' },
      { start: 7.91, end: 14.5, text: 'It runs in the matrix.' },
    ]);
    expect(parseXmlCaptions('<transcript></transcript>')).toEqual([]);
  });

  it('transcript panel nodes -> segments', () => {
    expect(segmentsFromTranscriptPanel([{ start_ms: '3200', end_ms: '7900', text: ' Hi ' }, { start_ms: 'x', end_ms: '1', text: 'bad' }])).toEqual([
      { start: 3.2, end: 7.9, text: 'Hi' },
    ]);
  });

  it('picks a human track in the spoken language, then any human track, then auto', () => {
    const asr = { baseUrl: 'a', languageCode: 'en', kind: 'asr' };
    const de = { baseUrl: 'd', languageCode: 'de' };
    const enGb = { baseUrl: 'g', languageCode: 'en-GB' };
    expect(pickCaptionTrack([asr, de, enGb])).toBe(enGb);
    expect(pickCaptionTrack([asr, de])).toBe(de);
    expect(pickCaptionTrack([asr])).toBe(asr);
    expect(pickCaptionTrack([])).toBeNull();
    expect(pickCaptionTrack(undefined)).toBeNull();
  });

  it('json3Url sets fmt=json3', () => {
    expect(json3Url('https://www.youtube.com/api/timedtext?v=abc&fmt=srv3')).toBe('https://www.youtube.com/api/timedtext?v=abc&fmt=json3');
  });
});

/* ------------------------------------------------------------------ adapter (fake youtubei.js, fake fetch) */

describe('createYouTube', () => {
  it('reads title, duration and the transcript panel without fetching timedtext', async () => {
    const { yt, calls } = fakeInnertube();
    const f = fakeFetch(500, '');
    const v = await createYouTube({ innertube: async () => yt, fetch: f.impl }).getVideo('dQw4w9WgXcQ');
    expect(calls).toEqual(['dQw4w9WgXcQ']);
    expect(v).toMatchObject({ videoId: 'dQw4w9WgXcQ', playable: true, title: 'The Krebs cycle', durationSeconds: 754, isLive: false, language: 'en-GB' });
    expect(v.segments).toEqual([
      { start: 3.2, end: 7.9, text: 'Today we look at the Krebs cycle' },
      { start: 7.91, end: 14.5, text: 'It runs in the matrix.' },
    ]);
    expect(f.urls).toHaveLength(0);
  });

  it('falls back to the caption track (json3, then XML) when the panel is missing', async () => {
    const { yt } = fakeInnertube({ transcript: new Error('Transcript panel not found') });
    const json = fakeFetch(200, JSON.stringify(JSON3));
    const v = await createYouTube({ innertube: async () => yt, fetch: json.impl }).getVideo('id');
    expect(json.urls[0]).toContain('lang=en-GB');
    expect(json.urls[0]).toContain('fmt=json3');
    expect(v.segments).toHaveLength(2);

    const xml = fakeFetch(200, XML_FORMAT1);
    expect((await createYouTube({ innertube: async () => yt, fetch: xml.impl }).getVideo('id')).segments).toHaveLength(2);
  });

  it('no caption tracks and no panel: empty segments (= no captions)', async () => {
    const { yt } = fakeInnertube({ transcript: new Error('none'), captions: undefined });
    const f = fakeFetch(200, '');
    const v = await createYouTube({ innertube: async () => yt, fetch: f.impl }).getVideo('id');
    expect(v.segments).toEqual([]);
    expect(v.language).toBeNull();
    expect(f.urls).toHaveLength(0);
  });

  it('an empty timedtext body or HTTP error is an error (retryable), not "no captions"', async () => {
    const { yt } = fakeInnertube({ transcript: [] });
    await expect(createYouTube({ innertube: async () => yt, fetch: fakeFetch(200, '').impl }).getVideo('id')).rejects.toThrow(/empty body/);
    await expect(createYouTube({ innertube: async () => yt, fetch: fakeFetch(429, 'slow down').impl }).getVideo('id')).rejects.toMatchObject({ status: 429 });
  });

  it('unplayable and live videos are reported without reading captions', async () => {
    const priv = fakeInnertube({ playability_status: { status: 'LOGIN_REQUIRED', reason: 'This video is private' } });
    const v = await createYouTube({ innertube: async () => priv.yt, fetch: fakeFetch(500, '').impl }).getVideo('id');
    expect(v).toMatchObject({ playable: false, unavailableReason: 'This video is private', segments: [] });

    const live = fakeInnertube({ basic_info: { title: 'Live', is_live: true } });
    expect(await createYouTube({ innertube: async () => live.yt }).getVideo('id')).toMatchObject({ playable: true, isLive: true, segments: [] });
    const upcoming = fakeInnertube({ playability_status: { status: 'LIVE_STREAM_OFFLINE', reason: 'Premieres soon' } });
    expect(await createYouTube({ innertube: async () => upcoming.yt }).getVideo('id')).toMatchObject({ isLive: true, durationSeconds: 754 });
  });
});

/* ------------------------------------------------------------------ SSRF guard */

describe('url guard', () => {
  it('flags private, loopback, link-local, CGNAT, reserved and mapped addresses', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
      '224.0.0.1', '255.255.255.255', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '2001:db8::1', 'not-an-ip']) {
      expect(isPrivateAddress(a), a).toBe(true);
    }
    for (const a of ['8.8.8.8', '172.32.0.1', '151.101.1.69', '2606:4700::6810:85e5', '::ffff:8.8.8.8']) expect(isPrivateAddress(a), a).toBe(false);
  });

  it('accepts only https on 443 whose every address is public', async () => {
    const lookup = (map: Record<string, string[]>) => async (host: string) => {
      if (!map[host]) throw new Error('ENOTFOUND');
      return map[host]!.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
    };
    const dns = lookup({ 'cdn.example.org': ['151.101.1.69'], 'mixed.example.org': ['151.101.1.69', '10.0.0.2'], 'meta.example.org': ['169.254.169.254'] });
    expect(await isPublicHttpsUrl('https://cdn.example.org/a.mp3', dns)).toBe(true);
    expect(await isPublicHttpsUrl('https://cdn.example.org:443/a.mp3', dns)).toBe(true);
    for (const url of ['http://cdn.example.org/a.mp3', 'https://cdn.example.org:8443/a.mp3', 'https://mixed.example.org/a.mp3',
      'https://meta.example.org/a.mp3', 'https://nx.example.org/a.mp3', 'https://8.8.8.8/a.mp3', 'https://u:p@cdn.example.org/a.mp3',
      'https://intranet/a.mp3', 'https://files.internal/a.mp3', 'nope']) {
      expect(await isPublicHttpsUrl(url, dns), url).toBe(false);
    }
  });
});
