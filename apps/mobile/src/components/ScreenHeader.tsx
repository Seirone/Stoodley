import { useRouter } from 'expo-router';
import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, layout, spacing } from '@/theme';

import { IconButton } from './IconButton';
import { Text } from './Text';

export interface ScreenHeaderProps {
  /** Title text. Centred between the buttons, or left-aligned as an h1 when `large`. */
  title?: string;
  /** Replaces the title (for example a <Wordmark size={24} /> or a progress bar). */
  center?: ReactNode;
  /** Large left-aligned h1 title for tab roots ("Courses", "Library"). */
  large?: boolean;
  /** Show the back button (default false). Uses router.back() unless onBack is given. */
  back?: boolean;
  onBack?: () => void;
  /** Right slot (IconButton, Pill, text). A 44px spacer keeps the title centred when empty. */
  right?: ReactNode;
}

/** Top bar: back button, centred title or custom centre, right action. */
export const ScreenHeader = memo(function ScreenHeader({ title, center, large = false, back = false, onBack, right }: ScreenHeaderProps) {
  const router = useRouter();
  const goBack = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));

  if (large) {
    return (
      <View style={styles.row}>
        <Text variant="h1" style={styles.largeTitle} numberOfLines={1}>
          {title}
        </Text>
        {right}
      </View>
    );
  }
  return (
    <View style={styles.row}>
      {back ? <IconButton icon="chevron-left" label="Back" onPress={goBack} /> : <View style={styles.spacer} />}
      <View style={styles.center}>
        {center ?? (
          <Text variant="h2Heavy" numberOfLines={1} align="center">
            {title}
          </Text>
        )}
      </View>
      {right ?? <View style={styles.spacer} />}
    </View>
  );
});

export interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** "Continue studying" with a "See all" link on the right. */
export const SectionHeader = memo(function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View style={styles.section}>
      <Text variant="h2Heavy">{title}</Text>
      {actionLabel ? (
        <Text variant="field" weight="700" color={colors.link} onPress={onAction} accessibilityRole="link">
          {actionLabel}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: layout.iconButton },
  largeTitle: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  spacer: { width: layout.iconButton, height: layout.iconButton },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
