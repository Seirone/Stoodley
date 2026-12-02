/**
 * Stoodley mobile theme. Built on @stoodley/tokens; every hex in the app lives here (or in @stoodley/tokens).
 * Import { colors, fonts, type, radius, spacing, shadow, layout } and never write a hex in a screen.
 */
import { brand, radius as tokenRadius, spacing as tokenSpacing, splashGradient } from '@stoodley/tokens';
import type { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  // brand (from @stoodley/tokens)
  purple: brand.purple,
  inkViolet: brand.inkViolet,
  outline: brand.outline,
  lavender: brand.lavender,
  lavenderBorder: brand.lavenderBorder,
  gold: brand.gold,
  pink: brand.pink,

  // text
  heading: '#2B1270',
  text: '#1F1147',
  body: '#5F5880',
  muted: '#6E6790',
  tagline: '#4A3A80',
  textSoft: '#4A4468',
  placeholder: '#A89FC8',
  link: '#4A1FB8',
  onDark: '#FFFFFF',
  onDarkSoft: '#D9CCFF',

  // surfaces and lines
  white: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceTint: '#F4EFFF',
  surfaceSoft: '#F6F2FF',
  tile: '#F1EBFF',
  segmentBg: '#EFE9FF',
  cardBorder: '#EEE7FF',
  border: '#E2D8FB',
  chipBorder: '#E6DDFB',
  divider: '#F0EAFF',
  radioBorder: '#D2C5F5',
  checkBorder: '#C9B8F5',
  toggleOff: '#D6CDEE',
  dotInactive: '#D5C8F7',
  /** Arrow circles and the purple course-colour swatch. */
  arrow: '#7A4DF0',
  focus: '#8B45F5',
  dark: '#120A2E',
  playerBg: '#1F1147',
  scrim: 'rgba(18,10,46,0.45)',

  // semantic
  flame: '#F59E0B',
  success: '#157A53',
  danger: '#C02B2B',
  dangerSoft: '#FDE4E4',
  dangerStrong: '#B42318',
  successSoft: '#EAF7F1',
  warnSoft: '#FFF3E0',
  warnText: '#8A4B00',
  warnIcon: '#B86A00',

  // mascot artwork
  mascot: {
    cheek: '#F59BC4',
    mouth: '#E5508F',
    tongue: '#FF9CC6',
    bow: '#7A3FF0',
    eyeWhite: '#F1ECFF',
    capBand: '#5A2FCF',
    capBoard: '#6A3BE0',
    capShine: '#9C7BFF',
    tasselStrand: '#C98A00',
  },
  sparkle: '#A57BFF',
} as const;

/** Soft accent families used for icon bubbles, pills and course colours. bg = tile, fg = icon/text, deep = text on bg. */
export const accents = {
  pink: { bg: '#FDE3EE', fg: '#B0306F', deep: '#8E2259' },
  blue: { bg: '#E1EBFD', fg: '#2560CC', deep: '#1D4FA8' },
  green: { bg: '#DDF3EA', fg: '#157A53', deep: '#0F4F36' },
  amber: { bg: '#FFF0C7', fg: '#8A5A00', deep: '#6B4600' },
  coral: { bg: '#FFE9DC', fg: '#B8452B', deep: '#8F3520' },
  teal: { bg: '#CFF0E1', fg: '#0E7C86', deep: '#0F4F36' },
  violet: { bg: '#F1EBFF', fg: '#4A1FB8', deep: '#3D1A9E' },
} as const;
export type AccentName = keyof typeof accents;
export type Accent = (typeof accents)[AccentName];

/** Course colour keys (core stores `courses.color` as a key into this map). */
export const courseColors: Record<string, Accent> = {
  violet: accents.violet,
  blue: accents.blue,
  green: accents.green,
  pink: accents.pink,
  amber: accents.amber,
  coral: accents.coral,
  teal: accents.teal,
};
export function courseColor(key: string | null | undefined): Accent {
  return (key && courseColors[key]) || accents.violet;
}

/** Screen background gradients (top to bottom). */
export const gradients = {
  screen: { colors: ['#ECE3FF', '#F8F5FF', '#FFFFFF'], locations: [0, 0.34, 1] },
  splash: { colors: [splashGradient[0], splashGradient[1]], locations: [0, 1] },
  paywall: { colors: ['#D9C8FF', '#EFE8FF', '#FFFFFF'], locations: [0, 0.36, 1] },
  appIcon: { colors: ['#F3ECFF', '#CDB6FF'], locations: [0, 1] },
  illustration: { colors: ['#FFFFFF', '#EDE4FF', '#E2D3FF'], locations: [0, 0.6, 1] },
} as const;
export type GradientName = keyof typeof gradients;

/**
 * Loaded font family names (see src/lib/fonts.ts). RN needs one family per weight.
 * Prefer the <Text> component (variants) over using these directly.
 */
export const fonts = {
  display: 'Baloo2_800ExtraBold', // tokens.fonts.display, weight 800 only
  body: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  label: 'PlusJakartaSans_700Bold',
  heading: 'PlusJakartaSans_800ExtraBold',
} as const;

export type FontWeightKey = '500' | '600' | '700' | '800';
const familyByWeight: Record<FontWeightKey, string> = {
  '500': fonts.body,
  '600': fonts.semibold,
  '700': fonts.label,
  '800': fonts.heading,
};
export function fontFamily(weight: FontWeightKey = '500'): string {
  return familyByWeight[weight];
}

/** Type scale from the design (Main spec). fontFamily already encodes the weight; do not also set fontWeight. */
export const type = {
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, letterSpacing: -0.7 },
  h1Large: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 37, letterSpacing: -0.8 },
  h2: { fontFamily: fonts.label, fontSize: 17, lineHeight: 22 },
  h2Heavy: { fontFamily: fonts.heading, fontSize: 17, lineHeight: 22 },
  title: { fontFamily: fonts.heading, fontSize: 15, lineHeight: 20 },
  p: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  pLarge: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  sm: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17 },
  lbl: { fontFamily: fonts.label, fontSize: 12, lineHeight: 16, letterSpacing: 0.72, textTransform: 'uppercase' },
  button: { fontFamily: fonts.label, fontSize: 16, lineHeight: 20 },
  buttonSmall: { fontFamily: fonts.label, fontSize: 15, lineHeight: 20 },
  chip: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  field: { fontFamily: fonts.label, fontSize: 13, lineHeight: 18 },
  input: { fontFamily: fonts.body, fontSize: 15, lineHeight: 20 },
  tab: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14 },
  stat: { fontFamily: fonts.heading, fontSize: 34, lineHeight: 37 },
} as const satisfies Record<string, TextStyle>;
export type TypeVariant = keyof typeof type;

export const radius = {
  ...tokenRadius,
  field: 16,
  option: 20,
  panel: 32,
  sheet: 28,
} as const;

export const spacing = { ...tokenSpacing, gutter: 20, screenGap: 16, xxxl: 48 } as const;

export const shadow = {
  card: { shadowColor: '#4A1FB8', shadowOpacity: 0.06, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 2 },
  float: { shadowColor: '#4A1FB8', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 4 },
  create: { shadowColor: '#3D1A9E', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
} as const satisfies Record<string, ViewStyle>;

export const layout = {
  /** Height of the tab bar row from the design (the app adds the bottom safe-area inset below it). */
  tabBarHeight: 88,
  buttonHeight: 54,
  buttonHeightSmall: 52,
  fieldHeight: 52,
  iconButton: 44,
  chipHeight: 36,
  chipHeightLarge: 40,
  /** Gap under the status-bar inset. The design uses 62 incl. status bar, i.e. inset + this. */
  topGap: 12,
  bottomGap: 34,
} as const;

/** Convert a '#RRGGBB' brand colour into an rgba() string for shadows and tints. */
export function withAlpha(hex: string, alpha: number): string {
  const n = hex.replace('#', '');
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
