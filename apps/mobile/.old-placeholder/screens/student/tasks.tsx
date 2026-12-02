import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TaskRow } from '@/components/task-row';
import { Button, Card, Chips, Empty, Row, Screen, SectionHeader, T } from '@/components/ui';
import { SUBJECTS, Task } from '@/data/types';
import { useApp, useMe } from '@/store/app-store';
import { Spacing, subjectColor } from '@/theme';
import { dayDiff } from '@/utils/date';

const VIEWS = ['To do', 'Done', 'All'] as const;
const SUBJECT_FILTER = ['All subjects', ...SUBJECTS] as const;

export function StudentTasks() {
  const { tasks, actions } = useApp();
  const me = useMe();
  const [view, setView] = useState<(typeof VIEWS)[number]>('To do');
  const [subject, setSubject] = useState<(typeof SUBJECT_FILTER)[number]>('All subjects');

  const list = tasks
    .filter((t) => t.studentId === me.id)
    .filter((t) => (view === 'All' ? true : view === 'Done' ? t.done : !t.done))
    .filter((t) => subject === 'All subjects' || t.subject === subject)
    .sort((a, b) => a.due.localeCompare(b.due));

  const groups: [string, Task[]][] =
    view === 'To do'
      ? [
          ['Overdue', list.filter((t) => dayDiff(t.due) < 0)],
          ['Today', list.filter((t) => dayDiff(t.due) === 0)],
          ['This week', list.filter((t) => dayDiff(t.due) > 0 && dayDiff(t.due) < 7)],
          ['Later', list.filter((t) => dayDiff(t.due) >= 7)],
        ]
      : [[view === 'Done' ? 'Completed' : 'Everything', list]];

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="display">Tasks</T>
        <Button title="Add" icon="add" onPress={() => router.push('/new-task')} style={{ paddingVertical: 8, paddingHorizontal: 16 }} />
      </Row>
      <T muted style={{ marginBottom: Spacing.lg }}>Homework from teachers plus your own to-dos. Tick one off to earn 50 XP.</T>

      <View style={{ gap: Spacing.sm }}>
        <Chips options={VIEWS} value={view} onChange={setView} />
        <Chips options={SUBJECT_FILTER} value={subject} onChange={setSubject} colorFor={(s) => subjectColor(s)} />
      </View>

      {list.length === 0 ? (
        <Card style={{ marginTop: Spacing.xl }}>
          <Empty icon="sparkles" text="No tasks here. Enjoy the free time!" />
        </Card>
      ) : (
        groups
          .filter(([, items]) => items.length)
          .map(([title, items]) => (
            <View key={title}>
              <SectionHeader title={`${title} · ${items.length}`} />
              <Card style={{ paddingVertical: Spacing.xs }}>
                {items.map((t) => (
                  <TaskRow key={t.id} task={t} onToggle={() => actions.toggleTask(t.id)} />
                ))}
              </Card>
            </View>
          ))
      )}
    </Screen>
  );
}
