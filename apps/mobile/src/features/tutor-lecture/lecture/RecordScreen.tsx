import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, ErrorState, Icon, LoadingState, Screen, Text } from '@/components';
import { friendlyError } from '@/lib/supabase';
import { accents, colors, layout, radius, withAlpha, spacing } from '@/theme';

import { beginRecording, endRecording, saveBookmark, SIMULATE_MEDIA } from '../api';
import { demoLiveTranscript } from '../demo';
import { clock, shortDate, stamp } from '../format';
import { useCourseChoice } from '../hooks';
import { confirmAction, Glyph, InlineNote } from '../ui';

type Phase = 'starting' | 'recording' | 'paused' | 'saving' | 'denied' | 'error';

/** Decorative bars (older bars fade out, loudest are white). */
const BARS = [
  { h: 14, tone: 0 },
  { h: 28, tone: 0 },
  { h: 20, tone: 0 },
  { h: 38, tone: 1 },
  { h: 52, tone: 1 },
  { h: 34, tone: 1 },
  { h: 46, tone: 1 },
  { h: 62, tone: 2 },
  { h: 40, tone: 2 },
  { h: 56, tone: 2 },
  { h: 30, tone: 1 },
  { h: 44, tone: 2 },
  { h: 24, tone: 1 },
  { h: 36, tone: 1 },
  { h: 18, tone: 0 },
] as const;

const Waveform = memo(function Waveform({ live }: { live: boolean }) {
  return (
    <View style={styles.wave}>
      {BARS.map((b, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            { height: live ? b.h : Math.max(10, b.h * 0.45) },
            b.tone === 0 ? { backgroundColor: colors.onDarkSoft, opacity: 0.55 } : b.tone === 1 ? { backgroundColor: colors.sparkle } : { backgroundColor: colors.white },
          ]}
        />
      ))}
    </View>
  );
});

interface Bookmark {
  id: string;
  at: number;
  label: string;
}

const BOOKMARK_LABEL = 'This will be on the exam';

/** 35 · Live lecture recording: record, bookmark key moments, then pause or stop and save. */
export function RecordScreen() {
  const params = useLocalSearchParams<{ courseId?: string; title?: string }>();
  const router = useRouter();
  const choice = useCourseChoice(params.courseId);
  const course = choice.course;

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 500);

  const [phase, setPhase] = useState<Phase>('starting');
  const [error, setError] = useState<string | null>(null);
  const [materialId, setMaterialId] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [simSeconds, setSimSeconds] = useState(0);
  const startedFor = useRef<string | null>(null);
  const title = params.title ?? `Lecture · ${shortDate(new Date())}`;

  // start: permission, create the material (so bookmarks have a row), then record
  useEffect(() => {
    if (!course || startedFor.current === course.id) return;
    startedFor.current = course.id;
    let cancelled = false;
    (async () => {
      try {
        if (!SIMULATE_MEDIA) {
          const perm = await requestRecordingPermissionsAsync();
          if (!perm.granted) {
            if (!cancelled) setPhase('denied');
            return;
          }
          await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        }
        const id = await beginRecording(course.id, title);
        if (cancelled) return;
        setMaterialId(id);
        if (!SIMULATE_MEDIA) {
          await recorder.prepareToRecordAsync();
          recorder.record();
        }
        if (!cancelled) setPhase('recording');
      } catch (e) {
        if (!cancelled) {
          setError(friendlyError(e));
          setPhase('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [course, recorder, title]);

  // demo clock (real recordings read the recorder's duration)
  useEffect(() => {
    if (!SIMULATE_MEDIA || phase !== 'recording') return;
    const t = setInterval(() => setSimSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const demoOffset = 1934; // the design shows 32:14 in
  const seconds = SIMULATE_MEDIA ? demoOffset + simSeconds : Math.floor(recState.durationMillis / 1000);

  const addMark = useCallback(() => {
    if (!materialId) return;
    const at = seconds;
    setBookmarks((b) => [...b, { id: `bm-${b.length + 1}-${at}`, at, label: BOOKMARK_LABEL }]);
    void saveBookmark(materialId, at, BOOKMARK_LABEL).catch(() => setError('The bookmark could not be saved.'));
  }, [materialId, seconds]);

  const togglePause = useCallback(() => {
    if (phase === 'recording') {
      if (!SIMULATE_MEDIA) recorder.pause();
      setPhase('paused');
    } else if (phase === 'paused') {
      if (!SIMULATE_MEDIA) recorder.record();
      setPhase('recording');
    }
  }, [phase, recorder]);

  const stopAndSave = useCallback(async () => {
    if (!materialId) return;
    const wasPhase = phase;
    setPhase('saving');
    setError(null);
    try {
      let uri: string | null = null;
      if (!SIMULATE_MEDIA) {
        await recorder.stop();
        uri = recorder.uri;
      }
      await endRecording(materialId, uri, seconds);
      router.replace(`/lectures/${materialId}`);
    } catch (e) {
      setError(friendlyError(e));
      setPhase(wasPhase === 'paused' ? 'paused' : 'error');
    }
  }, [materialId, phase, recorder, seconds, router]);

  const minimise = useCallback(() => {
    if (phase === 'starting' || phase === 'denied' || phase === 'error') {
      router.back();
      return;
    }
    confirmAction('Leave the recording?', 'Stop and save it now, or keep recording.', 'Stop & save', () => void stopAndSave());
  }, [phase, router, stopAndSave]);

  const live = phase === 'recording';
  const lines = SIMULATE_MEDIA ? demoLiveTranscript.slice(0, Math.min(demoLiveTranscript.length, 1 + Math.floor(simSeconds / 6))) : [];

  if (choice.loading) return <Screen><LoadingState /></Screen>;
  if (choice.error || !course) {
    return (
      <Screen>
        {choice.error ? <ErrorState message={choice.error} onRetry={choice.reload} /> : <EmptyState title="Add a course first" message="Lectures are saved to a course." actionLabel="Create a course" onAction={() => router.push('/course/new')} />}
      </Screen>
    );
  }
  if (phase === 'denied') {
    return (
      <Screen>
        <EmptyState title="Microphone access is off" message="Allow the microphone for Stoodley in Settings to record lectures." actionLabel="Open settings" onAction={() => void Linking.openSettings()} />
        <Button label="Go back" variant="ghost" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen background="none" gap={14}>
      <StatusBar style="light" />
      <LinearGradient
        colors={[colors.outline, colors.inkViolet, colors.surfaceSoft, colors.surfaceSoft]}
        locations={[0, 0.46, 0.46, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Minimise" onPress={minimise} style={styles.ghost}>
          <Icon name="chevron-down" size={20} color={colors.white} />
        </Pressable>
        <View style={styles.recPill}>
          <View style={[styles.recDot, !live ? styles.recDotIdle : null]} />
          <Text variant="field" weight="800" color={colors.white} numberOfLines={1} style={styles.recText}>
            {`${phase === 'paused' ? 'PAUSED' : 'REC'} · ${course.name}`}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Recording settings" onPress={() => setNote('Recording in high quality (AAC) from your built-in microphone.')} style={styles.ghost}>
          <Icon name="sliders" size={20} color={colors.white} />
        </Pressable>
      </View>

      <View style={styles.titleBlock}>
        <Text variant="field" weight="700" color={colors.onDarkSoft} numberOfLines={1}>
          {title}
        </Text>
        <Text variant="h1" color={colors.white} style={styles.timer} accessibilityRole="timer">
          {clock(seconds)}
        </Text>
      </View>

      <Waveform live={live} />

      <Card padding={16} style={styles.card}>
        <View style={styles.cardHead}>
          <Text variant="title" color={colors.text}>
            Live transcript
          </Text>
          <View style={styles.status}>
            <View style={[styles.statusDot, !live ? styles.statusDotIdle : null]} />
            <Text variant="sm" weight="700" color={live ? colors.success : colors.muted}>
              {phase === 'saving' ? 'Saving' : phase === 'paused' ? 'Paused' : phase === 'starting' ? 'Starting' : 'Listening'}
            </Text>
          </View>
        </View>

        {lines.length === 0 ? (
          <Text variant="p" color={colors.muted}>
            Your full transcript and notes are created as soon as you stop and save.
          </Text>
        ) : (
          lines.map((l) => (
            <View key={l.at} style={styles.tline}>
              <Text variant="sm" weight="800" color={colors.muted} style={styles.stamp}>
                {stamp(l.at)}
              </Text>
              <Text variant="p" color={colors.textSoft} style={styles.ttext}>
                {l.text}
              </Text>
            </View>
          ))
        )}

        {bookmarks.map((b) => (
          <View key={b.id} style={styles.mark}>
            <Glyph name="bookmark" size={14} color={accents.amber.deep} />
            <Text variant="sm" weight="800" color={accents.amber.deep}>
              {`${stamp(b.at)} · "${b.label}"`}
            </Text>
          </View>
        ))}
        {note ? <InlineNote>{note}</InlineNote> : null}
        {error ? <InlineNote tone="error">{error}</InlineNote> : null}
      </Card>

      <View style={styles.controls}>
        <View style={styles.control}>
          <Pressable accessibilityRole="button" accessibilityLabel="Add bookmark" disabled={!materialId || phase === 'saving'} onPress={addMark} style={styles.bookmark}>
            <Glyph name="bookmark" size={22} color={accents.amber.deep} />
          </Pressable>
          <Text variant="sm" weight="700">{`Bookmark · ${bookmarks.length}`}</Text>
        </View>
        <View style={styles.control}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={phase === 'paused' ? 'Resume' : 'Pause'}
            disabled={phase !== 'recording' && phase !== 'paused'}
            onPress={togglePause}
            style={styles.pause}>
            <Glyph name={phase === 'paused' ? 'play' : 'pause'} size={26} color={colors.inkViolet} />
          </Pressable>
          <Text variant="sm" weight="700">
            {phase === 'paused' ? 'Resume' : 'Pause'}
          </Text>
        </View>
        <View style={styles.control}>
          <Pressable accessibilityRole="button" accessibilityLabel="Stop and save" disabled={!materialId || phase === 'saving'} onPress={() => void stopAndSave()} style={styles.stop}>
            <Glyph name="stop" size={12} />
          </Pressable>
          <Text variant="sm" weight="700">
            {phase === 'saving' ? 'Saving…' : 'Stop & save'}
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  ghost: { width: layout.iconButton, height: layout.iconButton, borderRadius: radius.pill, backgroundColor: withAlpha(colors.white, 0.14), alignItems: 'center', justifyContent: 'center' },
  recPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 1, gap: spacing.sm, backgroundColor: withAlpha(colors.white, 0.14), borderRadius: radius.pill, paddingVertical: spacing.sm, paddingHorizontal: spacing.s14 },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.pink },
  recDotIdle: { opacity: 0.4 },
  recText: { flexShrink: 1 },
  titleBlock: { alignItems: 'center', gap: spacing.xxs },
  timer: { fontSize: 48, lineHeight: 53, letterSpacing: 1 },
  wave: { height: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  bar: { width: 5, borderRadius: 5 },
  card: { flex: 1, marginTop: 18, gap: spacing.md, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  statusDotIdle: { backgroundColor: colors.muted },
  tline: { flexDirection: 'row', gap: spacing.s10 },
  stamp: { width: 40 },
  ttext: { flex: 1, color: colors.textSoft },
  mark: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6, alignSelf: 'flex-start', backgroundColor: accents.amber.bg, borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: spacing.s10 },
  controls: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingHorizontal: spacing.s6 },
  control: { alignItems: 'center', gap: spacing.s6, minWidth: 76 },
  bookmark: { width: 56, height: 56, borderRadius: 28, backgroundColor: accents.amber.bg, alignItems: 'center', justifyContent: 'center' },
  pause: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.white, borderWidth: 4, borderColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center' },
  stop: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
});
