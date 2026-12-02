import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { getQuiz, getQuizResult, listQuizAttempts, type QuizResult } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, ErrorState, Icon, IconButton, LoadingState, Mascot, Screen, Text } from '@/components';
import { useFirstName } from '@/hooks/use-auth';
import { useQuery } from '@/hooks/use-query';
import { isDemo } from '@/lib/demo';
import { accents, colors, layout, spacing } from '@/theme';

import { demoQuizAttempts, demoQuizQuestions, demoQuizResult, demoQuizSet } from './demo';
import { formatDuration, ScoreRing } from './parts';

type WrongItem = QuizResult['wrong'][number];

const GOOD_SCORE = 70;

const ReviewCard = memo(function ReviewCard({ item }: { item: WrongItem }) {
  const { question, answer } = item;
  const yours = answer.selected_index === null ? 'No answer (time ran out)' : (question.choices[answer.selected_index] ?? '');
  const right = question.choices[question.correct_index] ?? '';
  return (
    <Card flat style={styles.review}>
      <Text variant="p" weight="700" color={colors.text}>{`Q${question.position}. ${question.prompt}`}</Text>
      <View style={styles.answerRow}>
        <Icon name="x" size={16} color={colors.dangerStrong} />
        <Text variant="sm" color={colors.dangerStrong} style={styles.answerText}>{`Your answer: ${yours}`}</Text>
      </View>
      <View style={styles.answerRow}>
        <Icon name="check" size={16} color={accents.green.fg} />
        <Text variant="sm" weight="700" color={accents.green.fg} style={styles.answerText}>{`Correct: ${right}`}</Text>
      </View>
      {question.explanation ? (
        <Text variant="sm" style={styles.explanation}>
          {question.explanation}
        </Text>
      ) : null}
    </Card>
  );
});

const ResultsTop = memo(function ResultsTop({ onClose, onShare }: { onClose: () => void; onShare: () => void }) {
  return (
    <View style={styles.topRow}>
      <IconButton icon="x" label="Close" onPress={onClose} />
      <Text variant="h2Heavy">Results</Text>
      <IconButton icon="share" label="Share" onPress={onShare} />
    </View>
  );
});

const keyOf = (item: WrongItem) => item.answer.id;
const Separator = () => <View style={styles.separator} />;

/** Quiz results and review (QuizTest.md #27). Params: quizId, attemptId. */
export function QuizResults() {
  const router = useRouter();
  const { quizId, attemptId } = useLocalSearchParams<{ quizId: string; attemptId?: string }>();
  const firstName = useFirstName();
  const insets = useSafeAreaInsets();

  const result = useQuery(['quiz-result', attemptId], (c) => getQuizResult(c, attemptId as string), {
    demo: demoQuizResult,
    enabled: !!attemptId || isDemo,
  });
  const attempts = useQuery(['quiz-attempts', quizId], (c) => listQuizAttempts(c, quizId), { demo: demoQuizAttempts, enabled: !!quizId });
  const quiz = useQuery(['quiz', quizId], (c) => getQuiz(c, quizId), { demo: { set: demoQuizSet, questions: demoQuizQuestions }, enabled: !!quizId });

  const attempt = result.data?.attempt;
  const score = Math.round(attempt?.score_percent ?? 0);

  const subtitle = useMemo(() => {
    if (!attempt) return '';
    const parts: string[] = [];
    const earlier = (attempts.data ?? []).find((a) => a.id !== attempt.id && a.finished_at && a.score_percent !== null && a.started_at < attempt.started_at);
    if (earlier && earlier.score_percent !== null && attempt.score_percent !== null) {
      const delta = Math.round(attempt.score_percent - earlier.score_percent);
      parts.push(`${delta >= 0 ? '+' : '−'}${Math.abs(delta)}% on last attempt`);
    }
    if (attempt.duration_seconds) parts.push(formatDuration(attempt.duration_seconds));
    return parts.join(' · ');
  }, [attempt, attempts.data]);

  const weakest = useMemo(() => {
    const rows = (result.data?.by_topic ?? []).filter((t) => t.topic_id && t.total > 0 && t.correct < t.total);
    rows.sort((a, b) => a.correct / a.total - b.correct / b.total);
    return rows[0];
  }, [result.data]);

  const courseId = quiz.data?.set.course_id;

  const onRetake = useCallback(() => router.replace({ pathname: '/quiz/[quizId]', params: { quizId } }), [router, quizId]);
  const onPractice = useCallback(() => {
    if (!weakest?.topic_id) return;
    router.replace({ pathname: '/quiz/new', params: { courseId: courseId ?? '', topic: weakest.topic_id } });
  }, [router, weakest, courseId]);
  const onClose = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/home')), [router]);
  const onShare = useCallback(() => {
    if (!attempt) return;
    void Share.share({ message: `I scored ${score}% (${attempt.correct_count ?? 0} / ${attempt.question_count ?? 0}) on my Stoodley quiz.` }).catch(() => undefined);
  }, [attempt, score]);

  const renderItem: ListRenderItem<WrongItem> = useCallback(({ item }) => <ReviewCard item={item} />, []);

  if (result.loading) {
    return (
      <Screen>
        <ResultsTop onClose={onClose} onShare={onShare} />
        <LoadingState label="Loading your results" />
      </Screen>
    );
  }
  if (result.error || !result.data || !attempt) {
    return (
      <Screen>
        <ResultsTop onClose={onClose} onShare={onShare} />
        <ErrorState message={result.error} onRetry={result.reload} />
      </Screen>
    );
  }

  const wrong = result.data.wrong;

  return (
    <Screen padded={false}>
      <FlashList
        data={wrong}
        renderItem={renderItem}
        keyExtractor={keyOf}
        ItemSeparatorComponent={Separator}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: spacing.gutter, paddingTop: insets.top + layout.topGap, paddingBottom: Math.max(insets.bottom, layout.bottomGap) }}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <ResultsTop onClose={onClose} onShare={onShare} />

            <View style={styles.scoreRow}>
              <ScoreRing value={score / 100} size={132} stroke={14} color={colors.inkViolet}>
                <View style={styles.disc}>
                  <Text variant="stat" color={colors.heading} style={styles.scoreText}>{`${score}%`}</Text>
                  <Text variant="sm" weight="700">{`${attempt.correct_count ?? 0} / ${attempt.question_count ?? 0}`}</Text>
                </View>
              </ScoreRing>
              <Mascot size={96} />
            </View>

            <View style={styles.titleBlock}>
              <Text variant="h1" align="center" style={styles.title}>
                {score >= GOOD_SCORE ? `Great job, ${firstName}!` : `Keep going, ${firstName}!`}
              </Text>
              {subtitle ? (
                <Text variant="p" align="center" style={styles.subtitle}>
                  {subtitle}
                </Text>
              ) : null}
            </View>

            <View style={styles.stats}>
              {result.data.by_topic.map((t) => {
                const pct = t.total ? Math.round((t.correct / t.total) * 100) : 0;
                return (
                  <Card key={t.topic_id ?? 'general'} padding={10} style={styles.stat}>
                    <Text variant="h2Heavy" color={pct >= GOOD_SCORE ? colors.success : accents.coral.fg} align="center" style={styles.statValue}>{`${pct}%`}</Text>
                    <Text variant="sm" align="center" numberOfLines={1}>
                      {t.name ?? 'General'}
                    </Text>
                  </Card>
                );
              })}
            </View>

            {wrong.length > 0 ? <Text variant="lbl">{`Review wrong answers · ${wrong.length}`}</Text> : null}
          </View>
        }
        ListFooterComponent={
          <View style={styles.actions}>
            <View style={styles.actionCell}>
              <Button label="Retake" variant="secondary" onPress={onRetake} />
            </View>
            {weakest ? (
              <View style={styles.actionCell}>
                <Button label={`Practice ${(weakest.name ?? 'weak topic').toLowerCase()}`} onPress={onPractice} />
              </View>
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBlock: { gap: spacing.s14, paddingBottom: spacing.s14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18 },
  disc: { width: 104, height: 104, borderRadius: 52, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  scoreText: { fontSize: 32, lineHeight: 34, color: colors.heading },
  titleBlock: { alignItems: 'center', gap: spacing.xxs },
  title: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  subtitle: { marginTop: spacing.xxs },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 16, lineHeight: 20 },
  review: { gap: spacing.sm, padding: spacing.s14 },
  answerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6 },
  answerText: { flex: 1, fontSize: 13, lineHeight: 18 },
  explanation: { lineHeight: 18 },
  separator: { height: 14 },
  actions: { flexDirection: 'row', gap: spacing.s10, paddingTop: spacing.s14 },
  actionCell: { flex: 1 },
});

