import type { DbStudySetKind } from '@stoodley/core';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, Chip, Text, TextField } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { invalidateQueries } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { colors, spacing } from '@/theme';

import { addPlannerSession } from './actions';
import type { CourseLite } from './demo';
import { dayLabel, timeLabel } from './format';
import { Sheet } from './Sheet';

const KINDS: readonly { value: DbStudySetKind; label: string }[] = [
  { value: 'quiz', label: 'Quiz' },
  { value: 'flashcards', label: 'Flashcards' },
  { value: 'lesson', label: 'Lesson' },
  { value: 'notes', label: 'Notes' },
];
const DURATIONS = [15, 25, 45, 60] as const;
const TIMES = Array.from({ length: 16 }, (_, i) => `${String(i + 7).padStart(2, '0')}:00:00`);

export interface AddSessionSheetProps {
  visible: boolean;
  day: string;
  courses: readonly CourseLite[];
  onClose: () => void;
}

/** Form for a manual study session (not in the design; uses addSession from core). */
export function AddSessionSheet({ visible, day, courses, onClose }: AddSessionSheetProps) {
  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState<string | null>(null);
  const [kind, setKind] = useState<DbStudySetKind>('quiz');
  const [minutes, setMinutes] = useState<number>(25);
  const [time, setTime] = useState<string>('16:00:00');
  const save = useMutation(addPlannerSession);

  const chosenCourse = courseId ?? courses[0]?.id ?? null;
  const canSave = title.trim().length > 0 && chosenCourse !== null;

  const submit = async () => {
    if (!chosenCourse) return;
    const res = await save.run(client, { course_id: chosenCourse, day, kind, title: title.trim(), duration_minutes: minutes, start_time: time });
    if (res.ok) {
      invalidateQueries('planner');
      invalidateQueries('dashboard');
      setTitle('');
      onClose();
    }
  };

  return (
    <Sheet visible={visible} title={`Add session · ${dayLabel(day)}`} onClose={onClose}>
      <TextField label="Topic" placeholder="Derivative rules" value={title} onChangeText={setTitle} maxLength={120} />
      <Text variant="field">Course</Text>
      <View style={styles.wrap}>
        {courses.map((c) => (
          <Chip key={c.id} label={c.name} selected={c.id === chosenCourse} onPress={() => setCourseId(c.id)} />
        ))}
      </View>
      <Text variant="field">Type</Text>
      <View style={styles.wrap}>
        {KINDS.map((k) => (
          <Chip key={k.value} label={k.label} selected={k.value === kind} onPress={() => setKind(k.value)} />
        ))}
      </View>
      <Text variant="field">Length</Text>
      <View style={styles.wrap}>
        {DURATIONS.map((d) => (
          <Chip key={d} label={`${d} min`} selected={d === minutes} onPress={() => setMinutes(d)} />
        ))}
      </View>
      <Text variant="field">Start time</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {TIMES.map((t) => (
          <Chip key={t} label={timeLabel(t)} selected={t === time} onPress={() => setTime(t)} />
        ))}
      </ScrollView>
      {save.error ? (
        <Text variant="sm" weight="600" color={colors.danger}>
          {save.error}
        </Text>
      ) : null}
      <Button label="Add to plan" onPress={submit} loading={save.loading} disabled={!canSave} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.gutter },
});
