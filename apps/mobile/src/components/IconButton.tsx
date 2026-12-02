import { memo } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { accents, colors, layout, radius, spacing, type AccentName } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface IconButtonProps {
  icon: IconName;
  /** Required: the accessible name ("Back", "Close", "Notifications"). */
  label: string;
  onPress?: () => void;
  /** outline = white with border (default), solid = Ink Violet with a white icon. */
  variant?: 'outline' | 'solid' | 'plain';
  size?: number;
  style?: StyleProp<ViewStyle>;
  /** Count badge (for example unread notifications). 0 or undefined hides it; above 9 shows 9+. */
  badge?: number;
}

/** 44px round icon button (design `.ib`). */
export const IconButton = memo(function IconButton({ icon, label, onPress, variant = 'outline', size = layout.iconButton, style, badge }: IconButtonProps) {
  const solid = variant === 'solid';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        { width: size, height: size },
        variant === 'outline' ? styles.outline : null,
        solid ? styles.solid : null,
        pressed ? styles.pressed : null,
        style,
      ]}>
      <Icon name={icon} size={20} color={solid ? colors.white : colors.heading} />
      {badge ? (
        <View style={styles.badge}>
          <Text variant="sm" weight="800" color={colors.white} style={styles.badgeText}>
            {badge > 9 ? '9+' : String(badge)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
});

export interface IconBubbleProps {
  icon: IconName;
  /** Accent family for tile and icon colours (default violet). */
  accent?: AccentName;
  /** Override the tile fill (for example inkViolet when selected). */
  background?: string;
  color?: string;
  size?: number;
  /** Round (default) or rounded-square tile (option rows use radius 14). */
  shape?: 'circle' | 'tile';
}

/** Coloured round icon bubble used on tags, rows and tiles (30, 38 or 42px). */
export const IconBubble = memo(function IconBubble({ icon, accent = 'violet', background, color, size = 38, shape = 'circle' }: IconBubbleProps) {
  const a = accents[accent];
  return (
    <View style={[styles.bubble, { width: size, height: size, borderRadius: shape === 'circle' ? radius.pill : 14, backgroundColor: background ?? a.bg }]}>
      <Icon name={icon} size={Math.round(size * 0.5)} color={color ?? a.fg} />
    </View>
  );
});

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  outline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder },
  solid: { backgroundColor: colors.inkViolet },
  pressed: { opacity: 0.85 },
  bubble: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -spacing.xs, right: -spacing.xs, minWidth: 20, height: 20, paddingHorizontal: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.danger, borderWidth: 2, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, lineHeight: 14 },
});
