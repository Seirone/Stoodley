import { getProgress, listCourses } from '@stoodley/core';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Chip, EmptyState, ErrorState, Icon, LoadingState, Mascot, ProgressBar, Screen, ScreenHeader, Text } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { colors, radius, withAlpha, spacing } from '@/theme';

import { demoCourses } from '../tutor-lecture/demo';
import { demoProgressWeek } from './demo';
import { dayKey, minutesLabel, now, unitValue } from './format';
import { PickerSheet } from './Sheet';
import { ScoreChart } from './ScoreChart';

const PERIODS = [
  { value: 7, label: 'This week' },
  { value: 30, label: 'Last 30 days' },
  { value: 90, label: 'Last 3 months' },
] as const;

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

function masteryColor(v: number): string {
  if (v >= 0.75) return colors.success;
  if (v >= 0.5) return colors.arrow;
  return colors.flame;
}

const MasteryRow = memo(function MasteryRow({ name, value }: { name: string; value: number }) {
  const v = unitValue(value);
  return (
    <View style={styles.masteryRow}>
      <View style={styles.masteryLabel}>
        <Text variant="sm" weight="700" color={colors.text} style={styles.flex}>
          {name}
        </Text>
        <Text variant="sm" weight="700" color={colors.text}>{`${Math.round(v * 100)}%`}</Text>
      </View>
      <ProgressBar value={v} color={masteryColor(v)} track={colors.segmentBg} />
    </View>
  );
});

export function ProgressScreen() {
  const [days, setDays] = useState<number>(7);
  const [picking, setPicking] = useState(false);

  const courseData = useQuery(['courses'], (c) => listCourses(c), { demo: demoCourses });
  const courses = useMemo(() => ({ ...courseData, data: courseData.data?.map(({ id, name, color }) => ({ id, name, color })) }), [courseData]);
  const course = courses.data?.[0];
  const progress = useQuery(['progress', days], (c) => getProgress(c, { days }), { demo: demoProgressWeek });
  const mastery = useQuery(['progress-mastery', course?.id ?? '', days], (c) => getProgress(c, { days, course_id: course?.id }), { demo: demoProgressWeek, enabled: !!course });

  const week = useMemo(() => {
    const today = now();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
    const todayKey = dayKey(today);
    const active = new Set((progress.data?.daily ?? []).filter((d) => d.minutes > 0 || d.cards > 0).map((d) => d.day));
    return LETTERS.map((letter, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const key = dayKey(d);
      return { letter, date: d.getDate(), state: key === todayKey ? 'today' : active.has(key) ? 'done' : 'empty' } as const;
    });
  }, [progress.data]);

  const data = progress.data;
  const periodLabel = PERIODS.find((p) => p.value === days)?.label ?? 'This week';
  const hasActivity = !!data && (data.total_minutes > 0 || data.cards_reviewed > 0 || data.score_history.length > 0 || data.current_streak > 0);

  return (
    <Screen scroll tabs gap={14} onRefresh={() => void progress.refresh()} refreshing={progress.refreshing}>
      <ScreenHeader large title="Progress" right={<Chip label={periodLabel} onPress={() => setPicking(true)} />} />

      {progress.loading ? (
        <LoadingState label="Loading your progress" />
      ) : progress.error || !data ? (
        <ErrorState message={progress.error} onRetry={progress.reload} />
      ) : !hasActivity ? (
        <EmptyState title="No study activity yet" message="Study for a few minutes and your streak, scores and mastery will show up here." />
      ) : (
        <>
          <Card background={colors.inkViolet} borderColor={colors.inkViolet} style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={styles.heroLeft}>
                <Icon name="flame" size={34} color={colors.gold} filled />
                <View>
                  <Text variant="stat" color={colors.white} style={styles.heroNumber}>
                    {`${data.current_streak} ${data.current_streak === 1 ? 'day' : 'days'}`}
                  </Text>
                  <Text variant="sm" color={colors.onDarkSoft}>{`Current streak · best ${data.best_streak}`}</Text>
                </View>
              </View>
              <Mascot size={54} />
            </View>
            <View style={styles.weekRow}>
              {week.map((d, i) => (
                <View key={i} style={styles.weekCol}>
                  <Text variant="sm" weight="700" color={d.state === 'today' ? colors.white : colors.onDarkSoft}>
                    {d.letter}
                  </Text>
                  <View style={[styles.circle, d.state === 'done' ? styles.circleDone : d.state === 'today' ? styles.circleToday : styles.circleEmpty]}>
                    {d.state === 'done' ? <Icon name="check" size={14} color={colors.outline} /> : null}
                    {d.state === 'today' ? (
                      <Text variant="sm" weight="800" color={colors.inkViolet}>
                        {d.date}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </Card>

          <View style={styles.stats}>
            <Card padding={12} radius={20} flat style={styles.flex}>
              <Text variant="stat" style={styles.statNumber}>
                {minutesLabel(data.total_minutes).replace(/ (h|m)/g, '$1')}
              </Text>
              <Text variant="sm">Studied</Text>
            </Card>
            <Card padding={12} radius={20} flat style={styles.flex}>
              <Text variant="stat" style={styles.statNumber}>
                {data.cards_reviewed.toLocaleString('en-US')}
              </Text>
              <Text variant="sm">Cards reviewed</Text>
            </Card>
          </View>

          <ScoreChart history={data.score_history} quizAvg={data.quiz_avg} testAvg={data.test_avg} />

          <Card padding={14} style={styles.masteryCard}>
            <Text variant="title">{course ? `Mastery by topic · ${course.name}` : 'Mastery by topic'}</Text>
            {mastery.loading ? (
              <LoadingState />
            ) : (mastery.data?.topic_mastery.length ?? 0) === 0 ? (
              <Text variant="sm">Topic mastery appears once you have studied a course.</Text>
            ) : (
              mastery.data?.topic_mastery.map((t) => <MasteryRow key={t.topic_id} name={t.name} value={t.mastery} />)
            )}
          </Card>
        </>
      )}

      <PickerSheet visible={picking} title="Show progress for" options={PERIODS} value={days} onSelect={setDays} onClose={() => setPicking(false)} />
    </Screen>
  );
}

const CIRCLE = 32;
const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { gap: spacing.md },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
  heroNumber: { fontSize: 26, lineHeight: 26 },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  weekCol: { alignItems: 'center', gap: spacing.s6 },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  circleDone: { backgroundColor: colors.gold },
  circleToday: { backgroundColor: colors.white },
  circleEmpty: { borderWidth: 2, borderStyle: 'dashed', borderColor: withAlpha(colors.white, 0.35) },
  stats: { flexDirection: 'row', gap: spacing.s10 },
  statNumber: { fontSize: 22, lineHeight: 25 },
  masteryCard: { gap: spacing.md },
  masteryRow: { gap: spacing.s6 },
  masteryLabel: { flexDirection: 'row', justifyContent: 'space-between' },
});
