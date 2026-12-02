import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { IconBubble, Text, type IconName } from '@/components';
import { colors, gradients, radius, shadow, type AccentName, spacing } from '@/theme';

/** Four-point sparkle star used on the splash screen. */
export const Sparkle = memo(function Sparkle({ size, fill, outlined = false }: { size: number; fill: string; outlined?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 1.5 14.6 9.4 22.5 12 14.6 14.6 12 22.5 9.4 14.6 1.5 12 9.4 9.4Z" fill={fill} stroke={outlined ? colors.outline : 'none'} strokeWidth={1.2} strokeLinejoin="round" />
    </Svg>
  );
});

/** Welcome illustration panel: 380px tall, 32px radius, radial lavender glow, white hairline border. */
export function IllustrationPanel({ children, style }: { children?: ReactNode; style?: object }) {
  const g = gradients.illustration;
  return (
    <View style={[styles.panel, style]}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" rx="70%" ry="70%">
            {g.colors.map((c, i) => (
              <Stop key={c} offset={`${g.locations[i] * 100}%`} stopColor={c} />
            ))}
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#glow)" />
      </Svg>
      {children}
    </View>
  );
}

export interface FloatTagProps {
  label: string;
  icon: IconName;
  accent?: AccentName;
  /** Dark tag (Ink Violet) with a white label, used for "30 flashcards". */
  dark?: boolean;
  position: { left?: number; right?: number; top: number };
}

/** Floating pill tag with a coloured icon bubble (welcome slide 1). */
export const FloatTag = memo(function FloatTag({ label, icon, accent = 'violet', dark = false, position }: FloatTagProps) {
  return (
    <View style={[styles.tag, shadow.float, dark ? styles.tagDark : null, position]}>
      <IconBubble icon={icon} size={30} accent={accent} background={dark ? colors.arrow : undefined} color={dark ? colors.white : undefined} />
      <Text variant="field" weight="700" color={dark ? colors.white : colors.heading}>
        {label}
      </Text>
    </View>
  );
});

/** Headline with one highlighted phrase (white on Ink Violet pill). */
export function Headline({ before, highlight, lead }: { before?: string; highlight: string; lead?: string }) {
  return (
    <View style={styles.headline}>
      {before ? (
        <Text variant="h1Large" accessibilityRole="header">
          {before}
        </Text>
      ) : null}
      <View style={styles.headlineRow}>
        {lead ? <Text variant="h1Large">{lead}</Text> : null}
        <View style={styles.highlight}>
          <Text variant="h1Large" color={colors.white}>
            {highlight}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** "or" / "or with email" divider with hairlines. */
export const OrDivider = memo(function OrDivider({ label }: { label: string }) {
  return (
    <View style={styles.or}>
      <View style={styles.rule} />
      <Text variant="field" weight="600" color={colors.muted}>
        {label}
      </Text>
      <View style={styles.rule} />
    </View>
  );
});

/** Inline link text (700, #4A1FB8). */
export function LinkText({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  return (
    <Text accessibilityRole="link" onPress={onPress} weight="700" color={colors.link} style={styles.link}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  panel: { height: 380, borderRadius: radius.panel, borderWidth: 1, borderColor: colors.white, overflow: 'hidden' },
  tag: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.s14,
  },
  tagDark: { backgroundColor: colors.inkViolet, borderColor: colors.inkViolet },
  headline: { gap: spacing.xxs },
  headlineRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  highlight: { backgroundColor: colors.inkViolet, borderRadius: 14, paddingHorizontal: spacing.s10, alignSelf: 'flex-start' },
  or: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
  link: { fontSize: 13 },
});
