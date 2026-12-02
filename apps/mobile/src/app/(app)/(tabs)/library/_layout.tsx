import { Stack } from 'expo-router';

import { colors } from '@/theme';

/** Nested stack so the tab bar stays visible on these screens. */
export default function Layout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }} />;
}
