import { Platform } from 'react-native';

import { brand } from '@stoodley/tokens';

// Brand palette from the Stoodley design files (shared with the web app).
export const Colors = {
  primary: brand.purple,
  primaryLight: '#A57BFF',
  primarySoft: brand.lavender,
  ink: brand.outline, // logo outline colour
  text: brand.outline,
  textMuted: '#6B5B8C',
  background: '#F6F2FF',
  card: '#FFFFFF',
  border: brand.lavenderBorder,
  gold: brand.gold,
  goldSoft: '#FEF6D3',
  pink: brand.pink,
  pinkSoft: '#FCE7F3',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
} as const;

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { sm: 10, md: 16, lg: 24, pill: 999 } as const;

export const Fonts = {
  rounded: Platform.select({ ios: 'ui-rounded', default: undefined }),
};

export const SubjectColors: Record<string, string> = {
  Math: '#7C3AED',
  Science: '#0EA5E9',
  English: '#EC4899',
  History: '#D97706',
  Art: '#16A34A',
};

export const subjectColor = (subject: string) => SubjectColors[subject] ?? Colors.primary;
