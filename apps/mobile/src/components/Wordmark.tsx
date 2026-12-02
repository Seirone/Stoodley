import { memo } from 'react';
import Svg, { Text as SvgText } from 'react-native-svg';

import { colors, fonts } from '@/theme';

import { MascotShapes } from './Mascot';

// Advance widths of Baloo 2 ExtraBold in em (measured from the font file).
const ST_EM = 0.948;
const DLEY_EM = 1.97;

export interface WordmarkProps {
  /** Font size in px; everything else scales from it (design range 16 to 300). */
  size?: number;
}

/**
 * "St" + mascot as the double o + "dley", Baloo 2 ExtraBold, purple fill with a dark outline.
 * Drawn as one SVG: the outline is a wider stroked copy behind the fill (React Native text has no stroke).
 */
export const Wordmark = memo(function Wordmark({ size = 96 }: WordmarkProps) {
  const s = size;
  const ms = Math.round(s * 1.45);
  const stroke = Math.max(1, Math.round(s / 32));
  const tuck = Math.round(s * 0.06);
  const pad = stroke;
  const stX = pad;
  const mascotX = stX + ST_EM * s - tuck;
  const dleyX = mascotX + ms - tuck;
  const width = Math.ceil(dleyX + DLEY_EM * s + pad);
  const height = ms + pad * 2;
  const baseline = pad + (ms - s) / 2 + s * 0.777;
  const common = { fontFamily: fonts.display, fontSize: s, letterSpacing: -0.01 * s, y: baseline } as const;
  const outline = { fill: colors.outline, stroke: colors.outline, strokeWidth: stroke * 2, strokeLinejoin: 'round' } as const;

  return (
    <Svg width={width} height={height} accessibilityRole="image" accessibilityLabel="Stoodley">
      <SvgText {...common} {...outline} x={stX}>
        St
      </SvgText>
      <SvgText {...common} {...outline} x={dleyX}>
        dley
      </SvgText>
      <SvgText {...common} x={stX} fill={colors.purple}>
        St
      </SvgText>
      <SvgText {...common} x={dleyX} fill={colors.purple}>
        dley
      </SvgText>
      <Svg x={mascotX} y={pad} width={ms} height={ms} viewBox="0 -6 160 160">
        <MascotShapes />
      </Svg>
    </Svg>
  );
});
