import { listCourses, getPlannerMonth, type StudySession } from '@stoodley/core';
import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, EmptyState, ErrorState, Icon, IconButton, LoadingState, Screen, ScreenHeader, Text } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { accents, colors, courseColor, spacing } from '@/theme';

import { setSessionDone } from './actions';
import { AddSessionSheet } from './AddSessionSheet';
import { demoCourses, demoPlannerMonth, type CourseLite } from './demo';
import { dayKey, dayLabel, daysBetween, minutesLabel, monthName, now, timeLabel } from './format';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface Cell {
  key: string;
  label: number;
  outside: boolean;
}

function buildGrid(year: number, month: number): Cell[][] {
  const first = new Date(year, month - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const length = new Date(year, month, 0).getDate();
  const total = Math.ceil((offset + length) / 7) * 7;
  const cells: Cell[] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(year, month - 1, 1 - offset + i);
    cells.push({ key: dayKey(d), label: d.getDate(), outside: d.getMonth() !== month - 1 });
  }
  const rows: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

const ROUTE_BY_KIND: Record<string, (s: StudySession) => string | null> = {
  quiz: (s) => (s.study_set_id ? `/quiz/${s.study_set_id}` : null),
  flashcards: (s) => (s.study_set_id ? `/deck/${s.study_set_id}/study` : null),
  lesson: (s) => (s.study_set_id ? `/tutor/${s.course_id}/lesson/${s.study_set_id}` : null),
  notes: (s) => (s.study_set_id ? `/notes/${s.study_set_id}` : null),
  written_test: (s) => (s.study_set_id ? `/test/${s.study_set_id}` : null),
  podcast: (s) => (s.study_set_id ? `/podcasts/${s.study_set_id}` : null),
};

const KIND_LABEL: Record<string, string> = {
  quiz: 'Quiz',
  flashcards: 'Flashcards',
  lesson: 'Lesson',
  notes: 'Notes',
  written_test: 'Written test',
  podcast: 'Podcast',
};

interface DayCellProps {
  dayId: string;
  label: number;
  outside: boolean;
  today: boolean;
  selected: boolean;
  examColor: string | null;
  onPress: (day: string) => void;
}

const DayCell = memo(function DayCell({ dayId, label, outside, today, selected, examColor, onPress }: DayCellProps) {
  const filled = today ? colors.inkViolet : examColor;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${dayLabel(dayId)}${examColor ? ', exam' : ''}`}
      accessibilityState={{ selected }}
      onPress={() => onPress(dayId)}
      style={[styles.cell, filled ? { backgroundColor: filled } : null, selected && !filled ? styles.cellSelected : null]}>
      <Text variant="chip" weight="700" color={filled ? colors.white : outside ? colors.placeholder : colors.text} style={styles.cellText}>
        {label}
      </Text>
    </Pressable>
  );
});

interface SessionRowProps {
  session: StudySession;
  course: CourseLite | undefined;
  examLabel: string | null;
  onOpen: (s: StudySession) => void;
  onToggle: (s: StudySession) => void;
}

const SessionRow = memo(function SessionRow({ session, course, examLabel, onOpen, onToggle }: SessionRowProps) {
  const accent = course ? courseColor(course.color) : accents.violet;
  const sub = [course?.name, `${session.duration_minutes} min`, examLabel].filter(Boolean).join(' · ');
  return (
    <View style={styles.sessionRow}>
      <Text variant="sm" weight="800" style={styles.time}>
        {timeLabel(session.start_time)}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${KIND_LABEL[session.kind] ?? session.kind}, ${session.title}`}
        onPress={() => onOpen(session)}
        style={[styles.block, { backgroundColor: accent.bg }, session.done ? styles.done : null]}>
        <View style={styles.blockText}>
          <Text variant="p" weight="700" color={accent.deep} numberOfLines={1}>
            {`${KIND_LABEL[session.kind] ?? session.kind} · ${session.title}`}
          </Text>
          <Text variant="sm" color={accent.fg} numberOfLines={1}>
            {sub}
          </Text>
        </View>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="Mark done"
          accessibilityState={{ checked: session.done }}
          hitSlop={8}
          onPress={() => onToggle(session)}
          style={[styles.check, { borderColor: accent.fg }, session.done ? { backgroundColor: accent.fg } : null]}>
          {session.done ? <Icon name="check" size={14} color={colors.white} /> : null}
        </Pressable>
      </Pressable>
    </View>
  );
});

export function PlannerScreen() {
  const router = useRouter();
  const today = useMemo(() => now(), []);
  const todayKey = dayKey(today);
  const [ym, setYm] = useState({ year: today.getFullYear(), month: today.getMonth() + 1 });
  const [selected, setSelected] = useState(todayKey);
  const [adding, setAdding] = useState(false);

  const courseData = useQuery(['courses'], (c) => listCourses(c), { demo: demoCourses });
  const courses = useMemo(() => ({ ...courseData, data: courseData.data?.map(({ id, name, color }) => ({ id, name, color })) }), [courseData]);
  const month = useQuery(['planner', ym.year, ym.month], (c) => getPlannerMonth(c, ym.year, ym.month), { demo: () => demoPlannerMonth(ym.year, ym.month) });
  const toggle = useMutation(setSessionDone);

  const courseMap = useMemo(() => new Map((courses.data ?? []).map((c) => [c.id, c])), [courses.data]);
  const grid = useMemo(() => buildGrid(ym.year, ym.month), [ym]);

  const examDays = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of month.data?.exams ?? []) {
      const course = courseMap.get(e.course_id);
      map.set(dayKey(new Date(e.starts_at)), courseColor(course?.color).fg);
    }
    return map;
  }, [month.data, courseMap]);

  const legend = useMemo(() => {
    const seen = new Map<string, { name: string; color: string }>();
    for (const e of month.data?.exams ?? []) {
      const course = courseMap.get(e.course_id);
      if (course && !seen.has(course.id)) seen.set(course.id, { name: course.name, color: courseColor(course.color).fg });
    }
    return [...seen.entries()];
  }, [month.data, courseMap]);

  const daySessions = useMemo(
    () => (month.data?.sessions ?? []).filter((s) => s.day === selected).sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? '')),
    [month.data, selected],
  );
  const totalMinutes = useMemo(() => daySessions.reduce((n, s) => n + s.duration_minutes, 0), [daySessions]);

  const examLabelFor = useCallback(
    (courseId: string): string | null => {
      const upcoming = (month.data?.exams ?? []).find((e) => e.course_id === courseId && new Date(e.starts_at) >= today);
      if (!upcoming) return null;
      const n = daysBetween(today, new Date(upcoming.starts_at));
      return `${n} ${n === 1 ? 'day' : 'days'} to ${upcoming.name.toLowerCase()}`;
    },
    [month.data, today],
  );

  const shiftMonth = useCallback(
    (delta: number) => {
      const d = new Date(ym.year, ym.month - 1 + delta, 1);
      const isCurrent = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth();
      setYm({ year: d.getFullYear(), month: d.getMonth() + 1 });
      setSelected(isCurrent ? todayKey : dayKey(d));
    },
    [ym, today, todayKey],
  );

  const onOpen = useCallback(
    (s: StudySession) => {
      const href = ROUTE_BY_KIND[s.kind]?.(s);
      if (href) router.push(href);
    },
    [router],
  );

  const onToggle = useCallback(
    async (s: StudySession) => {
      const res = await toggle.run(client, s.id, !s.done);
      if (res.ok) {
        invalidateQueries('planner');
        invalidateQueries('dashboard');
      }
    },
    [toggle],
  );

  const heading = selected === todayKey ? `Today · ${dayLabel(selected)}` : dayLabel(selected);

  return (
    <Screen scroll tabs onRefresh={() => void month.refresh()} refreshing={month.refreshing} gap={14}>
      <ScreenHeader large title="Study plan" right={<IconButton icon="plus" label="Add session" onPress={() => setAdding(true)} />} />

      <Card padding={14}>
        <View style={styles.monthRow}>
          <IconButton icon="chevron-left" label="Previous month" size={34} onPress={() => shiftMonth(-1)} />
          <Text variant="p" weight="700" color={colors.text} style={styles.monthTitle}>
            {`${monthName(ym.month)} ${ym.year}`}
          </Text>
          <IconButton icon="chevron-right" label="Next month" size={34} onPress={() => shiftMonth(1)} />
        </View>
        <View style={styles.weekRow}>
          {WEEKDAYS.map((w, i) => (
            <Text key={i} variant="sm" weight="800" color={colors.muted} align="center" style={styles.weekday}>
              {w}
            </Text>
          ))}
        </View>
        <View style={styles.grid}>
          {grid.map((row) => (
            <View key={row[0].key} style={styles.gridRow}>
              {row.map((c) => (
                <DayCell key={c.key} dayId={c.key} label={c.label} outside={c.outside} today={c.key === todayKey} selected={c.key === selected} examColor={examDays.get(c.key) ?? null} onPress={setSelected} />
              ))}
            </View>
          ))}
        </View>
        <View style={styles.legend}>
          {legend.map(([id, l]) => (
            <View key={id} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: l.color }]} />
              <Text variant="sm" weight="700" color={l.color}>
                {l.name}
              </Text>
            </View>
          ))}
          <Text variant="sm" weight="700">
            · exam days
          </Text>
        </View>
      </Card>

      {month.loading || courses.loading ? (
        <LoadingState label="Loading your plan" />
      ) : month.error ? (
        <ErrorState message={month.error} onRetry={month.reload} />
      ) : (
        <>
          <View style={styles.dayHeader}>
            <Text variant="h2Heavy">{heading}</Text>
            {daySessions.length > 0 ? (
              <Text variant="sm" weight="700">
                {minutesLabel(totalMinutes)}
              </Text>
            ) : null}
          </View>
          {daySessions.length === 0 ? (
            <EmptyState title="Nothing planned" message="Add a session to this day, or let Stoodley plan your week." actionLabel="Add session" onAction={() => setAdding(true)} mascotSize={72} />
          ) : (
            daySessions.map((s) => <SessionRow key={s.id} session={s} course={courseMap.get(s.course_id)} examLabel={examLabelFor(s.course_id)} onOpen={onOpen} onToggle={onToggle} />)
          )}
        </>
      )}

      <AddSessionSheet visible={adding} day={selected} courses={courses.data ?? []} onClose={() => setAdding(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  monthTitle: { fontSize: 15, lineHeight: 20 },
  weekRow: { flexDirection: 'row', gap: spacing.xs, height: 20 },
  weekday: { flex: 1 },
  grid: { gap: spacing.xs },
  gridRow: { flexDirection: 'row', gap: spacing.xs },
  cell: { flex: 1, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cellSelected: { borderWidth: 1.5, borderColor: colors.inkViolet },
  cellText: { fontSize: 13, lineHeight: 18 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.s10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sessionRow: { flexDirection: 'row', gap: spacing.xs },
  time: { width: 46, paddingTop: spacing.md },
  block: { flex: 1, borderRadius: 18, paddingVertical: spacing.md, paddingHorizontal: spacing.s14, flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
  blockText: { flex: 1, gap: spacing.xxs },
  done: { opacity: 0.6 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
