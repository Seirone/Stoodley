import { Stack } from 'expo-router';

import { colors } from '@/theme';

/** Signed-out screens: welcome slides, sign up, log in. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }} />;
}
