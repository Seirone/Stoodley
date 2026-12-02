import { getTest, listCourses, type TestAnswer, type TestAttempt, type TestQuestion } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, IconButton, LoadingState, Screen, ScreenHeader, Text } from '@/components';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { friendlyError } from '@/lib/supabase';
import { accents, colors, fonts, radius, spacing, withAlpha } from '@/theme';

import { beginTestAttempt, saveDraft, submitForGrading } from './api';
import { demoQuizCourses, demoTestQuestions, demoTestSampleAnswer, demoTestSet } from './demo';
import { FeedbackBlock, formatClock, ScoreRing, tint } from './parts';

const AUTOSAVE_MS = 1200;
const POLL_MS = 3000;
const DEFAULT_LIMIT_SECONDS = 25 * 60;

type View_ = 'answer' | 'feedback' | 'done';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Elapsed or remaining time, derived from a start timestamp so it survives switching between views. */
const TestTimer = memo(function TestTimer({ startedAt, limitSeconds, active, onExpire }: { startedAt: number; limitSeconds: number; active: boolean; onExpire: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  const left = Math.max(0, limitSeconds - Math.floor((now - startedAt) / 1000));
  useEffect(() => {
    if (left === 0 && active) expire.current();
  }, [left, active]);
  return <Chip label={formatClock(left)} icon="clock" style={styles.timerChip} />;
});

const Segments = memo(function Segments({ total, current }: { total: number; current: number }) {
  return (
    <View style={styles.segments} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: current }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.segment, { backgroundColor: i < current ? colors.inkViolet : i === current ? colors.focus : colors.border }]} />
      ))}
    </View>
  );
});

/** Written test (QuizTest.md #28-29). Route param testId = study set id. */
export function WrittenTest() {
  const router = useRouter();
  const { testId } = useLocalSearchParams<{ testId: string }>();

  const test = useQuery(['test', testId], (c) => getTest(c, testId), { demo: { set: demoTestSet, questions: demoTestQuestions }, enabled: !!testId });
  const courses = useQuery(['courses'], (c) => listCourses(c), { demo: demoQuizCourses });

  const status = test.data?.set.status;
  const questions = test.data?.questions;
  const total = questions?.length ?? 0;
  const ready = status === 'ready' && total > 0;
  const { refresh } = test;

  useEffect(() => {
    if (status !== 'queued' && status !== 'generating') return;
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [status, refresh]);

  const limitSeconds = useMemo(() => {
    const raw = (test.data?.set.settings as { time_limit_minutes?: number } | null)?.time_limit_minutes;
    return raw ? raw * 60 : DEFAULT_LIMIT_SECONDS;
  }, [test.data]);

  const [attempt, setAttempt] = useState<TestAttempt | null>(null);
  const [attemptError, setAttemptError] = useState<string | null>(null);
  const startedRef = useRef(false);
  const [startedAt, setStartedAt] = useState(0);
  useEffect(() => {
    if (!ready || startedRef.current || attemptError) return;
    startedRef.current = true;
    beginTestAttempt(client, testId, limitSeconds)
      .then((a) => {
        setStartedAt(Date.now());
        setAttempt(a);
      })
      .catch((e) => {
        startedRef.current = false;
        setAttemptError(friendlyError(e));
      });
  }, [ready, attemptError, testId, limitSeconds]);

  const [index, setIndex] = useState(0);
  const [view, setView] = useState<View_>('answer');
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [graded, setGraded] = useState<Record<string, TestAnswer>>({});
  const [grading, setGrading] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const question: TestQuestion | undefined = questions?.[index];
  // Demo mode pre-fills the design's sample answer on question 2.
  const demoPrefill = question && question.position === 2 ? demoTestSampleAnswer : '';
  const text = question ? (texts[question.id] ?? demoPrefill) : '';
  const gradedAnswer = question ? graded[question.id] : undefined;

  const onChangeText = useCallback(
    (value: string) => {
      if (!question || !attempt) return;
      const qid = question.id;
      setTexts((prev) => ({ ...prev, [qid]: value }));
      setSaveState('saving');
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        saveDraft(client, { attemptId: attempt.id, questionId: qid, text: value })
          .then(() => setSaveState('saved'))
          .catch(() => setSaveState('error'));
      }, AUTOSAVE_MS);
    },
    [question, attempt],
  );

  const onSubmit = useCallback(async () => {
    if (!question || !attempt || grading || gradedAnswer) return;
    clearTimeout(saveTimer.current);
    setGrading(true);
    setError(null);
    try {
      const answer = await submitForGrading(client, { attemptId: attempt.id, question, text });
      setGraded((prev) => ({ ...prev, [question.id]: answer }));
      invalidateQueries('dashboard');
      invalidateQueries('progress');
      invalidateQueries('topics');
      setView('feedback');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setGrading(false);
    }
  }, [question, attempt, grading, gradedAnswer, text]);

  const onExpire = useCallback(() => {
    if (view === 'answer') void onSubmit();
  }, [view, onSubmit]);

  const onHint = useCallback(() => {
    Alert.alert('Hint', question?.hint ?? 'There is no hint for this question.');
  }, [question]);

  const onQuit = useCallback(() => {
    Alert.alert('Quit test?', 'Answers you have already submitted are kept.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Quit', style: 'destructive', onPress: () => (router.canGoBack() ? router.back() : router.replace('/home')) },
    ]);
  }, [router]);

  const onNext = useCallback(() => {
    if (index < total - 1) {
      setIndex((i) => i + 1);
      setView('answer');
      setSaveState('idle');
      setError(null);
    } else {
      setView('done');
    }
  }, [index, total]);

  const onDictate = useCallback(() => inputRef.current?.focus(), []);
  const showFeedback = useCallback(() => setView('feedback'), []);
  const backToAnswer = useCallback(() => setView('answer'), []);
  const leave = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/home')), [router]);

  if (test.loading) {
    return (
      <Screen>
        <LoadingState label="Loading your test" />
      </Screen>
    );
  }
  if (test.error || !test.data) {
    return (
      <Screen>
        <ErrorState message={test.error} onRetry={test.reload} />
      </Screen>
    );
  }
  if (status === 'failed') {
    return (
      <Screen>
        <ErrorState message={test.data.set.error ?? 'The test could not be generated.'} onRetry={leave} />
      </Screen>
    );
  }
  if (status === 'queued' || status === 'generating') {
    return (
      <Screen>
        <LoadingState label="Generating your written test. This usually takes under a minute." />
      </Screen>
    );
  }
  if (total === 0) {
    return (
      <Screen>
        <EmptyState title="This test has no questions" actionLabel="Go back" onAction={leave} />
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
        <LoadingState label="Starting test" />
      </Screen>
    );
  }

  if (view === 'done') {
    return <DoneView questions={questions ?? []} graded={graded} onDone={leave} />;
  }

  if (view === 'feedback' && gradedAnswer) {
    return <FeedbackView question={question} answer={gradedAnswer} last={index === total - 1} onBack={backToAnswer} onNext={onNext} />;
  }

  const courseName = courses.data?.find((c) => c.id === test.data?.set.course_id)?.name;
  const words = wordCount(text);
  const saveLabel = saveState === 'saving' ? 'saving…' : saveState === 'error' ? 'not saved' : 'autosaved';
  const locked = grading || !!gradedAnswer;

  return (
    <Screen
      keyboard
      footer={
        <View style={styles.footer}>
          {error ? (
            <Text variant="sm" weight="600" color={colors.danger} align="center">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button label="Hint" variant="secondary" icon="lightbulb" fullWidth={false} style={styles.hintButton} onPress={onHint} size="lg" />
            <View style={styles.fill}>
              {gradedAnswer ? (
                <Button label="See feedback" onPress={showFeedback} />
              ) : (
                <Button label={grading ? 'Grading…' : 'Submit answer'} onPress={onSubmit} loading={grading} disabled={text.trim().length === 0} />
              )}
            </View>
          </View>
        </View>
      }>
      <View style={styles.top}>
        <IconButton icon="x" label="Quit test" onPress={onQuit} />
        <View style={styles.titleBlock}>
          <Text variant="title" weight="700" color={colors.text}>{`Question ${index + 1} of ${total}`}</Text>
          <Text variant="sm" numberOfLines={1}>{`${courseName ? `${courseName} · ` : ''}Written test`}</Text>
        </View>
        <TestTimer startedAt={startedAt} limitSeconds={limitSeconds} active={!gradedAnswer} onExpire={onExpire} />
      </View>

      <Segments total={total} current={index} />

      <Card style={styles.questionCard}>
        <Text variant="sm" weight="800" color={accents.pink.deep} style={styles.points}>{`${question.points} POINTS`}</Text>
        <Text variant="h2Heavy" style={styles.prompt}>
          {question.prompt}
        </Text>
      </Card>

      <View style={[styles.answerBlock, styles.fill]}>
        <Text variant="field" weight="700" color={colors.heading}>
          Your answer
        </Text>
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={onChangeText}
          editable={!locked}
          multiline
          textAlignVertical="top"
          placeholder="Write your answer here"
          placeholderTextColor={colors.placeholder}
          accessibilityLabel="Your answer"
          style={styles.textarea}
        />
      </View>

      <View style={styles.answerFooter}>
        <Text variant="sm">{`${words} ${words === 1 ? 'word' : 'words'} · ${saveLabel}`}</Text>
        <Chip label="Dictate" icon="mic" onPress={onDictate} style={styles.footChip} />
      </View>
    </Screen>
  );
}

interface FeedbackViewProps {
  question: TestQuestion;
  answer: TestAnswer;
  last: boolean;
  onBack: () => void;
  onNext: () => void;
}

function FeedbackView({ question, answer, last, onBack, onNext }: FeedbackViewProps) {
  const fb = answer.feedback;
  const score = answer.score ?? 0;
  const ratio = question.points > 0 ? score / question.points : 0;
  return (
    <Screen scroll gap={12} footer={<Button label={last ? 'Finish test' : 'Next question'} onPress={onNext} />}>
      <ScreenHeader back onBack={onBack} title={`Feedback · Q${question.position}`} />

      <Card style={styles.scoreCard}>
        <ScoreRing value={ratio} size={76} stroke={8} color={ratio >= 0.6 ? colors.success : accents.coral.fg}>
          <View style={styles.smallDisc}>
            <Text variant="h2Heavy" color={tint.successTitle} style={styles.smallScore}>{`${score}/${question.points}`}</Text>
          </View>
        </ScoreRing>
        <View style={styles.fill}>
          <Text variant="p" weight="800" color={colors.heading} style={styles.scoreTitle}>
            {fb?.summary ?? 'Graded'}
          </Text>
          {fb?.detail ? (
            <Text variant="sm" style={styles.scoreDetail}>
              {fb.detail}
            </Text>
          ) : null}
        </View>
      </Card>

      <FeedbackBlock title="What you got right" icon="check-circle" background={tint.successBg} titleColor={tint.successTitle} bulletColor={colors.success} items={fb?.got_right ?? []} />
      <FeedbackBlock title="What you missed" icon="alert-circle" background={tint.warnBg} titleColor={tint.warnTitle} bulletColor={tint.warnBullet} items={fb?.missed ?? []} />

      <Card background={colors.surfaceSoft} borderColor={colors.lavenderBorder} flat style={styles.modelCard}>
        <Text variant="p" weight="700" color={colors.heading}>
          Model answer
        </Text>
        <Text variant="sm" color={colors.textSoft} style={styles.modelText}>
          {fb?.model_answer ?? question.model_answer}
        </Text>
      </Card>
    </Screen>
  );
}

function DoneView({ questions, graded, onDone }: { questions: TestQuestion[]; graded: Record<string, TestAnswer>; onDone: () => void }) {
  const { points, max } = useMemo(() => {
    let p = 0;
    let m = 0;
    for (const q of questions) {
      m += q.points;
      p += graded[q.id]?.score ?? 0;
    }
    return { points: p, max: m };
  }, [questions, graded]);
  const ratio = max > 0 ? points / max : 0;
  return (
    <Screen scroll footer={<Button label="Done" onPress={onDone} />}>
      <ScreenHeader title="Test complete" />
      <Card style={styles.scoreCard}>
        <ScoreRing value={ratio} size={76} stroke={8} color={ratio >= 0.6 ? colors.success : accents.coral.fg}>
          <View style={styles.smallDisc}>
            <Text variant="h2Heavy" color={tint.successTitle} style={styles.smallScore}>{`${Math.round(ratio * 100)}%`}</Text>
          </View>
        </ScoreRing>
        <View style={styles.fill}>
          <Text variant="p" weight="800" color={colors.heading} style={styles.scoreTitle}>{`${points} of ${max} points`}</Text>
          <Text variant="sm" style={styles.scoreDetail}>
            Review each answer below to see where to improve.
          </Text>
        </View>
      </Card>
      {questions.map((q) => (
        <Card key={q.id} flat style={styles.doneRow}>
          <Text variant="p" weight="700" color={colors.text} style={styles.fill} numberOfLines={2}>{`Q${q.position}. ${q.prompt}`}</Text>
          <Text variant="p" weight="800" color={colors.heading}>{`${graded[q.id]?.score ?? 0}/${q.points}`}</Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  footer: { gap: spacing.sm },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  titleBlock: { flex: 1, alignItems: 'center' },
  timerChip: { height: 32, paddingHorizontal: spacing.s10 },
  segments: { flexDirection: 'row', gap: spacing.s6 },
  segment: { flex: 1, height: 6, borderRadius: 6 },
  questionCard: { gap: spacing.sm },
  points: { letterSpacing: 0.4 },
  prompt: { fontSize: 19, lineHeight: 26.6 },
  answerBlock: { gap: spacing.s6 },
  textarea: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.focus,
    backgroundColor: colors.white,
    padding: spacing.lg,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 24,
    color: colors.text,
    boxShadow: `0 0 0 4px ${withAlpha(colors.focus, 0.12)}`,
  },
  answerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footChip: { height: 32 },
  actions: { flexDirection: 'row', gap: spacing.s10 },
  hintButton: { width: 130 },
  scoreCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14 },
  smallDisc: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  smallScore: { fontSize: 20, lineHeight: 24 },
  scoreTitle: { fontSize: 16, lineHeight: 21 },
  scoreDetail: { lineHeight: 18, marginTop: spacing.xxs },
  modelCard: { gap: spacing.s6, padding: spacing.s14, borderRadius: radius.option },
  modelText: { fontSize: 13, lineHeight: 20 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.s14 },
});
