import { getCourse, getPodcast, getStudySet, type PodcastScriptLine } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';

import { Card, ErrorState, Icon, IconButton, LoadingState, Mascot, Screen, ScreenHeader, Skeleton, Text } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { useQuery } from '@/hooks/use-query';
import { accents, colors, radius, shadow, withAlpha, spacing } from '@/theme';

import { savePosition, SIMULATE_MEDIA } from '../api';
import { DEMO_BIO_ID, demoCourseById, demoPodcast, demoPodcastSet } from '../demo';
import { clock } from '../format';
import { usePolling, useMediaPlayer } from '../hooks';
import { Glyph, InlineNote } from '../ui';

const STYLE_LABEL = { casual_chat: 'CASUAL CHAT', deep_dive: 'DEEP DIVE', exam_review: 'EXAM REVIEW' } as const;
const SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const;
const SLEEP_OPTIONS = [0, 5, 15, 30] as const;
const BAR_COUNT = 60;
/** Decorative bar heights (the design uses fixed values, not real audio levels). */
const BAR_HEIGHTS = Array.from({ length: BAR_COUNT }, (_, i) => 10 + Math.round(Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) * 26));

const Waveform = memo(function Waveform({ played, onSeek }: { played: number; onSeek: (fraction: number) => void }) {
  const width = useRef(1);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    width.current = Math.max(1, e.nativeEvent.layout.width);
  }, []);
  return (
    <Pressable
      accessibilityRole="adjustable"
      accessibilityLabel="Seek"
      onLayout={onLayout}
      onPress={(e) => onSeek(e.nativeEvent.locationX / width.current)}
      style={styles.wave}>
      {BAR_HEIGHTS.map((h, i) => (
        <View key={i} style={[styles.bar, { height: h, backgroundColor: i < played ? colors.inkViolet : colors.checkBorder }]} />
      ))}
    </Pressable>
  );
});

interface LineProps {
  line: PodcastScriptLine;
  index: number;
  active: boolean;
  onSeek: (seconds: number) => void;
}

const TranscriptLine = memo(function TranscriptLine({ line, index, active, onSeek }: LineProps) {
  const sam = line.speaker === 1;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Jump to ${clock(line.start_seconds)}`} onPress={() => onSeek(line.start_seconds)} style={[styles.line, active ? styles.lineActive : null]} testID={`line-${index}`}>
      <Text variant="p" weight="700" color={sam ? colors.inkViolet : accents.amber.fg} style={styles.speaker}>
        {sam ? 'Sam' : 'Jo'}
      </Text>
      <Text variant="p" weight={active ? '600' : undefined} color={active ? colors.text : colors.muted} style={styles.lineText}>
        {line.text}
      </Text>
    </Pressable>
  );
});

interface PlayerProps {
  setId: string;
  title: string;
  courseName: string;
  data: NonNullable<ReturnType<typeof usePodcastData>['data']>;
}

function usePodcastData(setId: string) {
  return useQuery(['podcast', setId], (c) => getPodcast(c, setId), { demo: demoPodcast, enabled: !!setId });
}

function Player({ setId, title, courseName, data }: PlayerProps) {
  const router = useRouter();
  const { profile } = useAuth();
  const [rate, setRate] = useState<number>(profile?.podcast_default_speed ?? 1);
  const [sleepIdx, setSleepIdx] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const listRef = useRef<FlatList<PodcastScriptLine>>(null);
  const script = data.script ?? [];
  const media = useMediaPlayer({
    url: data.audioUrl,
    duration: data.duration_seconds ?? 0,
    simulate: SIMULATE_MEDIA,
    rate,
    initial: data.playback_position_seconds,
  });
  const { current, duration, playing, pause, seek, toggle } = media;

  // active transcript line: the last one that has started
  let activeIndex = -1;
  for (let i = 0; i < script.length; i++) {
    if (script[i]!.start_seconds <= current) activeIndex = i;
    else break;
  }

  useEffect(() => {
    if (activeIndex >= 0) listRef.current?.scrollToIndex({ index: activeIndex, viewPosition: 0.3, animated: true });
  }, [activeIndex]);

  // save the position every ~10 s while playing, and when pausing or leaving
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  });
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => void savePosition(setId, currentRef.current).catch(() => undefined), 10000);
    return () => {
      clearInterval(t);
      void savePosition(setId, currentRef.current).catch(() => undefined);
    };
  }, [playing, setId]);

  // sleep timer
  const sleepMinutes = SLEEP_OPTIONS[sleepIdx]!;
  useEffect(() => {
    if (sleepMinutes === 0) return;
    const t = setTimeout(() => {
      pause();
      setSleepIdx(0);
    }, sleepMinutes * 60000);
    return () => clearTimeout(t);
  }, [sleepMinutes, pause]);

  const cycleRate = useCallback(() => setRate((r) => SPEEDS[(SPEEDS.indexOf(r as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!), []);
  const cycleSleep = useCallback(() => {
    setSleepIdx((i) => {
      const next = (i + 1) % SLEEP_OPTIONS.length;
      setNote(next === 0 ? 'Sleep timer off.' : `Pausing in ${SLEEP_OPTIONS[next]} minutes.`);
      return next;
    });
  }, []);

  const renderLine = useCallback(
    ({ item, index }: { item: PodcastScriptLine; index: number }) => <TranscriptLine line={item} index={index} active={index === activeIndex} onSeek={seek} />,
    [activeIndex, seek],
  );

  const fraction = duration > 0 ? current / duration : 0;
  const sub = [courseName, 'Sam & Jo', `${Math.max(1, Math.round((data.duration_seconds ?? data.length_minutes * 60) / 60))} min`].filter(Boolean).join(' · ');

  return (
    <Screen background="paywall" gap={14}>
      <View style={styles.header}>
        <IconButton icon="chevron-down" label="Minimise player" onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
        <Text variant="lbl" weight="800">
          Now playing
        </Text>
        <IconButton icon="download" label="Download for offline" onPress={() => setNote('Offline downloads are coming soon.')} />
      </View>

      <View style={styles.art}>
        <View style={[styles.ring, styles.ringOuter]} />
        <View style={[styles.ring, styles.ringInner]} />
        <View style={styles.disc}>
          <Mascot size={124} />
        </View>
        <View style={styles.tag}>
          <Text variant="sm" weight="800" color={colors.white} style={styles.tagText}>
            {STYLE_LABEL[data.style]}
          </Text>
        </View>
      </View>

      <View style={styles.titleBlock}>
        <Text variant="h1" style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text variant="sm" style={styles.sub}>
          {sub}
        </Text>
      </View>

      <Waveform played={Math.floor(fraction * BAR_COUNT)} onSeek={(f) => seek(f * duration)} />
      <View style={styles.times}>
        <Text variant="sm" weight="700">
          {clock(current)}
        </Text>
        <Text variant="sm" weight="700">
          {clock(duration)}
        </Text>
      </View>

      <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Playback speed ${rate}x`} onPress={cycleRate} style={styles.speed}>
          <Text variant="chip" weight="800">{`${rate}×`}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Back 15 seconds" onPress={() => seek(current - 15)} style={styles.skip}>
          <Icon name="rotate-ccw" size={22} color={colors.heading} />
          <Text variant="sm" weight="800" style={styles.skipNum}>
            15
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} onPress={toggle} style={styles.play}>
          <Glyph name={playing ? 'pause' : 'play'} size={28} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Forward 15 seconds" onPress={() => seek(current + 15)} style={styles.skip}>
          <Icon name="rotate-cw" size={22} color={colors.heading} />
          <Text variant="sm" weight="800" style={styles.skipNum}>
            15
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sleepMinutes ? `Sleep timer, ${sleepMinutes} minutes` : 'Sleep timer'}
          onPress={cycleSleep}
          style={[styles.sleep, sleepMinutes ? styles.sleepOn : null]}>
          <Icon name="moon" size={18} color={sleepMinutes ? colors.white : colors.heading} />
        </Pressable>
      </View>

      {note ? <InlineNote>{note}</InlineNote> : null}

      <Card padding={10} style={styles.transcript}>
        <View style={styles.transcriptHead}>
          <Text variant="p" weight="700" color={colors.text}>
            Transcript
          </Text>
          <Text variant="sm" weight="700">
            Auto-scroll on
          </Text>
        </View>
        {script.length === 0 ? (
          <Text variant="sm" style={styles.pad}>
            The transcript is not available for this episode.
          </Text>
        ) : (
          <FlatList
            ref={listRef}
            data={script}
            keyExtractor={(l) => `${l.start_seconds}-${l.speaker}`}
            renderItem={renderLine}
            extraData={activeIndex}
            showsVerticalScrollIndicator={false}
            onScrollToIndexFailed={(info) => {
              listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
              requestAnimationFrame(() => listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0.3, animated: false }));
            }}
          />
        )}
      </Card>
    </Screen>
  );
}

/** 34 · Now playing: play a generated two-host podcast with transcript, speed, skip and sleep timer. */
export function PodcastPlayerScreen() {
  const { podcastId } = useLocalSearchParams<{ podcastId: string }>();
  const podcast = usePodcastData(podcastId);
  const set = useQuery(['study-set', podcastId], (c) => getStudySet(c, podcastId), { demo: demoPodcastSet, enabled: !!podcastId });
  const course = useQuery(['course', set.data?.course_id], (c) => getCourse(c, set.data?.course_id ?? ''), { demo: () => demoCourseById(DEMO_BIO_ID), enabled: !!set.data });
  const data = podcast.data;
  const generating = !podcast.loading && (!!podcast.error || (!!data && !data.audioUrl && !SIMULATE_MEDIA));
  const setStatus = set.data?.status;
  const failed = setStatus === 'failed';
  usePolling(generating && !failed, podcast.refresh, 5000);

  if (podcast.loading) {
    return (
      <Screen background="paywall">
        <ScreenHeader back title="Now playing" />
        <LoadingState label="Loading your podcast" />
      </Screen>
    );
  }
  if (failed) {
    return (
      <Screen background="paywall">
        <ScreenHeader back title="Now playing" />
        <ErrorState message={set.data?.error ?? 'We could not generate this podcast. Try again from the create screen.'} />
      </Screen>
    );
  }
  if (!data || generating) {
    return (
      <Screen background="paywall">
        <ScreenHeader back title="Now playing" />
        <View style={styles.generating}>
          <Mascot size={120} />
          <Text variant="h2Heavy" align="center">
            Recording your podcast…
          </Text>
          <Text variant="p" align="center">
            Sam and Jo are getting ready. This takes a few minutes, and we will notify you when it is done.
          </Text>
          <Skeleton height={8} width="60%" radius={4} />
        </View>
      </Screen>
    );
  }
  return <Player setId={podcastId} title={set.data?.title ?? 'Your podcast'} courseName={course.data?.name ?? ''} data={data} />;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  art: { height: 230, borderRadius: radius.panel, backgroundColor: colors.inkViolet, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderRadius: radius.pill, borderWidth: 2 },
  ringOuter: { width: 300, height: 300, borderColor: withAlpha(colors.white, 0.12) },
  ringInner: { width: 220, height: 220, borderColor: withAlpha(colors.white, 0.18) },
  disc: { width: 150, height: 150, borderRadius: 75, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center' },
  tag: { position: 'absolute', left: 16, bottom: 14, backgroundColor: withAlpha(colors.white, 0.18), borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: spacing.s10 },
  tagText: { fontSize: 11, lineHeight: 14 },
  titleBlock: { gap: spacing.xs },
  title: { fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  sub: { fontSize: 13, lineHeight: 18 },
  wave: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { width: 4, borderRadius: 4 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -spacing.sm },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  speed: { height: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.chipBorder, alignItems: 'center', justifyContent: 'center' },
  skip: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, alignItems: 'center', justifyContent: 'center' },
  skipNum: { position: 'absolute', fontSize: 8, lineHeight: 10, color: colors.heading },
  play: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center', ...shadow.create },
  sleep: { width: 52, height: 40, borderRadius: radius.pill, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.chipBorder, alignItems: 'center', justifyContent: 'center' },
  sleepOn: { backgroundColor: colors.inkViolet, borderColor: colors.inkViolet },
  transcript: { flex: 1, gap: spacing.xxs, overflow: 'hidden' },
  transcriptHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: spacing.xs, paddingHorizontal: spacing.s6, paddingBottom: spacing.s6 },
  pad: { padding: spacing.sm },
  line: { flexDirection: 'row', gap: spacing.s10, paddingVertical: spacing.sm, paddingHorizontal: spacing.s10, borderRadius: 14 },
  lineActive: { backgroundColor: colors.tile },
  speaker: { fontSize: 13, lineHeight: 19 },
  lineText: { flex: 1, fontSize: 13, lineHeight: 19 },
  generating: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
});
