import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, OptionCard, Screen, SegmentedControl, Text } from '@/components';
import { DAILY_MINUTES, GOALS } from '@/features/signup/data';
import { draftToInput, getDraft, resetDraft, updateDraft, useOnboardingDraft } from '@/features/signup/onboarding-store';
import { QuestionHeader } from '@/features/signup/QuestionHeader';
import { useAuth } from '@/hooks/use-auth';
import { useMutation } from '@/hooks/use-mutation';
import { colors, spacing } from '@/theme';

/** 09 Question 3 of 3: goals (multi choice) and the daily study goal. "Build my plan" saves onboarding. */
export default function Goals() {
  const router = useRouter();
  const { completeOnboarding } = useAuth();
  const { goals, dailyMinutes } = useOnboardingDraft();
  const save = useMutation(completeOnboarding);

  const toggle = (g: (typeof GOALS)[number]['value']) => updateDraft({ goals: goals.includes(g) ? goals.filter((x) => x !== g) : [...goals, g] });

  const build = async () => {
    const res = await save.run(draftToInput(getDraft()));
    if (!res.ok) return;
    resetDraft();
    router.replace('/paywall?from=onboarding');
  };

  return (
    <Screen
      scroll
      footer={
        <View style={styles.footer}>
          {save.error ? (
            <Text variant="p" weight="600" color={colors.danger} align="center" accessibilityRole="alert">
              {save.error}
            </Text>
          ) : null}
          <Button label="Build my plan" loading={save.loading} onPress={build} />
        </View>
      }>
      <QuestionHeader step={3} />
      <View>
        <Text variant="h1" accessibilityRole="header">
          What are your goals?
        </Text>
        <Text variant="p" style={{ marginTop: spacing.s6 }}>
          We&apos;ll tune your study plan around them.
        </Text>
      </View>
      <View style={styles.options}>
        {GOALS.map((g) => (
          <OptionCard key={g.value} label={g.label} icon={g.icon} control="checkbox" selected={goals.includes(g.value)} onPress={() => toggle(g.value)} />
        ))}
      </View>
      <Text variant="title" weight="800" style={styles.sub}>
        Daily study goal
      </Text>
      <SegmentedControl options={DAILY_MINUTES} value={dailyMinutes} onChange={(v) => updateDraft({ dailyMinutes: v })} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { gap: spacing.s10 },
  sub: { marginTop: spacing.s6 },
  footer: { gap: spacing.s10 },
});
