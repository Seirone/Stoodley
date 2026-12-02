import { FlashList } from '@shopify/flash-list';
import { classifyLink } from '@stoodley/core';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Linking, type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';

import { Card, EmptyState, ErrorState, IconButton, LoadingState, Mascot, ProgressBar, Screen, ScreenHeader, Text } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { colors, radius, withAlpha, spacing } from '@/theme';

import { failedMaterialMessage, getMaterialBundle, SIMULATE_MEDIA } from '../api';
import { demoVideoBundle, type MaterialBundle } from '../demo';
import { clock, stripExtension } from '../format';
import { useMediaPlayer, usePolling } from '../hooks';
import { Glyph, InlineNote } from '../ui';

interface Chapter {
  start: number;
  title: string;
  body: string;
}

interface RowProps {
  chapter: Chapter;
  first: boolean;
  active: boolean;
  onSeek: (s: number) => void;
}

const ChapterRow = memo(function ChapterRow({ chapter, first, active, onSeek }: RowProps) {
  return (
    <View style={[styles.row, first ? null : styles.rowDivider]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Jump to ${clock(chapter.start)}`}
        accessibilityState={{ selected: active }}
        onPress={() => onSeek(chapter.start)}
        style={[styles.tbtn, active ? styles.tbtnActive : null]}>
        <Text variant="sm" weight="800" color={active ? colors.outline : colors.white}>
          {clock(chapter.start)}
        </Text>
      </Pressable>
      <View style={styles.rowText}>
        <Text variant="p" weight="700" color={colors.text}>
          {chapter.title}
        </Text>
        {chapter.body ? <Text variant="sm" style={styles.rowBody}>{chapter.body}</Text> : null}
      </View>
    </View>
  );
});

function SummaryBody({ bundle }: { bundle: MaterialBundle }) {
  const [note, setNote] = useState<string | null>(null);
  const { material, course, notes } = bundle;
  const duration = material.duration_seconds ?? 0;
  const media = useMediaPlayer({ url: bundle.audioUrl, duration, simulate: SIMULATE_MEDIA });
  const { current, seek, play, toggle, playing } = media;
  const trackWidth = useRef(1);
  // YouTube links cannot play inside the app: show the thumbnail and open the video in YouTube.
  const link = material.source_url ? classifyLink(material.source_url) : null;
  const youtube = link?.ok && link.type === 'youtube' ? link : null;
  const watchOnYoutube = useCallback(
    (at = 0) => {
      if (!youtube) return;
      void Linking.openURL(at > 0 ? `${youtube.url}&t=${Math.floor(at)}s` : youtube.url).catch(() => setNote('Could not open YouTube. Try again.'));
    },
    [youtube],
  );

  const chapters = useMemo<Chapter[]>(() => {
    if (!notes) return [];
    if (notes.sections.length > 0) {
      return notes.sections.map((s, i) => ({ start: s.start_seconds ?? i * 60, title: s.title, body: s.body.replace(/\*\*/g, '').replace(/^\s*[-•*]\s+/gm, '').trim() }));
    }
    return notes.key_points.map((p, i) => ({ start: 0, title: `Takeaway ${i + 1}`, body: p }));
  }, [notes]);

  let activeIndex = -1;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i]!.start <= current) activeIndex = i;
  }
  const hasTimes = (notes?.sections.length ?? 0) > 0;

  const jump = useCallback(
    (s: number) => {
      if (youtube) {
        watchOnYoutube(s);
        return;
      }
      seek(s);
      play();
    },
    [seek, play, youtube, watchOnYoutube],
  );
  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    trackWidth.current = Math.max(1, e.nativeEvent.layout.width);
  }, []);

  const renderItem = useCallback(
    ({ item, index }: { item: Chapter; index: number }) => <ChapterRow chapter={item} first={index === 0} active={hasTimes && index === activeIndex} onSeek={jump} />,
    [activeIndex, hasTimes, jump],
  );

  const title = material.title;
  const videoName = stripExtension(title);

  return (
    <Screen gap={12}>
      <ScreenHeader back title="Video summary" right={<IconButton icon="more-vertical" label="More options" onPress={() => setNote('More options are coming soon.')} />} />
      {note ? <InlineNote>{note}</InlineNote> : null}

      {youtube ? (
        <Pressable accessibilityRole="link" accessibilityLabel="Watch on YouTube" onPress={() => watchOnYoutube()} style={styles.player}>
          <Image source={{ uri: `https://i.ytimg.com/vi/${youtube.videoId}/hqdefault.jpg` }} style={styles.thumbImage} contentFit="cover" accessibilityIgnoresInvertColors />
          <View style={styles.thumbShade} />
          <View style={styles.thumbCenter}>
            <View style={styles.playBadge}>
              <Glyph name="play" size={24} color={colors.playerBg} />
            </View>
            <Text variant="sm" weight="800" color={colors.white}>
              Watch on YouTube
            </Text>
          </View>
        </Pressable>
      ) : (
      <View style={styles.player}>
        <Text variant="h2Heavy" color={colors.white} style={styles.playerTitle} numberOfLines={3}>
          {videoName.toUpperCase()}
        </Text>
        <View style={styles.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} onPress={toggle} hitSlop={8}>
            <Glyph name={playing ? 'pause' : 'play'} size={16} />
          </Pressable>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel="Seek"
            onLayout={onTrackLayout}
            onPress={(e) => seek((e.nativeEvent.locationX / trackWidth.current) * media.duration)}
            style={styles.trackHit}>
            <ProgressBar value={media.duration > 0 ? current / media.duration : 0} height={4} color={colors.gold} track={withAlpha(colors.white, 0.3)} />
          </Pressable>
          <Text variant="sm" weight="700" color={colors.white} style={styles.time}>
            {`${clock(current)} / ${clock(media.duration)}`}
          </Text>
        </View>
      </View>
      )}

      <View style={styles.titleBlock}>
        <Text variant="title" style={styles.vTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text variant="sm">{`Saved to ${course.name}${chapters.length > 0 ? ` · ${chapters.length} sections` : ''}`}</Text>
      </View>

      {notes?.summary ? (
        <View style={styles.tldr}>
          <View style={styles.tldrHead}>
            <Mascot size={26} />
            <Text variant="field" weight="700" color={colors.text}>
              TL;DR
            </Text>
          </View>
          <Text variant="p" color={colors.textSoft} style={styles.tldrText}>
            {notes.summary}
          </Text>
        </View>
      ) : null}

      <Card padding={0} style={styles.chapters}>
        {chapters.length === 0 ? (
          <EmptyState title="No sections yet" message="Sections appear when the summary is ready." mascotSize={64} />
        ) : (
          <FlashList data={chapters} extraData={activeIndex} keyExtractor={(c, i) => `${c.start}-${i}`} renderItem={renderItem} contentContainerStyle={styles.listPad} showsVerticalScrollIndicator={false} />
        )}
      </Card>
    </Screen>
  );
}

/** 39 · Video summary: a TL;DR and a tappable list of timestamped sections. */
export function VideoSummaryScreen() {
  const { materialId } = useLocalSearchParams<{ materialId: string }>();
  const bundle = useQuery(['material-bundle', materialId], (c) => getMaterialBundle(c, materialId), { demo: demoVideoBundle, enabled: !!materialId });
  const data = bundle.data;
  const pending = !!data && (data.material.status !== 'ready' || !data.notes);
  usePolling(pending && data?.material.status !== 'failed', bundle.refresh, 4000);

  if (bundle.loading) return <Screen><ScreenHeader back title="Video summary" /><LoadingState label="Opening your summary" /></Screen>;
  if (bundle.error || !data) {
    return (
      <Screen>
        <ScreenHeader back title="Video summary" />
        <ErrorState message={bundle.error} onRetry={bundle.reload} />
      </Screen>
    );
  }
  if (data.material.status === 'failed') {
    return (
      <Screen>
        <ScreenHeader back title="Video summary" />
        <ErrorState message={failedMaterialMessage(data.material.error, !!data.material.source_url) ?? data.material.error ?? 'We could not process this video. Try uploading it again.'} />
      </Screen>
    );
  }
  if (pending) {
    return (
      <Screen>
        <ScreenHeader back title="Video summary" />
        <View style={styles.pending}>
          <EmptyState title="Summarizing your video" message="This can take a few minutes for long videos. We will notify you when it is ready." />
          <ProgressBar value={data.material.progress} height={8} />
        </View>
      </Screen>
    );
  }
  return <SummaryBody bundle={data} />;
}

const styles = StyleSheet.create({
  player: { height: 150, borderRadius: 22, backgroundColor: colors.playerBg, overflow: 'hidden' },
  playerTitle: { position: 'absolute', top: 16, left: 16, right: 16, fontSize: 18, lineHeight: 22 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.s10, paddingVertical: spacing.s10, paddingHorizontal: spacing.s14, backgroundColor: withAlpha(colors.dark, 0.45) },
  thumbImage: { ...StyleSheet.absoluteFill },
  thumbShade: { ...StyleSheet.absoluteFill, backgroundColor: withAlpha(colors.dark, 0.35) },
  thumbCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  playBadge: { width: 58, height: 58, borderRadius: radius.pill, backgroundColor: withAlpha(colors.white, 0.92), alignItems: 'center', justifyContent: 'center' },
  trackHit: { flex: 1, height: 24, justifyContent: 'center' },
  time: { fontSize: 11, lineHeight: 14 },
  titleBlock: { gap: spacing.xxs },
  vTitle: { fontSize: 16, lineHeight: 21 },
  tldr: { backgroundColor: colors.surfaceSoft, borderWidth: 1, borderColor: colors.lavenderBorder, borderRadius: radius.card, paddingVertical: spacing.md, paddingHorizontal: spacing.s14, gap: spacing.s6 },
  tldrHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tldrText: { fontSize: 13, lineHeight: 19 },
  chapters: { flex: 1, overflow: 'hidden', paddingHorizontal: spacing.s14 },
  listPad: { paddingBottom: spacing.s6 },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md, alignItems: 'flex-start' },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.divider },
  tbtn: { minWidth: 44, alignItems: 'center', backgroundColor: colors.inkViolet, borderRadius: 10, paddingVertical: 5, paddingHorizontal: spacing.sm },
  tbtnActive: { backgroundColor: colors.gold },
  rowText: { flex: 1, gap: spacing.xxs },
  rowBody: { lineHeight: 18 },
  pending: { flex: 1, justifyContent: 'center', gap: spacing.lg },
});
