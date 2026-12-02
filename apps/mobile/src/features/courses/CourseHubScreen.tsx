import type { Material } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Card, ErrorState, Icon, LoadingState, Mascot, Screen, SectionHeader, Skeleton, Text, type IconName } from '@/components';
import { accents, colors, courseColor, radius, shadow, spacing, withAlpha } from '@/theme';

import { useCourse, useCourseMaterials, useCourseStudySets } from './data';
import { daysUntil, formatExamDate, formatTime, hoursPart } from './format';
import { MaterialRow, summarizeSets, type SetTile } from './parts';

const GRID_GAP = 10;
const BAND_HEIGHT = 330;
const glass = withAlpha(colors.white, 0.16);
const glassButton = withAlpha(colors.white, 0.18);

const StatTile = memo(function StatTile({ value, label, tint }: { value: string; label: string; tint: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="stat" color={colors.white} style={styles.statValue}>
        {value}
      </Text>
      <Text variant="sm" weight="700" color={tint} style={styles.statLabel}>
        {label}
      </Text>
    </View>
  );
});

const SetTileView = memo(function SetTileView({ tile, width, onPress }: { tile: SetTile; width: number; onPress: (t: SetTile) => void }) {
  const handle = useCallback(() => onPress(tile), [onPress, tile]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${tile.label}, ${tile.count}`} onPress={handle} style={[styles.setTile, { width }]}>
      <Icon name={tile.icon} size={20} color={accents[tile.accent].fg} />
      <Text variant="field" weight="700" color={colors.text}>
        {tile.label}
      </Text>
      <Text variant="sm" numberOfLines={1}>
        {tile.count}
      </Text>
    </Pressable>
  );
});

function GlassButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={styles.glassButton}>
      <Icon name={icon} size={20} color={colors.white} />
    </Pressable>
  );
}

/** Course hub (#18): colour header band, countdown, study sets and recent materials. */
export function CourseHubScreen() {
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const course = useCourse(courseId);
  const sets = useCourseStudySets(courseId);
  const materials = useCourseMaterials(courseId);

  const tileWidth = Math.floor((width - spacing.gutter * 2 - GRID_GAP * 2) / 3);
  const tiles = useMemo(() => summarizeSets(sets.data ?? []), [sets.data]);
  const recent = useMemo(() => (materials.data ?? []).slice(0, 1), [materials.data]);

  const c = course.data;
  const accent = courseColor(c?.color);
  const finalExam = useMemo(() => {
    if (!c) return null;
    return c.exams.find((e) => e.id === c.next_exam_id) ?? null;
  }, [c]);

  const refreshAll = useCallback(async () => {
    await Promise.all([course.refresh(), sets.refresh(), materials.refresh()]);
  }, [course, sets, materials]);

  const goBack = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/courses')), [router]);
  const edit = useCallback(() => router.push(`/course/${courseId}/edit`), [router, courseId]);
  const askTutor = useCallback(() => router.push(`/tutor/${courseId}/chat/new`), [router, courseId]);
  const generate = useCallback(() => router.push(`/generate?courseId=${courseId}`), [router, courseId]);
  const viewAll = useCallback(() => router.push(`/courses/${courseId}/materials`), [router, courseId]);
  const openSet = useCallback((t: SetTile) => router.push(`/library?courseId=${courseId}&kind=${t.route}`), [router, courseId]);
  const openMaterial = useCallback((m: Material) => router.push(`/material/${m.id}`), [router]);

  if (course.loading) {
    return (
      <Screen tabs>
        <LoadingState label="Loading course" />
      </Screen>
    );
  }
  if (!c) {
    return (
      <Screen tabs>
        <ErrorState message={course.error ?? 'Course not found.'} onRetry={course.reload} />
      </Screen>
    );
  }

  const sub = [c.code, c.instructor].filter(Boolean).join(' · ');
  const days = c.next_exam_at ? daysUntil(c.next_exam_at) : null;

  return (
    <Screen scroll tabs background="screen" onRefresh={refreshAll} refreshing={course.refreshing || sets.refreshing || materials.refreshing} gap={14}>
      <View style={[styles.band, { backgroundColor: accent.fg }]} pointerEvents="none" />
      <View style={styles.topRow}>
        <GlassButton icon="chevron-left" label="Back" onPress={goBack} />
        <GlassButton icon="edit-2" label="Edit course" onPress={edit} />
      </View>
      <View>
        {sub ? (
          <Text variant="field" weight="700" color={accent.bg}>
            {sub}
          </Text>
        ) : null}
        <Text variant="h1" color={colors.white} style={styles.title}>
          {c.name}
        </Text>
      </View>
      {c.next_exam_at && days !== null ? (
        <>
          <View style={styles.stats}>
            <StatTile value={String(Math.max(days, 0))} label="DAYS" tint={accent.bg} />
            <StatTile value={String(hoursPart(c.next_exam_at)).padStart(2, '0')} label="HOURS" tint={accent.bg} />
            <StatTile value={`${Math.round(c.mastery)}%`} label="MASTERY" tint={accent.bg} />
          </View>
          <Text variant="field" weight="600" color={colors.white}>
            {`${finalExam?.name ?? c.next_exam_name ?? 'Exam'} · ${formatExamDate(c.next_exam_at)}${c.next_exam_has_time ? ` · ${formatTime(c.next_exam_at)}` : ''}`}
          </Text>
        </>
      ) : (
        <View style={styles.stats}>
          <StatTile value={`${Math.round(c.mastery)}%`} label="MASTERY" tint={accent.bg} />
        </View>
      )}

      <Pressable accessibilityRole="button" accessibilityLabel={`Ask Tutor about ${c.name}`} onPress={askTutor} style={styles.tutor}>
        <View style={[styles.tutorCircle, { backgroundColor: colors.tile }]}>
          <Mascot size={34} />
        </View>
        <Text variant="button" color={colors.heading} numberOfLines={1} style={styles.tutorLabel}>
          {`Ask Tutor about ${c.name}`}
        </Text>
        <View style={[styles.tutorCircle, { backgroundColor: colors.inkViolet }]}>
          <Icon name="chevron-right" size={20} color={colors.white} />
        </View>
      </Pressable>

      <SectionHeader title="Study sets" actionLabel="Generate more" onAction={generate} />
      {sets.loading ? (
        <View style={styles.grid}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width={tileWidth} height={104} radius={20} />
          ))}
        </View>
      ) : sets.error && !sets.data ? (
        <ErrorState message={sets.error} onRetry={sets.reload} />
      ) : (
        <View style={styles.grid}>
          {tiles.map((t) => (
            <SetTileView key={t.key} tile={t} width={tileWidth} onPress={openSet} />
          ))}
        </View>
      )}

      <SectionHeader title={`Materials · ${c.material_count}`} actionLabel="View all" onAction={viewAll} />
      {materials.loading ? (
        <Skeleton height={64} radius={radius.card} />
      ) : recent.length > 0 ? (
        <Card padding={12} flat style={styles.materialCard}>
          {recent.map((m) => (
            <MaterialRow key={m.id} material={m} onPress={openMaterial} divider={false} showStatus={false} />
          ))}
        </Card>
      ) : (
        <Card padding={16} flat>
          <Text variant="sm">No materials yet. Add a PDF, slides or a recording to get started.</Text>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', top: 0, left: -spacing.gutter, right: -spacing.gutter, height: BAND_HEIGHT, borderBottomLeftRadius: 36, borderBottomRightRadius: 36 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between' },
  glassButton: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: glassButton },
  title: { color: colors.white, fontSize: 30, lineHeight: 34 },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, backgroundColor: glass, borderRadius: 18, paddingVertical: spacing.s10, paddingHorizontal: spacing.s6, alignItems: 'center' },
  statValue: { fontSize: 28, lineHeight: 28 },
  statLabel: { fontSize: 11, lineHeight: 14 },
  tutor: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, height: 54, paddingHorizontal: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.white, ...shadow.float },
  tutorCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  tutorLabel: { flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  setTile: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 20, padding: spacing.md, gap: spacing.s6 },
  materialCard: { borderRadius: radius.card },
});
