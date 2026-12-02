import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, Screen, Text, TextField } from '@/components';
import { SUBJECT_SUGGESTIONS } from '@/features/signup/data';
import { updateDraft, useOnboardingDraft } from '@/features/signup/onboarding-store';
import { QuestionHeader } from '@/features/signup/QuestionHeader';
import { spacing } from '@/theme';

/** 08 Question 2 of 3: subjects (multi choice, search, add your own). */
export default function Subjects() {
  const router = useRouter();
  const { subjects } = useOnboardingDraft();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState('');

  // Suggestions plus anything the learner added, in a stable order.
  const all = useMemo(() => [...SUBJECT_SUGGESTIONS, ...subjects.filter((s) => !(SUBJECT_SUGGESTIONS as readonly string[]).includes(s))], [subjects]);
  const visible = all.filter((s) => s.toLowerCase().includes(query.trim().toLowerCase()));

  const toggle = (s: string) => updateDraft({ subjects: subjects.includes(s) ? subjects.filter((x) => x !== s) : [...subjects, s] });

  const addCustom = () => {
    const value = custom.trim().slice(0, 60);
    if (value && !subjects.includes(value) && subjects.length < 30) updateDraft({ subjects: [...subjects, value] });
    setCustom('');
    setAdding(false);
  };

  return (
    <Screen
      scroll
      keyboard
      footer={
        <View style={styles.footer}>
          <Text variant="sm" weight="600" align="center">
            {subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'} selected
          </Text>
          <Button label="Continue" onPress={() => router.push('/onboarding/goals')} />
        </View>
      }>
      <QuestionHeader step={2} />
      <View>
        <Text variant="h1" accessibilityRole="header">
          Which subjects are you taking?
        </Text>
        <Text variant="p" style={{ marginTop: spacing.s6 }}>
          Pick all that apply. You can add courses later.
        </Text>
      </View>
      <TextField icon="search" pill placeholder="Search subjects" value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" />
      <View style={styles.wrap}>
        {visible.map((s) => (
          <Chip key={s} label={s} size="lg" showCheck selected={subjects.includes(s)} onPress={() => toggle(s)} />
        ))}
        {adding ? null : <Chip label="Add another" size="lg" dashed icon="plus" onPress={() => setAdding(true)} />}
      </View>
      {adding ? (
        <View style={styles.addRow}>
          <TextField placeholder="Subject name" value={custom} onChangeText={setCustom} autoFocus maxLength={60} returnKeyType="done" onSubmitEditing={addCustom} containerStyle={{ flex: 1 }} />
          <Button label="Add" size="md" fullWidth={false} onPress={addCustom} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { gap: spacing.md },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
});
