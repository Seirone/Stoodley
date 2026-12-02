import { listCourses, listMaterials, listTopics, type CourseOverview, type Difficulty } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, LoadingState, Mascot, Screen, ScreenHeader, SegmentedControl, Text, Toggle } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { useQuery } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { DEMO_NOW, isDemo } from '@/lib/demo';
import { colors, radius, spacing } from '@/theme';

import { generateQuiz, SECONDS_PER_QUESTION, type QuestionCount } from './api';
import { demoQuizCourses, demoQuizMaterials, demoQuizTopics } from './demo';
import { TopicRow } from './parts';

const COUNTS = [
  { value: 10, label: '10' },
  { value: 15, label: '15' },
  { value: 20, label: '20' },
  { value: 30, label: '30' },
] as const;

const DIFFICULTIES = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
] as const;

const MAX_SOURCES = 20;
const DAY_MS = 86_400_000;

function examLine(course: CourseOverview): string {
  if (!course.next_exam_at) return course.code ?? '';
  const now = isDemo ? DEMO_NOW : new Date();
  const days = Math.ceil((new Date(course.next_exam_at).getTime() - now.getTime()) / DAY_MS);
  const name = course.next_exam_name ?? 'Exam';
  if (days < 0) return name;
  if (days === 0) return `${name} today`;
  return `${name} in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Quiz setup (QuizTest.md #25). Params: courseId, materialIds (comma list), topic (topic id) prefill from other screens. */
export function QuizSetup() {
  const router = useRouter();
  const params = useLocalSearchParams<{ courseId?: string; materialIds?: string; topic?: string }>();

  const courses = useQuery(['courses'], (c) => listCourses(c), { demo: demoQuizCourses });
  const course = courses.data?.find((c) => c.id === params.courseId) ?? courses.data?.[0];
  const courseId = course?.id;

  const materials = useQuery(['materials', courseId], (c) => listMaterials(c, courseId as string), {
    demo: demoQuizMaterials,
    enabled: !!courseId,
  });
  const topics = useQuery(['topics', courseId], (c) => listTopics(c, courseId as string), {
    demo: demoQuizTopics,
    enabled: !!courseId,
  });

  const [pickedSources, setPickedSources] = useState<string[] | null>(null);
  const [pickedTopics, setPickedTopics] = useState<string[] | null>(null);
  const [count, setCount] = useState<QuestionCount>(15);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [timed, setTimed] = useState(false);

  const readyMaterials = useMemo(() => (materials.data ?? []).filter((m) => m.status === 'ready'), [materials.data]);

  const defaultSources = useMemo(() => {
    const fromParam = params.materialIds?.split(',').filter(Boolean);
    if (fromParam?.length) return fromParam;
    return readyMaterials.slice(0, 3).map((m) => m.id);
  }, [params.materialIds, readyMaterials]);
  const sources = pickedSources ?? defaultSources;

  const defaultTopics = useMemo(() => {
    const all = topics.data ?? [];
    if (params.topic && all.some((t) => t.id === params.topic)) return [params.topic];
    if (all.length <= 3) return all.map((t) => t.id);
    return [...all]
      .sort((a, b) => a.mastery - b.mastery)
      .slice(0, 3)
      .map((t) => t.id);
  }, [params.topic, topics.data]);
  const pickedTopicIds = pickedTopics ?? defaultTopics;

  const toggleSource = useCallback(
    (id: string) => setPickedSources((prev) => ((prev ?? defaultSources).includes(id) ? (prev ?? defaultSources).filter((x) => x !== id) : [...(prev ?? defaultSources), id].slice(0, MAX_SOURCES))),
    [defaultSources],
  );
  const toggleTopic = useCallback(
    (id: string) => setPickedTopics((prev) => ((prev ?? defaultTopics).includes(id) ? (prev ?? defaultTopics).filter((x) => x !== id) : [...(prev ?? defaultTopics), id])),
    [defaultTopics],
  );

  const start = useMutation(generateQuiz);
  const onStart = useCallback(async () => {
    if (!courseId) return;
    const names = (topics.data ?? []).filter((t) => pickedTopicIds.includes(t.id)).map((t) => t.name);
    const res = await start.run(client, { courseId, materialIds: sources, topicNames: names, count, difficulty, timed });
    if (res.ok) router.replace({ pathname: '/quiz/[quizId]', params: { quizId: res.value.studySetId, timed: timed ? '1' : '0' } });
  }, [courseId, topics.data, pickedTopicIds, start, sources, count, difficulty, timed, router]);

  const onAddSource = useCallback(() => router.push('/upload'), [router]);

  if (courses.loading) {
    return (
      <Screen>
        <ScreenHeader back title="New quiz" />
        <LoadingState label="Loading your courses" />
      </Screen>
    );
  }
  if (courses.error) {
    return (
      <Screen>
        <ScreenHeader back title="New quiz" />
        <ErrorState message={courses.error} onRetry={courses.reload} />
      </Screen>
    );
  }
  if (!course) {
    return (
      <Screen>
        <ScreenHeader back title="New quiz" />
        <EmptyState title="Add a course first" message="Quizzes are built from the material in a course." actionLabel="Add a course" onAction={() => router.push('/course/new')} />
      </Screen>
    );
  }

  const allTopics = topics.data ?? [];
  const canStart = sources.length > 0 && !start.loading;

  return (
    <Screen
      scroll
      footer={
        <View style={styles.footer}>
          {start.error ? (
            <Text variant="sm" weight="600" color={colors.danger} align="center">
              {start.error}
            </Text>
          ) : null}
          <Button label="Start quiz" onPress={onStart} loading={start.loading} disabled={!canStart} />
        </View>
      }>
      <ScreenHeader back title="New quiz" />

      <Card background={colors.inkViolet} borderColor={colors.inkViolet}>
        <View style={styles.courseRow}>
          <View style={styles.courseText}>
            <Text variant="sm" weight="700" color={colors.onDarkSoft} style={styles.upper} numberOfLines={1}>
              {course.name}
            </Text>
            <Text variant="h2Heavy" color={colors.white} style={styles.courseTitle}>
              Practice quiz
            </Text>
            <Text variant="sm" color={colors.onDarkSoft} style={styles.examLine}>
              {examLine(course)}
            </Text>
          </View>
          <Mascot size={72} />
        </View>
      </Card>

      <Text variant="lbl">Source material</Text>
      {materials.loading ? (
        <LoadingState style={styles.inline} />
      ) : materials.error ? (
        <ErrorState message={materials.error} onRetry={materials.reload} style={styles.inline} />
      ) : (
        <View style={styles.wrap}>
          {readyMaterials.map((m) => (
            <Chip key={m.id} label={m.title} selected={sources.includes(m.id)} onPress={() => toggleSource(m.id)} />
          ))}
          <Chip label="+ Add" onPress={onAddSource} />
        </View>
      )}
      {!materials.loading && !materials.error && readyMaterials.length === 0 ? (
        <Text variant="sm">No processed material in this course yet. Add a file to build a quiz from it.</Text>
      ) : null}

      <Text variant="lbl">Topics</Text>
      {topics.loading ? (
        <LoadingState style={styles.inline} />
      ) : allTopics.length === 0 ? (
        <Text variant="sm">Topics appear once your material has been processed. The quiz will cover everything.</Text>
      ) : (
        <Card style={styles.topicCard}>
          {allTopics.map((t, i) => (
            <TopicRow key={t.id} id={t.id} name={t.name} checked={pickedTopicIds.includes(t.id)} first={i === 0} onToggle={toggleTopic} />
          ))}
        </Card>
      )}

      <Text variant="lbl">Questions</Text>
      <SegmentedControl options={COUNTS} value={count} onChange={setCount} />

      <Text variant="lbl">Difficulty</Text>
      <SegmentedControl options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} />

      <View style={styles.timedRow}>
          <View style={styles.courseText}>
            <Text variant="p" weight="700" color={colors.text}>
              Timed mode
            </Text>
            <Text variant="sm">{`${SECONDS_PER_QUESTION / 60} minute per question`}</Text>
          </View>
          <Toggle value={timed} onValueChange={setTimed} label={`Timed mode, ${timed ? 'on' : 'off'}`} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  courseRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  courseText: { flex: 1, gap: spacing.xxs },
  upper: { textTransform: 'uppercase', letterSpacing: 0.4 },
  courseTitle: { fontSize: 22, lineHeight: 26.4 },
  examLine: { fontSize: 13, lineHeight: 18 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  inline: { paddingVertical: spacing.md, flex: 0 },
  topicCard: { paddingVertical: spacing.xs, paddingHorizontal: spacing.lg, borderRadius: radius.card },
  timedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
