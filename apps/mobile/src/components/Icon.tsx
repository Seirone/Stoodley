import { Feather } from '@expo/vector-icons';
import { memo } from 'react';
import Svg, { Path } from 'react-native-svg';

import { colors } from '@/theme';

type FeatherName = keyof typeof Feather.glyphMap;

/** Hand-drawn line icons that Feather does not have. Paths are 24x24, stroke 2, round caps. */
const customPaths = {
  flame: ['M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z'],
  sparkle: ['M12 2.5 14.2 9.8 21.5 12 14.2 14.2 12 21.5 9.8 14.2 2.5 12 9.8 9.8Z'],
  cards: ['M5 8h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z', 'M7 4.5h12a2 2 0 0 1 2 2V16'],
  'graduation-cap': ['M22 10 12 5 2 10l10 5 10-5z', 'M6 12v5c3 3 9 3 12 0v-5'],
  lightbulb: ['M9 18h6M10 22h4', 'M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z'],
  school: ['M3 21h18M5 21V10l7-5 7 5v11', 'M9 21v-6h6v6'],
  youtube: ['M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M10 9l5 3-5 3z'],
  'play-solid': ['M8 5v14l11-7z'],
} as const;

/** Filled brand marks (Simple Icons, CC0), drawn as SVG so the app does not load a second icon font. */
const brandPaths = {
  apple:
    'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701',
  google:
    'M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z',
} as const;

export type CustomIconName = keyof typeof customPaths;
export type IconName = FeatherName | CustomIconName | 'apple' | 'google';

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  /** Fill the shape (flame, sparkle) instead of stroking only. */
  filled?: boolean;
}

/**
 * Line icon set: Feather (via @expo/vector-icons), plus flame, sparkle, cards, graduation-cap, lightbulb, school,
 * and the Apple and Google brand marks. Decorative by default (hidden from screen readers).
 */
export const Icon = memo(function Icon({ name, size = 20, color = colors.heading, filled = false }: IconProps) {
  if (name === 'apple' || name === 'google') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
        <Path d={brandPaths[name]} fill={color} />
      </Svg>
    );
  }
  if (name in customPaths) {
    const paths = customPaths[name as CustomIconName];
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no">
        {paths.map((d) => (
          <Path key={d} d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill={filled || name === 'play-solid' ? color : 'none'} />
        ))}
      </Svg>
    );
  }
  return <Feather name={name as FeatherName} size={size} color={color} accessibilityElementsHidden importantForAccessibility="no" />;
});
