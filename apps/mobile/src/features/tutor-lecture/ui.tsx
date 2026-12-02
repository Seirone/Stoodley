import { memo, type ReactNode } from 'react';
import { Alert, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { Text } from '@/components';
import { colors, radius, spacing } from '@/theme';

/** Filled glyphs that Feather only draws as outlines. */
export type GlyphName = 'play' | 'pause' | 'stop' | 'bookmark';

export interface GlyphProps {
  name: GlyphName;
  size?: number;
  color?: string;
}

export const Glyph = memo(function Glyph({ name, size = 20, color = colors.white }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {name === 'play' ? <Path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" fill={color} /> : null}
      {name === 'pause' ? (
        <>
          <Rect x={5.5} y={4} width={4.5} height={16} rx={1.5} fill={color} />
          <Rect x={14} y={4} width={4.5} height={16} rx={1.5} fill={color} />
        </>
      ) : null}
      {name === 'stop' ? <Rect x={4} y={4} width={16} height={16} rx={3} fill={color} /> : null}
      {name === 'bookmark' ? <Path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" fill={color} /> : null}
    </Svg>
  );
});

/** Uppercase section label ("Hosts", "Length", "Style"). */
export const SectionLabel = memo(function SectionLabel({ children }: { children: string }) {
  return <Text variant="lbl">{children}</Text>;
});

/** Round tinted badge for file types ("M4A", "PDF"). */
export const FileBadge = memo(function FileBadge({ label, background, color }: { label: string; background: string; color: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <Text variant="sm" weight="800" color={color} style={styles.badgeText}>
        {label}
      </Text>
    </View>
  );
});

/** A short inline note ("coming soon", validation) shown inside a screen. */
export function InlineNote({ children, tone = 'info', style }: { children: ReactNode; tone?: 'info' | 'error'; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.note, tone === 'error' ? styles.noteError : null, style]}>
      <Text variant="sm" weight="600" color={tone === 'error' ? colors.danger : colors.body}>
        {children}
      </Text>
    </View>
  );
}

/** Confirm dialog that also works on web (Alert.alert is a no-op there). */
export function confirmAction(title: string, message: string, confirmLabel: string, onConfirm: () => void, destructive = false): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}

const styles = StyleSheet.create({
  badge: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 10, lineHeight: 12 },
  note: { backgroundColor: colors.tile, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  noteError: { backgroundColor: colors.dangerSoft },
});
