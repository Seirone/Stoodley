import { useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { Button, Card, EmptyState, IconButton, Mascot, ProgressBar, Screen, Text } from '@/components';
import { invalidateQueries } from '@/hooks/use-query';
import { friendlyError } from '@/lib/supabase';
import { colors, gradients, radius, withAlpha, spacing } from '@/theme';

import { enableReadyNotification, type NotifyResult } from './actions';
import { resetFlow, useFlow } from './flow';
import { plural } from './helpers';
import { CheckMark } from './parts';
import type { BatchJob } from './types';
import { useBatchProgress } from './useBatchProgress';

type StepState = 'done' | 'active' | 'pending' | 'failed';
interface Step {
  key: string;
  label: string;
  state: StepState;
  right?: string;
}

const ORB = 200;

const Orb = memo(function Orb() {
  return (
    <View style={styles.orbWrap}>
      <View style={styles.ringOuter} />
      <View style={styles.ringInner} />
      <Svg width={ORB} height={ORB} style={styles.orbSvg}>
        <Defs>
          <RadialGradient id="orb" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={colors.white} />
            <Stop offset="0.7" stopColor={gradients.illustration.colors[1]} />
            <Stop offset="1" stopColor={gradients.illustration.colors[1]} />
          </RadialGradient>
        </Defs>
        <Circle cx={ORB / 2} cy={ORB / 2} r={ORB / 2} fill="url(#orb)" />
      </Svg>
      <View style={styles.orbMascot}>
        <Mascot size={150} />
      </View>
    </View>
  );
});

const StepRow = memo(function StepRow({ step }: { step: Step }) {
  return (
    <View style={styles.step}>
      {step.state === 'active' ? (
        <View style={styles.spinner}>
          <ActivityIndicator size="small" color={colors.inkViolet} />
        </View>
      ) : (
        <CheckMark checked={step.state === 'done'} />
      )}
      <Text variant="p" weight={step.state === 'active' ? '700' : '500'} color={step.state === 'pending' ? colors.muted : step.state === 'failed' ? colors.danger : colors.text} style={styles.stepText}>
        {step.label}
      </Text>
      {step.right ? (
        <Text variant="sm" weight="700">
          {step.right}
        </Text>
      ) : null}
    </View>
  );
});

function stepLabel(job: BatchJob, quizCount: number): string {
  switch (job.kind) {
    case 'flashcards':
      return 'Writing flashcards';
    case 'quiz':
      return `Building quiz · ${plural(quizCount, 'question')}`;
    case 'notes':
      return 'Summarising notes';
    case 'written_test':
      return 'Writing practice test';
    case 'lesson':
      return 'Preparing lesson';
    case 'podcast':
      return 'Recording podcast';
  }
}

function buildSteps(jobs: BatchJob[], fileCount: number, quizCount: number): Step[] {
  const started = jobs.some((j) => j.status !== 'queued');
  const working = jobs.some((j) => j.progress > 0);
  const steps: Step[] = [
    { key: 'read', label: `Read ${plural(fileCount, 'file')}`, state: started ? 'done' : 'active' },
    { key: 'concepts', label: 'Found key concepts', state: working ? 'done' : started ? 'active' : 'pending' },
  ];
  // The first unfinished job that has begun is shown as the active step.
  for (const j of jobs) {
    const state: StepState = j.status === 'succeeded' ? 'done' : j.status === 'failed' || j.status === 'canceled' ? 'failed' : j.status === 'running' ? 'active' : 'pending';
    steps.push({ key: j.job_id, label: stepLabel(j, quizCount), state, right: state === 'active' ? `${Math.round(j.progress)}%` : undefined });
  }
  return steps;
}

export function ProcessingScreen() {
  const router = useRouter();
  const flow = useFlow();
  const { jobs, error } = useBatchProgress(flow);
  const [notify, setNotify] = useState<'idle' | 'busy' | NotifyResult>('idle');
  const [notifyError, setNotifyError] = useState<string | null>(null);

  const percent = useMemo(() => {
    if (jobs.length === 0) return 0;
    const sum = jobs.reduce((n, j) => n + (j.status === 'succeeded' ? 100 : j.progress), 0);
    return Math.min(100, Math.round(sum / jobs.length));
  }, [jobs]);
  const steps = useMemo(() => buildSteps(jobs, flow.fileNames.length, flow.quizCount), [jobs, flow.fileNames.length, flow.quizCount]);
  const failed = jobs.filter((j) => j.status === 'failed' || j.status === 'canceled').length;
  const finished = jobs.length > 0 && jobs.every((j) => j.status === 'succeeded');
  const allSettled = jobs.length > 0 && jobs.every((j) => j.status === 'succeeded' || j.status === 'failed' || j.status === 'canceled');

  const subtitle = flow.fileNames.length === 0 ? '' : flow.fileNames.length === 1 ? flow.fileNames[0] : `${flow.fileNames[0]} + ${flow.fileNames.length - 1} more`;

  useEffect(() => {
    if (!allSettled) return;
    for (const prefix of ['library', 'dashboard', 'materials', 'material', 'course', 'study-set']) invalidateQueries(prefix);
  }, [allSettled]);

  const leave = useCallback(() => {
    resetFlow();
    router.replace('/home');
  }, [router]);

  const onClose = useCallback(() => {
    if (allSettled || Platform.OS === 'web') {
      leave();
      return;
    }
    Alert.alert('Leave this screen?', 'Your study sets keep building in the background. We will let you know when they are ready.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', onPress: leave },
    ]);
  }, [allSettled, leave]);

  const onNotify = useCallback(async () => {
    setNotify('busy');
    setNotifyError(null);
    try {
      setNotify(await enableReadyNotification());
    } catch (e) {
      setNotify('idle');
      setNotifyError(friendlyError(e));
    }
  }, []);

  const openLibrary = useCallback(() => {
    resetFlow();
    router.replace('/library');
  }, [router]);

  if (!flow.batchId && jobs.length === 0) {
    return (
      <Screen>
        <EmptyState title="Nothing is building" message="Start from a PDF, a recording or your notes." actionLabel="Add study material" onAction={() => router.replace('/create')} />
      </Screen>
    );
  }

  const heading = finished ? 'Your study kit is ready' : allSettled && failed > 0 ? 'Some sets did not finish' : 'Building your study kit…';
  const footer = finished || allSettled ? (
    <Button label={finished ? 'Open Library' : 'Back to Home'} onPress={finished ? openLibrary : leave} />
  ) : (
    <View style={styles.footer}>
      <Text variant="sm" align="center">
        This usually takes about a minute. You can leave this screen.
      </Text>
      <Button
        label={notify === 'on' ? "We'll notify you" : 'Notify me when ready'}
        icon={notify === 'on' ? 'check' : 'bell'}
        variant="secondary"
        size="md"
        loading={notify === 'busy'}
        disabled={notify === 'on'}
        onPress={onNotify}
      />
      {notify === 'denied' ? (
        <Text variant="sm" align="center" color={colors.danger}>
          Notifications are off for Stoodley. Turn them on in Settings to get a ping.
        </Text>
      ) : null}
      {notifyError ? (
        <Text variant="sm" align="center" color={colors.danger}>
          {notifyError}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen scroll footer={footer} gap={16}>
      <View style={styles.top}>
        <IconButton icon="x" label="Close" onPress={onClose} />
      </View>
      <Orb />
      <View style={styles.heading}>
        <Text variant="h1" align="center" style={styles.h1}>
          {heading}
        </Text>
        {subtitle ? (
          <Text variant="p" align="center" numberOfLines={2} style={styles.sub}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.progressRow}>
        <ProgressBar value={percent / 100} height={10} style={styles.flex} />
        <Text variant="p" weight="700" color={colors.text}>{`${percent}%`}</Text>
      </View>
      <Card style={styles.steps}>
        {steps.map((s) => (
          <StepRow key={s.key} step={s} />
        ))}
      </Card>
      {error ? (
        <Text variant="sm" align="center" color={colors.muted}>
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  orbWrap: { alignSelf: 'center', width: ORB, height: ORB, marginTop: spacing.xs, marginVertical: 26, alignItems: 'center', justifyContent: 'center' },
  orbSvg: { position: 'absolute' },
  orbMascot: { position: 'relative', zIndex: 1 },
  ringInner: { position: 'absolute', width: ORB + 24, height: ORB + 24, borderRadius: radius.pill, backgroundColor: withAlpha(colors.white, 0.5) },
  ringOuter: { position: 'absolute', width: ORB + 52, height: ORB + 52, borderRadius: radius.pill, backgroundColor: withAlpha(colors.white, 0.25) },
  heading: { marginTop: spacing.s14 },
  h1: { fontSize: 26, lineHeight: 31 },
  sub: { marginTop: spacing.s6 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  steps: { gap: spacing.s14 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
  stepText: { flex: 1 },
  spinner: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  footer: { gap: spacing.s10 },
});
