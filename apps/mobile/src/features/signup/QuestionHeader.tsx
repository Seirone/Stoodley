import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { IconButton, SegmentedProgress, Text } from '@/components';
import { spacing } from '@/theme';

/** Top row of the onboarding questions: back, 3-segment progress, "1/3". */
export function QuestionHeader({ step }: { step: 1 | 2 | 3 }) {
  const router = useRouter();
  return (
    <View style={styles.row}>
      <IconButton icon="chevron-left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <SegmentedProgress total={3} filled={step} />
      <Text variant="sm" weight="700">
        {step}/3
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
