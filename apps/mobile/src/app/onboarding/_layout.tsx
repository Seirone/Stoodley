import { Stack } from 'expo-router';

import { colors } from '@/theme';

/** Three onboarding questions (school level, subjects, goals). Answers live in features/signup/onboarding-store. */
export default function OnboardingLayout() {
  return <Stack screenOptions={{ headerShown: false, gestureEnabled: true, contentStyle: { backgroundColor: colors.white } }} />;
}
