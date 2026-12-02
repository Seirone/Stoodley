import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Mascot, OptionCard, Screen, Text } from '@/components';
import { STUDY_LEVELS } from '@/features/signup/data';
import { updateDraft, useOnboardingDraft } from '@/features/signup/onboarding-store';
import { QuestionHeader } from '@/features/signup/QuestionHeader';
import { useFirstName } from '@/hooks/use-auth';
import { colors, spacing } from '@/theme';

/** 07 Question 1 of 3: school level (single choice). */
export default function Level() {
  const router = useRouter();
  const name = useFirstName();
  const { studyLevel } = useOnboardingDraft();

  return (
    <Screen scroll footer={<Button label="Continue" disabled={!studyLevel} onPress={() => router.push('/onboarding/subjects')} />}>
      <QuestionHeader step={1} />
      <View style={styles.bubbleRow}>
        <Mascot size={72} />
        <Card padding={0} radius={18} style={styles.bubble}>
          <Text variant="p" weight="600" color={colors.text} style={styles.bubbleText}>
            Hi {name}! A few quick questions so I can build your plan.
          </Text>
        </Card>
      </View>
      <Text variant="h1" accessibilityRole="header">
        Where are you studying?
      </Text>
      <View style={styles.options}>
        {STUDY_LEVELS.map((l) => (
          <OptionCard key={l.value} label={l.label} icon={l.icon} selected={studyLevel === l.value} onPress={() => updateDraft({ studyLevel: l.value })} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  bubble: { flex: 1, borderBottomLeftRadius: 4 },
  bubbleText: { paddingVertical: spacing.md, paddingHorizontal: spacing.s14 },
  options: { gap: spacing.s10 },
});
