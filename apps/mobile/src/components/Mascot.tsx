import { memo } from 'react';
import Svg, { Circle, Ellipse, Path, Polygon, Rect } from 'react-native-svg';

import { colors } from '@/theme';

const m = colors.mascot;
const ink = colors.outline;

/** The mascot artwork in its own 160x160 coordinate space (viewBox "0 -6 160 160"). Used by Mascot and Wordmark. */
export const MascotShapes = memo(function MascotShapes() {
  return (
    <>
      <Ellipse cx={34} cy={126} rx={12} ry={6} fill={m.cheek} opacity={0.75} />
      <Ellipse cx={126} cy={126} rx={12} ry={6} fill={m.cheek} opacity={0.75} />
      <Path d="M60 118 Q80 146 100 118 Q80 124 60 118 Z" fill={m.mouth} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
      <Path d="M70 131 Q80 137 90 131" fill="none" stroke={m.tongue} strokeWidth={3} strokeLinecap="round" />
      <Rect x={74} y={80} width={12} height={8} rx={3} fill={m.bow} stroke={ink} strokeWidth={3} />
      <Circle cx={48} cy={86} r={31} fill={colors.purple} stroke={ink} strokeWidth={4} />
      <Circle cx={112} cy={86} r={31} fill={colors.purple} stroke={ink} strokeWidth={4} />
      <Circle cx={48} cy={86} r={21} fill={m.eyeWhite} stroke={ink} strokeWidth={3} />
      <Circle cx={112} cy={86} r={21} fill={m.eyeWhite} stroke={ink} strokeWidth={3} />
      <Circle cx={53} cy={90} r={11.5} fill={ink} />
      <Circle cx={107} cy={90} r={11.5} fill={ink} />
      <Circle cx={57} cy={85} r={4.2} fill={colors.white} />
      <Circle cx={111} cy={85} r={4.2} fill={colors.white} />
      <Circle cx={49} cy={95} r={1.8} fill={colors.white} />
      <Circle cx={103} cy={95} r={1.8} fill={colors.white} />
      <Path d="M56 50 Q84 66 120 46 L118 60 Q86 76 60 62 Z" fill={m.capBand} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
      <Polygon points="34,40 98,10 150,24 88,58" fill={m.capBoard} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
      <Path d="M60 34 L98 17" fill="none" stroke={m.capShine} strokeWidth={3} strokeLinecap="round" />
      <Path d="M94 32 Q56 26 40 50 L38 64" fill="none" stroke={colors.gold} strokeWidth={4.5} strokeLinecap="round" />
      <Circle cx={94} cy={32} r={5.5} fill={colors.gold} stroke={ink} strokeWidth={2.5} />
      <Path d="M31 62 L45 62 L48 84 L28 84 Z" fill={colors.gold} stroke={ink} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M35 68 L34 82 M41 68 L42 82" fill="none" stroke={m.tasselStrand} strokeWidth={2} strokeLinecap="round" />
    </>
  );
});

export interface MascotProps {
  /** Width and height in px (design range 16 to 600; the smallest used in the design is 26). */
  size?: number;
  /** Hide from screen readers when adjacent text already says it. Default true. */
  decorative?: boolean;
}

/** The Stoodley mascot: one fixed illustration, no variants. */
export const Mascot = memo(function Mascot({ size = 240, decorative = true }: MascotProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 -6 160 160"
      accessibilityRole="image"
      accessibilityLabel="Stoodley mascot"
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}>
      <MascotShapes />
    </Svg>
  );
});
