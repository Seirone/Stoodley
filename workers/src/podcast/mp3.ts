/**
 * MP3 helpers for joining the per-request audio parts of a podcast into one file.
 * Each ElevenLabs response is a standalone MP3 that may carry an ID3v2 tag at the start and an ID3v1
 * tag at the end; players can glitch on tags in the middle of a stream, so they are removed.
 */

/** Bytes occupied by an ID3v2 tag at the start of `buf` (0 when there is none). */
export function id3v2Length(buf: Buffer): number {
  if (buf.length < 10 || buf.toString('latin1', 0, 3) !== 'ID3') return 0;
  const size = [6, 7, 8, 9].reduce((n, i) => (n << 7) | ((buf[i] ?? 0) & 0x7f), 0);
  const footer = ((buf[5] ?? 0) & 0x10) !== 0 ? 10 : 0;
  const total = 10 + size + footer;
  return total <= buf.length ? total : 0;
}

/** Remove a leading ID3v2 tag (`head`) and a trailing 128-byte ID3v1 tag ("TAG"). */
export function stripId3(buf: Buffer, opts: { head: boolean } = { head: true }): Buffer {
  let start = 0;
  let end = buf.length;
  if (opts.head) start = id3v2Length(buf);
  if (end - start >= 128 && buf.toString('latin1', end - 128, end - 125) === 'TAG') end -= 128;
  return buf.subarray(start, end);
}

/** Concatenate MP3 parts: the first part keeps its header tag, the others lose theirs. */
export function concatMp3(parts: Buffer[]): Buffer {
  return Buffer.concat(parts.map((p, i) => stripId3(p, { head: i > 0 })));
}
