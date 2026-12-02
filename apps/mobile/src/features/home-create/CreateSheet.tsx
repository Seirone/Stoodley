import { useRouter } from 'expo-router';
import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Icon, Mascot, Text, type IconName } from '@/components';
import { colors, layout, radius, type AccentName, spacing } from '@/theme';

import { IconTile } from './parts';

interface Option {
  label: string;
  sub: string;
  icon: IconName;
  accent: AccentName;
  href: string;
}

const OPTIONS: readonly Option[] = [
  { label: 'Upload PDF or slides', sub: 'PDF, PPTX, DOCX, up to 200 pages', icon: 'file', accent: 'pink', href: '/upload?source=files' },
  { label: 'Record lecture', sub: 'Live transcript, notes after class', icon: 'mic', accent: 'coral', href: '/lectures/record' },
  { label: 'Paste YouTube link', sub: 'Or upload a video / recording', icon: 'link', accent: 'blue', href: '/upload?source=youtube' },
  { label: 'Add notes', sub: 'Type or paste your own text', icon: 'edit-2', accent: 'amber', href: '/upload?source=notes' },
  { label: 'Scan photo', sub: 'Whiteboards, handouts, textbook pages', icon: 'camera', accent: 'green', href: '/upload?source=scan' },
];

const OptionRow = memo(function OptionRow({ option, onPress }: { option: Option; onPress: (href: string) => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={option.label} onPress={() => onPress(option.href)} style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}>
      <IconTile icon={option.icon} accent={option.accent} />
      <View style={styles.rowText}>
        <Text variant="pLarge" weight="700" color={colors.text}>
          {option.label}
        </Text>
        <Text variant="sm">{option.sub}</Text>
      </View>
      <Icon name="chevron-right" size={20} color={colors.muted} />
    </Pressable>
  );
});

/** Design 12: "Add study material" bottom sheet over Home. The route is a transparent modal, so Home shows through the scrim. */
export function CreateSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/home')), [router]);
  // replace: the sheet is swapped for the destination, so Back from there returns to Home, not to the sheet.
  const open = useCallback((href: string) => router.replace(href), [router]);

  return (
    <View style={styles.root}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.scrim} onPress={close} />
      <Animated.View entering={SlideInDown.duration(260)} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, layout.bottomGap) }]}>
        <View style={styles.grabber} />
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text variant="h1" style={styles.title}>
              Add study material
            </Text>
            <Text variant="sm" style={styles.subtitle}>
              Stoodley turns it into study tools
            </Text>
          </View>
          <Mascot size={56} />
        </View>
        {OPTIONS.map((o) => (
          <OptionRow key={o.label} option={o} onPress={open} />
        ))}
        <Button label="Cancel" variant="secondary" size="md" onPress={close} style={styles.cancel} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel, paddingTop: spacing.md, paddingHorizontal: spacing.gutter, gap: spacing.s6 },
  grabber: { width: 40, height: 5, borderRadius: 5, backgroundColor: colors.dotInactive, alignSelf: 'center', marginBottom: spacing.s10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerText: { flex: 1 },
  title: { fontSize: 20, lineHeight: 26, letterSpacing: 0 },
  subtitle: { marginTop: spacing.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14, paddingVertical: spacing.s10, paddingHorizontal: spacing.xs },
  rowText: { flex: 1 },
  pressed: { opacity: 0.7 },
  cancel: { marginTop: spacing.sm },
});
