import { getCourse, getLesson, getStudySet, type LessonPart } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, EmptyState, ErrorState, Icon, IconButton, LoadingState, Mascot, ProgressBar, Screen, ScreenHeader, Text } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { colors, courseColor, layout, radius, withAlpha, spacing } from '@/theme';

import { demoCourseById, demoLesson, demoLessonSet } from '../demo';
import { minutesLabel } from '../format';
import { Glyph } from '../ui';


type StepState = 'done' | 'current' | 'upcoming';

/** Optional 0..1 read progress a part may carry in its content (shown on the current step). */
function readProgress(part: LessonPart): number | null {
  const v = (part.content as { read_progress?: unknown }).read_progress;
  return typeof v === 'number' ? Math.max(0, Math.min(1, v)) : null;
}

interface StepRowProps {
  part: LessonPart;
  index: number;
  state: StepState;
  onPress: (index: number) => void;
}

const StepRow = memo(function StepRow({ part, index, state, onPress }: StepRowProps) {
  const progress = state === 'current' ? readProgress(part) : null;
  const meta = [part.subtitle, part.est_minutes ? `${part.est_minutes} min` : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Part ${index + 1}, ${part.title}${state === 'done' ? ', completed' : ''}`}
      onPress={() => onPress(index)}
      style={[styles.row, state === 'current' ? styles.rowCurrent : null, state === 'done' ? styles.rowDone : null]}>
      <View style={[styles.circle, state === 'done' ? styles.circleDone : state === 'current' ? styles.circleCurrent : styles.circleUpcoming]}>
        {state === 'done' ? (
          <Icon name="check" size={15} color={colors.white} />
        ) : (
          <Text variant="sm" weight="800" color={state === 'current' ? colors.white : colors.inkViolet} style={styles.circleText}>
            {index + 1}
          </Text>
        )}
      </View>
      <View style={styles.rowBody}>
        <Text variant="p" weight="700" color={colors.text} numberOfLines={2}>
          {part.title}
        </Text>
        {meta ? <Text variant="sm">{meta}</Text> : null}
        {progress !== null ? <ProgressBar value={progress} height={6} track={colors.segmentBg} style={styles.progress} /> : null}
      </View>
    </Pressable>
  );
});

/** 30 · Lesson plan: overview of one AI-generated lesson with progress and a Continue button. */
export function LessonPlanScreen() {
  const { courseId, lessonId } = useLocalSearchParams<{ courseId: string; lessonId: string }>();
  const router = useRouter();
  const lesson = useQuery(['lesson', lessonId], (c) => getLesson(c, lessonId), { demo: demoLesson, enabled: !!lessonId });
  const course = useQuery(['course', courseId], (c) => getCourse(c, courseId), { demo: () => demoCourseById(courseId), enabled: !!courseId });
  const set = useQuery(['study-set', lessonId], (c) => getStudySet(c, lessonId), { demo: demoLessonSet, enabled: !!lessonId });
  const [showSources, setShowSources] = useState(false);

  const openPart = useCallback((index: number) => router.push(`/tutor/${courseId}/lesson/${lessonId}/${index + 1}`), [router, courseId, lessonId]);

  if (lesson.loading) return <Screen><ScreenHeader back title="AI Tutor" /><LoadingState label="Loading your lesson" /></Screen>;
  if (lesson.error || !lesson.data) {
    return (
      <Screen>
        <ScreenHeader back title="AI Tutor" />
        <ErrorState message={lesson.error} onRetry={lesson.reload} />
      </Screen>
    );
  }

  const { parts, percent } = lesson.data;
  if (parts.length === 0) {
    return (
      <Screen>
        <ScreenHeader back title="AI Tutor" />
        <EmptyState title="Your lesson is still being built" message="Check back in a minute. We will let you know when it is ready." />
      </Screen>
    );
  }

  const currentIndex = parts.findIndex((p) => !p.completed_at);
  const allDone = currentIndex === -1;
  const anyDone = parts.some((p) => p.completed_at);
  const totalMinutes = parts.reduce((sum, p) => sum + (p.est_minutes ?? 0), 0);
  const accent = courseColor(course.data?.color ?? 'pink');
  const sources = set.data?.materials.map((m) => m.title) ?? [];
  const continueLabel = allDone ? 'Review lesson' : anyDone ? `Continue part ${currentIndex + 1}` : 'Start lesson';

  return (
    <Screen
      scroll
      gap={14}
      footer={
        <Pressable accessibilityRole="button" accessibilityLabel={continueLabel} onPress={() => openPart(allDone ? 0 : currentIndex)} style={styles.cta}>
          <View style={styles.ctaBadge}>
            <Glyph name="play" size={18} />
          </View>
          <Text variant="button" color={colors.white} style={styles.ctaLabel}>
            {continueLabel}
          </Text>
          <View style={styles.ctaSpacer} />
        </Pressable>
      }>
      <ScreenHeader
        back
        title="AI Tutor"
        right={<IconButton icon="file-text" label="Lesson sources" onPress={() => setShowSources((v) => !v)} />}
      />

      <View style={[styles.hero, { backgroundColor: accent.bg, borderColor: withAlpha(accent.fg, 0.2) }]}>
        <View style={styles.heroText}>
          <Text variant="lbl" color={accent.deep}>
            {course.data?.name ?? 'Your course'}
          </Text>
          <Text variant="h1" color={accent.deep} style={styles.heroTitle}>
            {lesson.data.set.title}
          </Text>
          {sources.length > 0 ? (
            <Text variant="sm" color={accent.deep} numberOfLines={2}>
              Built from {sources.join(', ')}
            </Text>
          ) : null}
        </View>
        <Mascot size={70} />
      </View>

      {showSources ? (
        <Card flat padding={14} style={styles.sourcesCard}>
          <Text variant="p" weight="700" color={colors.text}>
            Lesson sources
          </Text>
          {sources.length === 0 ? <Text variant="sm">No sources are linked to this lesson.</Text> : sources.map((s) => (
            <View key={s} style={styles.sourceRow}>
              <Icon name="file-text" size={16} color={colors.muted} />
              <Text variant="sm" color={colors.text}>
                {s}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      <View style={styles.progressRow}>
        <Text variant="lbl">{`Lesson plan · ${parts.length} parts · ${minutesLabel(totalMinutes)}`}</Text>
        <Text variant="sm" weight="800">{`${percent}%`}</Text>
      </View>

      <View style={styles.steps}>
        {parts.map((p, i) => (
          <StepRow key={p.id} part={p} index={i} state={p.completed_at ? 'done' : i === currentIndex ? 'current' : 'upcoming'} onPress={openPart} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.card, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  heroText: { flex: 1, gap: spacing.xs },
  heroTitle: { fontSize: 22, lineHeight: 26, letterSpacing: 0 },
  sourcesCard: { gap: spacing.sm },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  steps: { gap: spacing.s10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 20, paddingVertical: spacing.md, paddingHorizontal: spacing.s14 },
  rowCurrent: { borderWidth: 2, borderColor: colors.inkViolet, backgroundColor: colors.surfaceSoft },
  rowDone: { opacity: 0.75 },
  rowBody: { flex: 1, gap: spacing.xxs },
  progress: { marginTop: spacing.s6 },
  circle: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  circleDone: { backgroundColor: colors.success },
  circleCurrent: { backgroundColor: colors.inkViolet },
  circleUpcoming: { backgroundColor: colors.tile },
  circleText: { fontSize: 13, lineHeight: 16 },
  cta: { height: layout.buttonHeight, borderRadius: radius.pill, backgroundColor: colors.inkViolet, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.s6 },
  ctaBadge: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.arrow, alignItems: 'center', justifyContent: 'center' },
  ctaLabel: { flex: 1, textAlign: 'center' },
  ctaSpacer: { width: 42 },
});
