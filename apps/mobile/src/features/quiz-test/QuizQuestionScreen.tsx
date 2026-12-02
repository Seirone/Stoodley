import { getQuiz, listTopics, type QuizAttempt, type QuizQuestion, type StudySet } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, Icon, IconButton, LoadingState, Mascot, ProgressBar, Screen, Text } from '@/components';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { friendlyError } from '@/lib/supabase';
import { accents, colors, radius, spacing } from '@/theme';

import { beginQuizAttempt, completeQuiz, recordQuizAnswer, SECONDS_PER_QUESTION } from './api';
import { demoQuizQuestions, demoQuizSet, demoQuizTopics } from './demo';
import { AnswerOption, formatClock, tint, type AnswerState } from './parts';

interface QuizData {
  set: StudySet;
  questions: QuizQuestion[];
}

const demoQuiz: QuizData = { set: demoQuizSet, questions: demoQuizQuestions };
const POLL_MS = 3000;

function buzz(kind: 'success' | 'error') {
  Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => undefined);
}

interface QuestionTimerProps {
  seconds: number;
  active: boolean;
  onExpire: () => void;
}

/** Per-question countdown. Mounted with key=question id so it restarts on every question. */
const QuestionTimer = memo(function QuestionTimer({ seconds, active, onExpire }: QuestionTimerProps) {
  const [left, setLeft] = useState(seconds);
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(id);
  }, [active]);
  useEffect(() => {
    if (left === 0 && active) expire.current();
  }, [left, active]);
  return <Chip label={formatClock(left)} icon="clock" style={styles.timerChip} />;
});

/** Question screen (QuizTest.md #26). Route param quizId = study set id; timed=1 turns on the per-question timer. */
export function QuizQuestionScreen() {
  const router = useRouter();
  const { quizId, timed } = useLocalSearchParams<{ quizId: string; timed?: string }>();

  const quiz = useQuery(['quiz', quizId], (c) => getQuiz(c, quizId), { demo: demoQuiz, enabled: !!quizId });
  const courseId = quiz.data?.set.course_id;
  const topics = useQuery(['topics', courseId], (c) => listTopics(c, courseId as string), { demo: demoQuizTopics, enabled: !!courseId });

  const status = quiz.data?.set.status;
  const questions = quiz.data?.questions;
  const total = questions?.length ?? 0;
  const ready = status === 'ready' && total > 0;
  const { refresh } = quiz;

  useEffect(() => {
    if (status !== 'queued' && status !== 'generating') return;
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [status, refresh]);

  const shownAt = useRef(0);
  const [attempt, setAttempt] = useState<QuizAttempt | null>(null);
  const [attemptError, setAttemptError] = useState<string | null>(null);
  const startedRef = useRef(false);
  useEffect(() => {
    if (!ready || startedRef.current || attemptError) return;
    startedRef.current = true;
    beginQuizAttempt(client, quizId, timed === '1', total)
      .then((a) => {
        shownAt.current = Date.now();
        setAttempt(a);
      })
      .catch((e) => {
        startedRef.current = false;
        setAttemptError(friendlyError(e));
      });
  }, [ready, attemptError, quizId, timed, total]);

  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null | undefined>(undefined);
  const [flagged, setFlagged] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const question = questions?.[index];
  const answered = selected !== undefined;
  const isTimed = timed === '1' || !!attempt?.timed;

  const submit = useCallback(
    async (choice: number | null) => {
      if (!question || !attempt || answering || selected !== undefined) return;
      setAnswering(true);
      setActionError(null);
      try {
        const correct = await recordQuizAnswer(client, { attemptId: attempt.id, question, selected: choice, timeMs: Date.now() - shownAt.current });
        setSelected(choice);
        if (choice !== null) buzz(correct ? 'success' : 'error');
      } catch (e) {
        setActionError(friendlyError(e));
      } finally {
        setAnswering(false);
      }
    },
    [question, attempt, answering, selected],
  );

  const onSelect = useCallback((i: number) => void submit(i), [submit]);
  const onExpire = useCallback(() => void submit(null), [submit]);

  const onNext = useCallback(async () => {
    if (!attempt) return;
    if (index < total - 1) {
      setIndex((i) => i + 1);
      setSelected(undefined);
      setFlagged(false);
      setActionError(null);
      shownAt.current = Date.now();
      return;
    }
    setFinishing(true);
    setActionError(null);
    try {
      await completeQuiz(client, attempt.id);
      invalidateQueries('dashboard');
      invalidateQueries('progress');
      invalidateQueries('topics');
      router.replace({ pathname: '/quiz/[quizId]/results', params: { quizId, attemptId: attempt.id } });
    } catch (e) {
      setActionError(friendlyError(e));
      setFinishing(false);
    }
  }, [attempt, index, total, router, quizId]);

  const onQuit = useCallback(() => {
    Alert.alert('Quit quiz?', 'Your answers so far are saved, but this attempt will not be scored.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Quit', style: 'destructive', onPress: () => (router.canGoBack() ? router.back() : router.replace('/home')) },
    ]);
  }, [router]);

  const toggleFlag = useCallback(() => setFlagged((f) => !f), []);

  if (quiz.loading) {
    return (
      <Screen>
        <LoadingState label="Loading your quiz" />
      </Screen>
    );
  }
  if (quiz.error || !quiz.data) {
    return (
      <Screen>
        <ErrorState message={quiz.error} onRetry={quiz.reload} />
      </Screen>
    );
  }
  if (status === 'failed') {
    return (
      <Screen>
        <ErrorState message={quiz.data.set.error ?? 'The quiz could not be generated.'} onRetry={() => router.replace('/quiz/new')} />
      </Screen>
    );
  }
  if (status === 'queued' || status === 'generating') {
    return (
      <Screen>
        <LoadingState label="Generating your quiz. This usually takes under a minute." />
      </Screen>
    );
  }
  if (total === 0) {
    return (
      <Screen>
        <EmptyState title="This quiz has no questions" actionLabel="New quiz" onAction={() => router.replace('/quiz/new')} />
      </Screen>
    );
  }
  if (attemptError) {
    return (
      <Screen>
        <ErrorState message={attemptError} onRetry={() => setAttemptError(null)} />
      </Screen>
    );
  }
  if (!attempt || !question) {
    return (
      <Screen>
        <LoadingState label="Starting quiz" />
      </Screen>
    );
  }

  const topicName = topics.data?.find((t) => t.id === question.topic_id)?.name;
  const isLast = index === total - 1;
  const correct = answered && selected === question.correct_index;

  return (
    <Screen
      scroll
      footer={
        <View style={styles.footer}>
          {actionError ? (
            <Text variant="sm" weight="600" color={colors.danger} align="center">
              {actionError}
            </Text>
          ) : null}
          <Button label={isLast ? 'See results' : 'Next question'} onPress={onNext} disabled={!answered} loading={finishing} />
        </View>
      }>
      <View style={styles.top}>
        <IconButton icon="x" label="Quit quiz" onPress={onQuit} />
        <Text variant="title" weight="700" color={colors.text}>{`Question ${index + 1} of ${total}`}</Text>
        <IconButton icon="flag" label={flagged ? 'Unflag question' : 'Flag question'} variant={flagged ? 'solid' : 'outline'} onPress={toggleFlag} />
      </View>

      <ProgressBar value={(index + 1) / total} height={8} track={colors.border} />

      <View style={styles.chips}>
        {topicName ? (
          <View style={styles.topicChip}>
            <Text variant="chip" color={accents.blue.deep} numberOfLines={1}>
              {topicName}
            </Text>
          </View>
        ) : null}
        {isTimed ? <QuestionTimer key={question.id} seconds={SECONDS_PER_QUESTION} active={!answered} onExpire={onExpire} /> : null}
      </View>

      <Text variant="h1" style={styles.prompt}>
        {question.prompt}
      </Text>

      <View style={styles.options}>
        {question.choices.map((choice, i) => {
          let state: AnswerState = 'default';
          if (answered && i === question.correct_index) state = 'correct';
          else if (answered && i === selected) state = 'wrong';
          return <AnswerOption key={`${question.id}-${i}`} index={i} text={choice} state={state} disabled={answered || answering} onPress={onSelect} />;
        })}
      </View>

      {answered ? (
        <Card
          background={correct ? tint.successBg : colors.dangerSoft}
          borderColor={correct ? tint.successBorder : colors.dangerSoft}
          flat
          style={styles.feedback}>
          <View style={styles.feedbackHead}>
            <Mascot size={30} />
            <Text variant="p" weight="700" color={correct ? tint.successTitle : colors.dangerStrong} style={styles.feedbackTitle}>
              {selected === null ? "Time's up." : correct ? 'Correct! Nice work.' : 'Not quite.'}
            </Text>
            {selected === null ? <Icon name="clock" size={16} color={colors.dangerStrong} /> : null}
          </View>
          <Text variant="sm" color={colors.text} style={styles.explanation}>
            {question.explanation}
          </Text>
          {question.source_label ? (
            <Text variant="sm" weight="700" color={colors.text}>{`Source: ${question.source_label}`}</Text>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  topicChip: { height: 30, paddingHorizontal: spacing.s14, borderRadius: radius.pill, justifyContent: 'center', backgroundColor: accents.blue.bg },
  timerChip: { height: 30 },
  prompt: { fontSize: 23, lineHeight: 30, letterSpacing: -0.3 },
  options: { gap: spacing.s10 },
  feedback: { gap: spacing.s6 },
  feedbackHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  feedbackTitle: { fontSize: 15, lineHeight: 20 },
  explanation: { fontSize: 13, lineHeight: 19.5 },
});
