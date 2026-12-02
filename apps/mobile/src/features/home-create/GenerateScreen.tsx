import {
  canUse,
  getUsage,
  listTopics,
  quotaFromError,
  type DbStudySetKind,
  type Difficulty,
  type Feature,
  type GenerationOutputInput,
  type Usage,
} from '@stoodley/core';
import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, Icon, IconButton, Screen, ScreenHeader, SegmentedControl, Text, type IconName } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/supabase';
import { colors, radius, spacing } from '@/theme';

import { submitGeneration } from './actions';
import { demoTopics, demoUsage } from './demo';
import { setFlow, useFlow } from './flow';
import { plural } from './helpers';

const QUIZ_COUNTS = [10, 15, 20, 30] as const;
type QuizCount = (typeof QUIZ_COUNTS)[number];

interface Option {
  kind: DbStudySetKind;
  label: string;
  icon: IconName;
  /** Usage feature that can lock this option (free plan). */
  feature?: Feature;
}

const OPTIONS: readonly Option[] = [
  { kind: 'notes', label: 'Notes', icon: 'list' },
  { kind: 'flashcards', label: 'Flashcards', icon: 'cards' },
  { kind: 'quiz', label: 'Quiz', icon: 'help-circle' },
  { kind: 'written_test', label: 'Written test', icon: 'edit-3', feature: 'written_test' },
  { kind: 'podcast', label: 'Podcast', icon: 'headphones', feature: 'podcast' },
  { kind: 'lesson', label: 'Lesson', icon: 'graduation-cap' },
];

const DIFFICULTIES = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
] as const;

const OptionTile = memo(function OptionTile({ option, selected, locked, onPress }: { option: Option; selected: boolean; locked: boolean; onPress: (o: Option) => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={locked ? `${option.label}, Pro only` : option.label}
      onPress={() => onPress(option)}
      style={[styles.opt, selected ? styles.optSelected : null]}>
      <View style={[styles.optIcon, { backgroundColor: selected ? colors.inkViolet : colors.tile }]}>
        <Icon name={option.icon} size={20} color={selected ? colors.white : colors.link} />
      </View>
      <Text variant="field" weight="700" color={colors.text}>
        {option.label}
      </Text>
      {selected ? (
        <View style={styles.tick}>
          <Icon name="check" size={12} color={colors.white} />
        </View>
      ) : locked ? (
        <View style={styles.lock}>
          <Icon name="lock" size={14} color={colors.muted} />
        </View>
      ) : null}
    </Pressable>
  );
});

const Stepper = memo(function Stepper({ label, value, onMinus, onPlus, minusDisabled, plusDisabled }: { label: string; value: number; onMinus: () => void; onPlus: () => void; minusDisabled: boolean; plusDisabled: boolean }) {
  return (
    <View style={styles.stepper}>
      <Text variant="pLarge" weight="700" color={colors.text} style={styles.flex}>
        {label}
      </Text>
      <IconButton icon="minus" label={`Fewer ${label.toLowerCase()}`} size={34} onPress={minusDisabled ? undefined : onMinus} style={minusDisabled ? styles.dim : undefined} />
      <Text variant="pLarge" weight="800" color={colors.text} align="center" style={styles.value}>
        {value}
      </Text>
      <IconButton icon="plus" label={`More ${label.toLowerCase()}`} size={34} onPress={plusDisabled ? undefined : onPlus} style={plusDisabled ? styles.dim : undefined} />
    </View>
  );
});

function isLocked(usage: Usage | undefined, feature: Feature | undefined): boolean {
  return Boolean(usage && feature && !canUse(usage, feature).allowed);
}

export function GenerateScreen() {
  const router = useRouter();
  const flow = useFlow();
  const { profile } = useAuth();
  const [kinds, setKinds] = useState<ReadonlySet<DbStudySetKind>>(() => new Set<DbStudySetKind>(['notes', 'flashcards', 'quiz']));
  const [flashcards, setFlashcards] = useState(30);
  const [quizCount, setQuizCount] = useState<QuizCount>(15);
  const [difficulty, setDifficulty] = useState<Difficulty>(profile?.default_difficulty ?? 'medium');
  const [focus, setFocus] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const courseId = flow.courseId;
  const topics = useQuery(['topics', courseId ?? 'none'], (c) => listTopics(c, courseId as string), { demo: demoTopics, enabled: Boolean(courseId) });
  const usage = useQuery(['usage'], (c) => getUsage(c), { demo: demoUsage });

  const toggleKind = useCallback(
    (o: Option) => {
      if (!kinds.has(o.kind) && isLocked(usage.data, o.feature)) {
        const blocked = usage.data && o.feature ? canUse(usage.data, o.feature).blockedBy : null;
        router.push(`/paywall?reason=${blocked ?? (o.kind === 'podcast' ? 'podcasts' : 'written_tests')}`);
        return;
      }
      const next = new Set(kinds);
      if (next.has(o.kind)) next.delete(o.kind);
      else next.add(o.kind);
      setKinds(next);
    },
    [kinds, usage.data, router],
  );

  const toggleFocus = useCallback(
    (name: string) => {
      const next = new Set(focus);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      setFocus(next);
    },
    [focus],
  );

  const quizIndex = QUIZ_COUNTS.indexOf(quizCount);
  const count = kinds.size;
  const title = useMemo(() => {
    const files = flow.fileNames.length;
    return `From ${plural(files, 'file')} · ${flow.courseName}`;
  }, [flow.fileNames.length, flow.courseName]);

  const onGenerate = useCallback(async () => {
    if (!courseId || count === 0 || busy) return;
    setBusy(true);
    setMessage(null);
    const topicList = focus.size > 0 ? [...focus] : undefined;
    const outputs: GenerationOutputInput[] = OPTIONS.filter((o) => kinds.has(o.kind)).map((o): GenerationOutputInput => {
      switch (o.kind) {
        case 'notes':
          return { kind: 'notes', difficulty, settings: { focus_topics: topicList } };
        case 'flashcards':
          return { kind: 'flashcards', difficulty, settings: { count: flashcards, focus_topics: topicList } };
        case 'quiz':
          return { kind: 'quiz', difficulty, settings: { question_count: quizCount, topics: topicList, timed: false } };
        case 'written_test':
          return { kind: 'written_test', difficulty, settings: { question_count: 10, topics: topicList } };
        case 'lesson':
          return { kind: 'lesson', difficulty, settings: { focus_topics: topicList } };
        case 'podcast':
          return { kind: 'podcast', difficulty, settings: { length_minutes: 10, style: 'deep_dive', focus_topics: topicList } };
      }
    });
    try {
      const res = await submitGeneration({ course_id: courseId, material_ids: flow.materialIds, outputs });
      setFlow({ batchId: res.batch_id, jobs: res.items.map((i) => ({ job_id: i.job_id, kind: i.kind })), quizCount });
      router.replace('/processing');
    } catch (e) {
      const quota = quotaFromError(e);
      if (quota) router.push(`/paywall?reason=${quota.metric}`);
      else setMessage(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }, [courseId, count, busy, focus, kinds, difficulty, flashcards, quizCount, flow.materialIds, router]);

  if (!courseId || flow.materialIds.length === 0) {
    return (
      <Screen>
        <ScreenHeader back title="Generate" />
        <EmptyState title="Pick some material first" message="Choose the files you want to study from, then come back here." actionLabel="Choose material" onAction={() => router.replace('/upload')} />
      </Screen>
    );
  }

  const footer = <Button label={`Generate ${plural(count, 'study set')}`} icon="sparkle" onPress={onGenerate} loading={busy} disabled={count === 0} />;

  return (
    <Screen scroll footer={footer} gap={14}>
      <ScreenHeader back title="Generate" />
      <View>
        <Text variant="h1" style={styles.h1}>
          What should I make?
        </Text>
        <Text variant="p" style={styles.sub}>
          {title}
        </Text>
      </View>
      <View style={styles.grid}>
        {OPTIONS.map((o) => (
          <OptionTile key={o.kind} option={o} selected={kinds.has(o.kind)} locked={isLocked(usage.data, o.feature)} onPress={toggleKind} />
        ))}
      </View>
      {kinds.has('flashcards') || kinds.has('quiz') ? (
        <Card padding={16} style={styles.counts}>
          {kinds.has('flashcards') ? (
            <Stepper label="Flashcards" value={flashcards} minusDisabled={flashcards <= 10} plusDisabled={flashcards >= 100} onMinus={() => setFlashcards((n) => Math.max(10, n - 5))} onPlus={() => setFlashcards((n) => Math.min(100, n + 5))} />
          ) : null}
          {kinds.has('flashcards') && kinds.has('quiz') ? <View style={styles.divider} /> : null}
          {kinds.has('quiz') ? (
            <Stepper
              label="Quiz questions"
              value={quizCount}
              minusDisabled={quizIndex <= 0}
              plusDisabled={quizIndex >= QUIZ_COUNTS.length - 1}
              onMinus={() => setQuizCount(QUIZ_COUNTS[Math.max(0, quizIndex - 1)])}
              onPlus={() => setQuizCount(QUIZ_COUNTS[Math.min(QUIZ_COUNTS.length - 1, quizIndex + 1)])}
            />
          ) : null}
        </Card>
      ) : null}
      <Text variant="lbl">Difficulty</Text>
      <SegmentedControl options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} />
      {topics.data && topics.data.length > 0 ? (
        <>
          <Text variant="lbl">Focus (optional)</Text>
          <View style={styles.wrap}>
            {topics.data.map((t) => (
              <Chip key={t.id} label={t.name} selected={focus.has(t.name)} onPress={() => toggleFocus(t.name)} />
            ))}
          </View>
        </>
      ) : null}
      {message ? (
        <Text variant="sm" weight="600" color={colors.danger} accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  h1: { fontSize: 24, lineHeight: 29 },
  sub: { marginTop: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s10 },
  opt: { width: '30%', flexGrow: 1, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.cardBorder, borderRadius: radius.option, padding: spacing.s14, gap: spacing.sm },
  optSelected: { borderColor: colors.inkViolet, backgroundColor: colors.surfaceTint },
  optIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tick: { position: 'absolute', top: 12, right: 12, width: 18, height: 18, borderRadius: radius.pill, backgroundColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center' },
  lock: { position: 'absolute', top: 12, right: 12 },
  counts: { paddingVertical: spacing.s14, gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  value: { width: 28 },
  dim: { opacity: 0.4 },
  divider: { height: 1, backgroundColor: colors.divider },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
