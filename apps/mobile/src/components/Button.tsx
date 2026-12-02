import { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { colors, layout, radius, type, spacing } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'gold' | 'danger';
/** lg = 54px / 16px label (primary CTA), md = 52px / 15px label (secondary), sm = 44px compact. */
export type ButtonSize = 'lg' | 'md' | 'sm';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  trailingIcon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Stretch to the parent width (default true). Pass false inside rows with a fixed width. */
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const heights: Record<ButtonSize, number> = { lg: layout.buttonHeight, md: layout.buttonHeightSmall, sm: layout.iconButton };

const palette: Record<ButtonVariant, { bg: string; border: string; fg: string }> = {
  primary: { bg: colors.inkViolet, border: colors.inkViolet, fg: colors.white },
  secondary: { bg: colors.white, border: colors.border, fg: colors.heading },
  ghost: { bg: 'transparent', border: 'transparent', fg: colors.link },
  gold: { bg: colors.gold, border: colors.gold, fg: colors.outline },
  danger: { bg: colors.white, border: colors.dangerSoft, fg: colors.danger },
};

/** Pill button from the design. Primary is Ink Violet, secondary is white with a lavender border. */
export const Button = memo(function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  icon,
  trailingIcon,
  loading = false,
  disabled = false,
  fullWidth = true,
  style,
  accessibilityLabel,
}: ButtonProps) {
  const p = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        { height: heights[size], backgroundColor: p.bg, borderColor: p.border },
        variant === 'secondary' || variant === 'danger' ? styles.bordered : null,
        fullWidth ? styles.full : styles.auto,
        disabled ? styles.disabled : null,
        pressed ? styles.pressed : null,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={p.fg} /> : null}
          <Text variant={size === 'lg' ? 'button' : 'buttonSmall'} color={p.fg} numberOfLines={1} style={size === 'sm' ? styles.smallLabel : null}>
            {label}
          </Text>
          {trailingIcon ? <Icon name={trailingIcon} size={20} color={p.fg} /> : null}
        </>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.s10,
    paddingHorizontal: 18,
    borderWidth: 1.5,
  },
  bordered: { borderWidth: 1.5 },
  full: { alignSelf: 'stretch' },
  auto: { alignSelf: 'auto' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  smallLabel: { fontSize: type.chip.fontSize },
});
