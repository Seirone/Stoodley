import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { accents, colors, layout, radius, type AccentName, spacing } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  /** Show a check icon when selected (subject chips). */
  showCheck?: boolean;
  /** Dashed border, link colour ("Add another"). */
  dashed?: boolean;
  /** md = 36px (filters), lg = 40px (onboarding). */
  size?: 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

/** Pill chip / filter. Selected = Ink Violet with white text. */
export const Chip = memo(function Chip({ label, selected = false, onPress, icon, showCheck = false, dashed = false, size = 'md', style }: ChipProps) {
  const fg = selected ? colors.white : dashed ? colors.link : colors.heading;
  const large = size === 'lg';
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          height: large ? layout.chipHeightLarge : layout.chipHeight,
          paddingHorizontal: large ? spacing.lg : spacing.s14,
          borderWidth: large ? 1.5 : 1,
          backgroundColor: selected ? colors.inkViolet : colors.white,
          borderColor: selected ? colors.inkViolet : colors.chipBorder,
          borderStyle: dashed ? 'dashed' : 'solid',
        },
        pressed ? styles.pressed : null,
        style,
      ]}>
      {selected && showCheck ? <Icon name="check" size={16} color={fg} /> : null}
      {icon ? <Icon name={icon} size={16} color={fg} /> : null}
      <Text variant="chip" color={fg} numberOfLines={1} style={large ? styles.large : null}>
        {label}
      </Text>
    </Pressable>
  );
});

export type PillTone = AccentName | 'gold' | 'dark' | 'neutral';

const pillColors: Record<PillTone, { bg: string; fg: string }> = {
  pink: { bg: accents.pink.bg, fg: accents.pink.fg },
  blue: { bg: accents.blue.bg, fg: accents.blue.fg },
  green: { bg: accents.green.bg, fg: accents.green.fg },
  amber: { bg: accents.amber.bg, fg: accents.amber.deep },
  coral: { bg: accents.coral.bg, fg: accents.coral.fg },
  teal: { bg: accents.teal.bg, fg: accents.teal.fg },
  violet: { bg: accents.violet.bg, fg: accents.violet.fg },
  gold: { bg: colors.gold, fg: colors.outline },
  dark: { bg: colors.inkViolet, fg: colors.white },
  neutral: { bg: colors.segmentBg, fg: colors.body },
};

export interface PillProps {
  label: string;
  tone?: PillTone;
  style?: StyleProp<ViewStyle>;
}

/** Small status pill: "Ready", "9 days", "STOODLEY PRO". 11px 800, fully rounded. */
export const Pill = memo(function Pill({ label, tone = 'violet', style }: PillProps) {
  const c = pillColors[tone];
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }, style]}>
      <Text variant="sm" weight="800" color={c.fg} style={styles.pillText}>
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  chip: { borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s6, alignSelf: 'flex-start' },
  pressed: { opacity: 0.88 },
  large: { fontSize: 14, lineHeight: 19 },
  pill: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, lineHeight: 14 },
});
