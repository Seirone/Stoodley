import { router } from 'expo-router';
import { useState } from 'react';

import { DuePicker, DueOption, dueFromOption } from '@/components/due-picker';
import { Button, Chips, Field, Screen, T } from '@/components/ui';
import { SUBJECTS, Subject } from '@/data/types';
import { useApp, useAsyncAction } from '@/store/app-store';
import { Colors, Spacing, subjectColor } from '@/theme';

export function NewTask() {
  const { actions } = useApp();
  const { busy, error, exec } = useAsyncAction();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<Subject>('Math');
  const [due, setDue] = useState<DueOption>('Tomorrow');

  const save = () =>
    exec(async () => {
      await actions.addTask(title.trim(), subject, dueFromOption(due));
      router.back();
    });

  return (
    <Screen inset={false}>
      <Field label="What do you need to do?" value={title} onChangeText={setTitle} placeholder="e.g. Practice spelling words" autoFocus />
      <T variant="label" style={{ marginBottom: Spacing.sm }}>Subject</T>
      <Chips options={SUBJECTS} value={subject} onChange={setSubject} colorFor={subjectColor} />
      <T variant="label" style={{ marginTop: Spacing.lg, marginBottom: Spacing.sm }}>Due</T>
      <DuePicker value={due} onChange={setDue} />
      {error ? <T color={Colors.danger} style={{ marginTop: Spacing.lg }}>{error}</T> : null}
      <Button title={busy ? 'Saving…' : 'Add task'} icon="add" onPress={save} disabled={!title.trim() || busy} style={{ marginTop: Spacing.xl }} />
    </Screen>
  );
}
