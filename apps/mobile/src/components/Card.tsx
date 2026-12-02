import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, shadow } from '@/theme';

export interface CardProps {
  children?: ReactNode;
  /** Default 16. */
  padding?: number;
  /** Default 24. */
  radius?: number;
  /** Fill colour override (for example inkViolet for the countdown card). */
  background?: string;
  /** Border colour override. */
  borderColor?: string;
  /** Drop the soft shadow (rows inside lists). */
  flat?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** White card: 1px #EEE7FF border, 24px radius, 16px padding, soft violet shadow. Pressable when onPress is set. */
export const Card = memo(function Card({ children, padding = 16, radius: r = radius.card, background = colors.white, borderColor = colors.cardBorder, flat = false, onPress, accessibilityLabel, style }: CardProps) {
  const base: StyleProp<ViewStyle> = [styles.card, flat ? null : shadow.card, { paddingTop: padding, paddingRight: padding, paddingBottom: padding, paddingLeft: padding, borderRadius: r, backgroundColor: background, borderColor }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [base, pressed ? styles.pressed : null]}>
      {children}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  pressed: { opacity: 0.92 },
});
