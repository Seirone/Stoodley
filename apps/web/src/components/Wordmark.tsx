import { MascotShapes } from './Mascot';

// Advance widths of Baloo 2 ExtraBold in em (measured from the font file).
const ST_EM = 0.948;
const DLEY_EM = 1.97;

/** "St" + mascot as the double o + "dley": Baloo 2 ExtraBold, purple fill with a dark outline. `size` is the font size in px. */
export function Wordmark({ size = 30 }: { size?: number }) {
  const s = size;
  const ms = Math.round(s * 1.45);
  const stroke = Math.max(1, Math.round(s / 32));
  const tuck = Math.round(s * 0.06);
  const pad = stroke;
  const mascotX = pad + ST_EM * s - tuck;
  const dleyX = mascotX + ms - tuck;
  const width = Math.ceil(dleyX + DLEY_EM * s + pad);
  const height = ms + pad * 2;
  const y = pad + (ms - s) / 2 + s * 0.777;
  const text = { fontFamily: 'var(--font-display)', fontSize: s, fontWeight: 800, letterSpacing: -0.01 * s, y } as const;
  return (
    <svg width={width} height={height} role="img" aria-label="Stoodley">
      <g fill="#2A0F5C" stroke="#2A0F5C" strokeWidth={stroke * 2} strokeLinejoin="round">
        <text {...text} x={pad}>St</text>
        <text {...text} x={dleyX}>dley</text>
      </g>
      <g fill="#8B45F5">
        <text {...text} x={pad}>St</text>
        <text {...text} x={dleyX}>dley</text>
      </g>
      <svg x={mascotX} y={pad} width={ms} height={ms} viewBox="0 -6 160 160">
        <MascotShapes />
      </svg>
    </svg>
  );
}
