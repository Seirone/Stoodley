import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { NotificationList } from '@/components/notification-list';
import { TaskRow } from '@/components/task-row';
import { Card, Empty, IconBubble, IconName, ProgressBar, Row, Screen, SectionHeader, T } from '@/components/ui';
import { WeekChart } from '@/components/week-chart';
import { badgesFor } from '@/data/content';
import { useApp, useMe } from '@/store/app-store';
import { Colors, Spacing } from '@/theme';
import { greeting } from '@/utils/date';
import { levelOf } from '@/utils/level';

export function StudentHome() {
  const { tasks, notifications, actions } = useApp();
  const me = useMe();
  const badges = badgesFor(me, tasks);
  const mine = tasks.filter((t) => t.studentId === me.id);
  const open = mine.filter((t) => !t.done).sort((a, b) => a.due.localeCompare(b.due));
  const lvl = levelOf(me.xp);
  const myNotes = notifications;

  return (
    <Screen>
      {/* Hero */}
      <Card tint={Colors.primary} style={styles.hero}>
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="caption" color="#E9DDFF">{greeting()},</T>
          <T variant="title" color="#fff">{me.name.split(' ')[0]}! 👋</T>
          <T color="#F1EAFF" style={{ marginTop: 4 }}>
            {open.length ? `You have ${open.length} task${open.length > 1 ? 's' : ''} to go. You've got this!` : 'All done for now. Nice work!'}
          </T>
        </View>
        <Image source={require('@/assets/images/mascot.png')} style={styles.mascot} contentFit="contain" />
      </Card>

      {/* Stats */}
      <Row gap={Spacing.sm} style={{ marginTop: Spacing.md }}>
        <Stat icon="flame" color={Colors.pink} value={`${me.streak}`} label="day streak" />
        <Stat icon="star" color={Colors.warning} value={`Lv ${lvl.level}`} label={`${me.xp} XP`} />
        <Stat icon="checkmark-done" color={Colors.success} value={`${mine.length - open.length}/${mine.length}`} label="tasks done" />
      </Row>

      <Card style={{ marginTop: Spacing.md, gap: Spacing.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="label">Level {lvl.level} → {lvl.level + 1}</T>
          <T variant="caption">{lvl.toNext} XP to go</T>
        </Row>
        <ProgressBar value={lvl.progress} color={Colors.gold} />
      </Card>

      <SectionHeader title="Due soon" action="See all" onAction={() => router.navigate('/student/tasks')} />
      <Card style={{ paddingVertical: Spacing.xs }}>
        {open.length ? (
          open.slice(0, 3).map((t) => <TaskRow key={t.id} task={t} onToggle={() => actions.toggleTask(t.id)} />)
        ) : (
          <Empty icon="happy" text="Nothing due. Time for a study session?" />
        )}
      </Card>

      <SectionHeader title="This week" />
      <Card>
        <WeekChart minutes={me.studyMinutes} />
      </Card>

      <SectionHeader title="Badges" action="View all" onAction={() => router.navigate('/student/profile')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
        {badges.map((b) => (
          <Card key={b.id} style={[styles.badge, !b.earned && { opacity: 0.45 }]}>
            <IconBubble name={(b.earned ? b.icon : 'lock-closed') as IconName} color={b.earned ? Colors.warning : Colors.textMuted} size={44} />
            <T variant="caption" style={{ textAlign: 'center', fontWeight: '700', color: Colors.text }}>{b.name}</T>
          </Card>
        ))}
      </ScrollView>

      <SectionHeader title="Notifications" action={myNotes.some((n) => !n.read) ? 'Mark read' : undefined} onAction={actions.markAllRead} />
      <NotificationList items={myNotes.slice(0, 4)} />
    </Screen>
  );
}

function Stat({ icon, color, value, label }: { icon: IconName; color: string; value: string; label: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: Spacing.md, paddingHorizontal: Spacing.sm }}>
      <IconBubble name={icon} color={color} size={34} />
      <T variant="heading">{value}</T>
      <T variant="caption">{label}</T>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, borderWidth: 2, borderColor: Colors.ink },
  mascot: { width: 96, height: 96 },
  badge: { width: 104, alignItems: 'center', gap: Spacing.sm, padding: Spacing.md },
});
