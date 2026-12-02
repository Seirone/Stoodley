import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, gradients, layout, spacing, type GradientName } from '@/theme';

export interface ScreenProps {
  children?: ReactNode;
  /** Scroll the body (default false: a fixed column that fills the screen). */
  scroll?: boolean;
  /** Background gradient (default 'screen'); 'none' = flat white. */
  background?: GradientName | 'none';
  /** The screen sits inside the tab bar: no bottom safe-area padding (the bar already adds it). */
  tabs?: boolean;
  /** Horizontal gutter of 20 and top inset (default true). Pass false for edge-to-edge content. */
  padded?: boolean;
  /** Gap between children (default 16, as in the design). */
  gap?: number;
  /** Content pinned under the scroll area (primary CTA). Gets the bottom safe-area padding. */
  footer?: ReactNode;
  /** Wrap in a KeyboardAvoidingView (forms). */
  keyboard?: boolean;
  /** Pull-to-refresh (scroll screens only). */
  onRefresh?: () => void;
  refreshing?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Screen chrome shared by every screen: gradient background, safe-area padding, 20px gutters, 16px gap.
 * Replaces the design's `.bd` (padding 62 20 104 / 34) and the phone frame.
 */
export function Screen({ children, scroll = false, background = 'screen', tabs = false, padded = true, gap = spacing.screenGap, footer, keyboard = false, onRefresh, refreshing = false, contentStyle }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const top = padded ? insets.top + layout.topGap : 0;
  const bottom = tabs ? spacing.lg : Math.max(insets.bottom, layout.bottomGap);
  const side = padded ? spacing.gutter : 0;

  const body = scroll ? (
    <ScrollView
      style={styles.fill}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[{ paddingTop: top, paddingHorizontal: side, paddingBottom: footer ? spacing.lg : bottom, gap }, contentStyle]}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.purple} /> : undefined}>
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.fill, { paddingTop: top, paddingHorizontal: side, paddingBottom: footer ? spacing.lg : bottom, gap }, contentStyle]}>{children}</View>
  );

  const content = (
    <>
      {body}
      {footer ? <View style={{ paddingHorizontal: side, paddingBottom: bottom, paddingTop: spacing.sm }}>{footer}</View> : null}
    </>
  );

  return (
    <View style={styles.root}>
      {background === 'none' ? null : (
        <LinearGradient colors={gradients[background].colors as unknown as [string, string, ...string[]]} locations={gradients[background].locations as unknown as [number, number, ...number[]]} style={StyleSheet.absoluteFill} />
      )}
      {keyboard ? (
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  fill: { flex: 1 },
});
