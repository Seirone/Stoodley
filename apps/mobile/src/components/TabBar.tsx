import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout, radius, shadow, spacing } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type TabKey = 'home' | 'courses' | 'library' | 'profile';

const tabs: { key: TabKey; label: string; icon: IconName }[] = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'courses', label: 'Courses', icon: 'book-open' },
  { key: 'library', label: 'Library', icon: 'layers' },
  { key: 'profile', label: 'Profile', icon: 'user' },
];

export interface TabBarProps {
  /** Which tab is selected. */
  active: TabKey;
  onTabPress: (tab: TabKey) => void;
  /** The centre Create button has no active state; it opens the create sheet. */
  onCreatePress: () => void;
}

function TabItem({ tab, active, onPress }: { tab: (typeof tabs)[number]; active: boolean; onPress: (tab: TabKey) => void }) {
  const color = active ? colors.inkViolet : colors.muted;
  return (
    <Pressable accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: active }} onPress={() => onPress(tab.key)} style={styles.item}>
      <Icon name={tab.icon} size={24} color={color} />
      <Text variant="tab" color={color}>
        {tab.label}
      </Text>
    </Pressable>
  );
}

/** The designed bottom bar: Home, Courses, [Create], Library, Profile. 88px plus the bottom safe-area inset. */
export const TabBar = memo(function TabBar({ active, onTabPress, onCreatePress }: TabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { height: layout.tabBarHeight + insets.bottom }]} accessibilityRole="tablist">
      <TabItem tab={tabs[0]} active={active === 'home'} onPress={onTabPress} />
      <TabItem tab={tabs[1]} active={active === 'courses'} onPress={onTabPress} />
      <Pressable accessibilityRole="button" accessibilityLabel="Create" onPress={onCreatePress} style={({ pressed }) => [styles.create, pressed ? styles.createPressed : null]}>
        <Icon name="plus" size={26} color={colors.white} />
      </Pressable>
      <TabItem tab={tabs[2]} active={active === 'library'} onPress={onTabPress} />
      <TabItem tab={tabs[3]} active={active === 'profile'} onPress={onTabPress} />
    </View>
  );
});

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    paddingTop: spacing.s10,
    paddingHorizontal: spacing.s6,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
  },
  item: { width: 64, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xs },
  create: {
    width: 58,
    height: 58,
    marginTop: -spacing.gutter,
    borderRadius: radius.pill,
    borderWidth: 4,
    borderColor: colors.white,
    backgroundColor: colors.inkViolet,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.create,
  },
  createPressed: { opacity: 0.9, transform: [{ scale: 0.96 }] },
});
