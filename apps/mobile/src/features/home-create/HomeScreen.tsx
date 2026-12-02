import { getDashboard, type Dashboard } from '@stoodley/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Card, EmptyState, ErrorState, Icon, IconButton, Mascot, Screen, SectionHeader, Skeleton, Text, type IconName } from '@/components';
import { useFirstName } from '@/hooks/use-auth';
import { useQuery } from '@/hooks/use-query';
import { accents, colors, courseColor, radius, shadow, spacing, withAlpha, type AccentName } from '@/theme';

import { fetchUnreadCount } from '@/features/inbox/api';
import { demoUnreadCount } from '@/features/inbox/demo';

import { demoDashboard } from './demo';
import { daysUntil, examWhen, KIND_ICON, KIND_LABEL, longDate, studySetHref } from './helpers';
import { CheckMark, IconTile } from './parts';

type Exam = Dashboard['upcoming_exams'][number];
type Session = Dashboard['today_sessions'][number];

const EXAM_WIDTH = 168;

/* ---------- top row ---------- */

const TopRow = memo(function TopRow({ dateLine, name, streak, unread, onStreak, onBell }: { dateLine: string; name: string; streak: number; unread: number; onStreak: () => void; onBell: () => void }) {
  return (
    <View style={styles.topRow}>
      <View style={styles.who}>
        <View style={styles.avatar}>
          <Mascot size={40} />
        </View>
        <View>
          <Text variant="sm" weight="600">
            {dateLine}
          </Text>
          <Text variant="pLarge" weight="800" color={colors.text}>
            {name}
          </Text>
        </View>
      </View>
      <View style={styles.topActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${streak} day streak`} onPress={onStreak} style={styles.streak}>
          <Icon name="flame" size={18} color={colors.flame} />
          <Text variant="chip" weight="800">
            {streak}
          </Text>
        </Pressable>
        <IconButton icon="bell" label="Notifications" badge={unread} onPress={onBell} />
      </View>
    </View>
  );
});

/* ---------- exams ---------- */

const ExamCard = memo(function ExamCard({ exam, today, first, onPress }: { exam: Exam; today: string; first: boolean; onPress: (e: Exam) => void }) {
  const accent = courseColor(exam.course_color);
  const bg = first ? colors.inkViolet : accent.bg;
  const fg = first ? colors.white : accent.deep;
  const sub = first ? colors.onDarkSoft : accent.deep;
  const track = first ? withAlpha(colors.white, 0.2) : withAlpha(accent.deep, 0.15);
  const fill = first ? colors.gold : accent.fg;
  const days = daysUntil(today, exam.starts_at);
  const readiness = Math.max(0, Math.min(100, Math.round(exam.readiness)));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${exam.course_name} ${exam.name}, in ${days} days, ${readiness}% ready`}
      onPress={() => onPress(exam)}
      style={[styles.exam, { backgroundColor: bg }]}>
      <Text variant="sm" weight="800" color={fg} style={styles.examLabel} numberOfLines={1}>
        {`${exam.course_name} · ${exam.name}`.toUpperCase()}
      </Text>
      <Text variant="stat" color={fg} style={styles.examCount}>
        {days === 0 ? 'Today' : days}
        {days === 0 ? null : (
          <Text variant="button" weight="800" color={fg}>
            {days === 1 ? ' day' : ' days'}
          </Text>
        )}
      </Text>
      <Text variant="sm" weight="600" color={sub}>
        {examWhen(exam.starts_at, exam.has_time)}
      </Text>
      <View style={[styles.examTrack, { backgroundColor: track }]}>
        <View style={{ width: `${readiness}%`, height: '100%', borderRadius: radius.pill, backgroundColor: fill }} />
      </View>
      <Text variant="sm" weight="600" color={sub} style={styles.ready}>
        {readiness}% ready
      </Text>
    </Pressable>
  );
});

const ExamCarousel = memo(function ExamCarousel({ exams, today, onPress }: { exams: Exam[]; today: string; onPress: (e: Exam) => void }) {
  const renderItem = useCallback(({ item, index }: { item: Exam; index: number }) => <ExamCard exam={item} today={today} first={index === 0} onPress={onPress} />, [today, onPress]);
  return (
    <FlatList
      horizontal
      data={exams}
      keyExtractor={(e) => e.id}
      renderItem={renderItem}
      showsHorizontalScrollIndicator={false}
      style={styles.carousel}
      contentContainerStyle={styles.carouselContent}
      ItemSeparatorComponent={ExamGap}
    />
  );
});

function ExamGap() {
  return <View style={{ width: 12 }} />;
}

/* ---------- today's plan ---------- */

const PlanRow = memo(function PlanRow({ session, onPress }: { session: Session; onPress: (s: Session) => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ checked: session.done }} onPress={() => onPress(session)} style={styles.planRow}>
      <CheckMark checked={session.done} />
      <Text variant="p" weight={session.done ? '500' : '700'} color={session.done ? colors.muted : colors.text} style={[styles.planText, session.done ? styles.struck : null]} numberOfLines={1}>
        {`${KIND_LABEL[session.kind]} · ${session.title}`}
      </Text>
      <Text variant="sm" weight="600">
        {`${session.duration_minutes}m`}
      </Text>
    </Pressable>
  );
});

function PlanCard({ sessions, onPress, onOpenPlanner }: { sessions: Session[]; onPress: (s: Session) => void; onOpenPlanner: () => void }) {
  const { doneCount, minutesLeft } = useMemo(() => {
    const pending = sessions.filter((s) => !s.done);
    return { doneCount: sessions.length - pending.length, minutesLeft: pending.reduce((n, s) => n + s.duration_minutes, 0) };
  }, [sessions]);
  return (
    <Card style={styles.planCard}>
      <View style={styles.between}>
        <Text variant="h2Heavy">Today&apos;s plan</Text>
        {sessions.length > 0 ? (
          <Text variant="sm" weight="700">
            {`${doneCount} of ${sessions.length} · ${minutesLeft} min left`}
          </Text>
        ) : null}
      </View>
      {sessions.length === 0 ? (
        <View style={styles.planEmpty}>
          <Text variant="p">Nothing planned for today yet.</Text>
          <Text variant="field" weight="700" color={colors.link} onPress={onOpenPlanner} accessibilityRole="link">
            Open planner
          </Text>
        </View>
      ) : (
        <View style={styles.planRows}>
          {sessions.map((s) => (
            <PlanRow key={s.id} session={s} onPress={onPress} />
          ))}
        </View>
      )}
    </Card>
  );
}

/* ---------- continue ---------- */

function ContinueCard({ set, onResume, onSeeAll }: { set: Dashboard['continue'][number]; onResume: () => void; onSeeAll: () => void }) {
  const accent = courseColor(set.course_color);
  const total = Math.max(1, set.item_count);
  const done = Math.min(total, set.progress_count ?? 0);
  const accentName = (Object.keys(accents) as AccentName[]).find((k) => accents[k] === accent) ?? 'violet';
  return (
    <>
      <SectionHeader title="Continue where you left off" actionLabel="See all" onAction={onSeeAll} />
      <Card padding={12} style={styles.continueCard} onPress={onResume} accessibilityLabel={`Resume ${set.title}`}>
        <IconTile icon={KIND_ICON[set.kind]} accent={accentName} />
        <View style={styles.continueBody}>
          <Text variant="pLarge" weight="700" color={colors.text} numberOfLines={1} style={styles.t}>
            {set.title}
          </Text>
          <View style={styles.continueBar}>
            <View style={styles.bar}>
              <View style={{ width: `${(done / total) * 100}%`, height: '100%', borderRadius: radius.pill, backgroundColor: colors.arrow }} />
            </View>
            <Text variant="sm" weight="700">{`${done}/${total}`}</Text>
          </View>
        </View>
        <IconButton icon="play-solid" label="Resume" variant="solid" onPress={onResume} />
      </Card>
    </>
  );
}

/* ---------- quick create ---------- */

const QUICK: { label: string; icon: IconName; color: string; source: string }[] = [
  { label: 'PDF', icon: 'file', color: accents.pink.fg, source: 'files' },
  { label: 'Record', icon: 'mic', color: colors.danger, source: 'record' },
  { label: 'YouTube', icon: 'youtube', color: accents.blue.fg, source: 'youtube' },
  { label: 'Scan', icon: 'camera', color: accents.green.fg, source: 'scan' },
];

const QuickCreate = memo(function QuickCreate({ onPick }: { onPick: (source: string) => void }) {
  return (
    <View style={styles.quickRow}>
      {QUICK.map((q) => (
        <Pressable key={q.label} accessibilityRole="button" accessibilityLabel={q.label === 'PDF' ? 'Upload PDF' : q.label} onPress={() => onPick(q.source)} style={styles.quick}>
          <View style={styles.quickWell}>
            <Icon name={q.icon} size={24} color={q.color} />
          </View>
          <Text variant="sm" weight="700" color={colors.heading}>
            {q.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
});

/* ---------- screen ---------- */

function HomeSkeleton() {
  return (
    <View style={styles.skeleton}>
      <Skeleton height={46} width="60%" radius={radius.pill} />
      <Skeleton height={64} width="70%" />
      <Skeleton height={150} radius={radius.card} />
      <Skeleton height={190} radius={radius.card} />
    </View>
  );
}

export function HomeScreen() {
  const router = useRouter();
  const hookName = useFirstName();
  const { data, loading, error, refresh, refreshing, reload } = useQuery(['dashboard'], (c) => getDashboard(c), { demo: demoDashboard });
  const unread = useQuery(['notifications', 'unread'], () => fetchUnreadCount(), { demo: demoUnreadCount });
  const refreshUnread = unread.refresh;
  useFocusEffect(
    useCallback(() => {
      void refreshUnread();
    }, [refreshUnread]),
  );
  const firstName = data?.full_name?.trim().split(/\s+/)[0] || hookName;

  const openExam = useCallback((e: Exam) => router.push(`/courses/${e.course_id}`), [router]);
  const openSession = useCallback(
    (s: Session) => router.push(studySetHref(s.kind, s.study_set_id, s.course_id) ?? '/planner'),
    [router],
  );
  const pickSource = useCallback(
    (source: string) => (source === 'record' ? router.push('/lectures/record') : router.push({ pathname: '/upload', params: { source } })),
    [router],
  );
  const openPlanner = useCallback(() => router.push('/planner'), [router]);
  const openStreak = useCallback(() => router.push('/progress'), [router]);
  const openBell = useCallback(() => router.push('/notifications'), [router]);
  const openLibrary = useCallback(() => router.push('/library'), [router]);

  const resume = data?.continue[0];
  const resumeHref = resume ? studySetHref(resume.kind, resume.id, resume.course_id) : null;

  return (
    <Screen scroll tabs gap={18} onRefresh={refresh} refreshing={refreshing}>
      {loading ? (
        <HomeSkeleton />
      ) : error || !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <TopRow dateLine={longDate(data.today)} name={data.full_name ?? firstName} streak={data.current_streak} unread={unread.data ?? 0} onStreak={openStreak} onBell={openBell} />
          <View>
            <Text variant="h1Large" style={styles.greetingMain}>{`Hi ${firstName},`}</Text>
            <Text variant="h2Heavy" weight="700" color={colors.focus} style={styles.greetingSub}>
              ready to study?
            </Text>
          </View>
          {data.upcoming_exams.length > 0 ? <ExamCarousel exams={data.upcoming_exams} today={data.today} onPress={openExam} /> : null}
          <PlanCard sessions={data.today_sessions} onPress={openSession} onOpenPlanner={openPlanner} />
          {resume ? <ContinueCard set={resume} onResume={resumeHref ? () => router.push(resumeHref) : openLibrary} onSeeAll={openLibrary} /> : null}
          {!resume && data.upcoming_exams.length === 0 && data.today_sessions.length === 0 ? (
            <EmptyState title="Let's get your first study kit going" message="Add a PDF, a lecture or some notes and Stoodley turns it into flashcards, quizzes and more." actionLabel="Add study material" onAction={() => router.push('/create')} />
          ) : null}
          <Text variant="h2Heavy">Quick create</Text>
          <QuickCreate onPick={pickSource} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexShrink: 1 },
  avatar: { width: 46, height: 46, borderRadius: radius.pill, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  streak: { height: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.chipBorder },
  greetingMain: { fontSize: 30, lineHeight: 34 },
  greetingSub: { fontSize: 22, lineHeight: 28, marginTop: spacing.xxs },
  carousel: { marginRight: -spacing.gutter, marginLeft: -spacing.gutter, flexGrow: 0 },
  carouselContent: { paddingHorizontal: spacing.gutter },
  exam: { width: EXAM_WIDTH, borderRadius: radius.card, padding: spacing.lg, gap: spacing.xs },
  examLabel: { fontSize: 11, lineHeight: 15, letterSpacing: 0.44 },
  examCount: { lineHeight: 36 },
  examTrack: { height: 6, borderRadius: radius.pill, marginTop: spacing.sm, overflow: 'hidden' },
  ready: { fontSize: 11, lineHeight: 15 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planCard: { gap: spacing.md },
  planRows: { gap: spacing.s10 },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
  planText: { flex: 1 },
  struck: { textDecorationLine: 'line-through' },
  planEmpty: { gap: spacing.s6 },
  continueCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  continueBody: { flex: 1, gap: spacing.s6 },
  continueBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { flex: 1, height: 8, borderRadius: radius.pill, backgroundColor: colors.segmentBg, overflow: 'hidden' },
  t: { fontSize: 14, lineHeight: 19 },
  quickRow: { flexDirection: 'row', gap: spacing.sm },
  quick: { flex: 1, alignItems: 'center', gap: spacing.sm },
  quickWell: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, alignItems: 'center', justifyContent: 'center', ...shadow.card },
  skeleton: { gap: spacing.lg },
});
