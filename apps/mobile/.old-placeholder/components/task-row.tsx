import { Pressable, StyleSheet, View } from 'react-native';

import { Ionicons, Pill, Row, T } from '@/components/ui';
import type { Task } from '@/data/types';
import { Colors, Spacing, subjectColor } from '@/theme';
import { dayDiff, dueLabel } from '@/utils/date';

export function TaskRow({ task, onToggle }: { task: Task; onToggle?: () => void }) {
  const overdue = !task.done && dayDiff(task.due) < 0;
  const color = subjectColor(task.subject);
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onToggle}
        disabled={!onToggle}
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: task.done }}
        style={[styles.check, { borderColor: color }, task.done && { backgroundColor: color }]}>
        {task.done ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <T variant="label" style={[{ fontSize: 15 }, task.done && styles.done]}>{task.title}</T>
        <Row gap={6}>
          <Pill text={task.subject} color={color} />
          <T variant="caption" color={overdue ? Colors.danger : undefined}>
            {task.done ? 'Done' : dueLabel(task.due)}
          </T>
          {task.source === 'teacher' ? <Ionicons name="school" size={12} color={Colors.textMuted} /> : null}
        </Row>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  done: { textDecorationLine: 'line-through', color: Colors.textMuted },
});
