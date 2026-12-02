import { Stack } from 'expo-router';

import { colors } from '@/theme';

/**
 * Signed-in, onboarded area. Every route outside the tab bar is a pushed screen in this stack.
 * Builders add their routes as files next to this layout; only `create` needs special presentation (sheet).
 */
export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="create" options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
    </Stack>
  );
}
