import type { MaterialBookmark } from '@stoodley/core';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, ErrorState, LoadingState, ProgressBar, Screen, ScreenHeader, SegmentedControl, Text } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { accents, colors, radius, spacing } from '@/theme';

import { failedMaterialMessage, getMaterialBundle, SIMULATE_MEDIA } from '../api';
import { demoLectureBundle, type MaterialBundle } from '../demo';
import { clock, shortDate, stamp } from '../format';
import { useMediaPlayer, usePolling } from '../hooks';
import { RichLine } from '../rich';
import { Glyph } from '../ui';

type TabKey = 'transcript' | 'notes' | 'cards' | 'quiz';
type Section = NonNullable<MaterialBundle['notes']>['sections'][number];

const FORMULA = /^[^.!?]{2,48}=.*$/;
const isBullet = (l: string) => /^\s*([-•*]|\d+[.)])\s+/.test(l);
const stripBullet = (l: string) => l.replace(/^\s*([-•*]|\d+[.)])\s+/, '');

const TimeChip = memo(function TimeChip({ seconds, onSeek }: { seconds: number; onSeek: (s: number) => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Jump to ${clock(seconds)}`} onPress={() => onSeek(seconds)} style={styles.timeChip}>
      <Text variant="sm" weight="800" color={colors.inkViolet} style={styles.timeChipText}>
        {stamp(seconds)}
      </Text>
    </Pressable>
  );
});

interface NoteCardProps {
  index: number;
  section: Section;
  bookmarks: MaterialBookmark[];
  onSeek: (s: number) => void;
}

const NoteCard = memo(function NoteCard({ index, section, bookmarks, onSeek }: NoteCardProps) {
  const lines = section.body.split('\n').map((l) => l.trim()).filter(Boolean);
  const formula = lines.filter((l) => !isBullet(l) && FORMULA.test(l));
  const rest = lines.filter((l) => !formula.includes(l));
  return (
    <Card padding={16} style={styles.noteCard}>
      <View style={styles.noteHead}>
        <Text variant="title" style={styles.noteTitle} numberOfLines={2}>
          {`${index + 1}. ${section.title}`}
        </Text>
        {section.start_seconds !== undefined ? <TimeChip seconds={section.start_seconds} onSeek={onSeek} /> : null}
      </View>
      {rest.map((l) => (
        <View key={l} style={styles.bullet}>
          <View style={styles.dot} />
          <RichLine text={isBullet(l) ? stripBullet(l) : l} color={colors.textSoft} style={styles.bulletText} />
        </View>
      ))}
      {formula.length > 0 ? (
        <View style={styles.formula}>
          {formula.map((l) => (
            <Text key={l} variant="p" weight="700" color={colors.heading} style={styles.formulaText}>
              {l}
            </Text>
          ))}
        </View>
      ) : null}
      {section.exam_hint ? (
        <View style={styles.mark}>
          <Glyph name="bookmark" size={14} color={accents.amber.deep} />
          <Text variant="sm" weight="800" color={accents.amber.deep}>
            {`${stamp(section.start_seconds ?? 0)} · ${section.exam_hint}`}
          </Text>
        </View>
      ) : null}
      {bookmarks.map((b) => (
        <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={`Jump to bookmark at ${clock(b.at_seconds)}`} onPress={() => onSeek(b.at_seconds)} style={styles.mark}>
          <Glyph name="bookmark" size={14} color={accents.amber.deep} />
          <Text variant="sm" weight="800" color={accents.amber.deep}>
            {`${stamp(b.at_seconds)} · ${b.label}`}
          </Text>
        </Pressable>
      ))}
    </Card>
  );
});

/** Which section a bookmark belongs to: the last one that started before it. */
function sectionIndexFor(sections: Section[], at: number): number {
  let idx = 0;
  sections.forEach((s, i) => {
    if ((s.start_seconds ?? 0) <= at) idx = i;
  });
  return idx;
}

interface BodyProps {
  bundle: MaterialBundle;
}

function LectureBody({ bundle }: BodyProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>('notes');
  const { material, course, notes, cards, sets, bookmarks } = bundle;
  const duration = material.duration_seconds ?? 0;
  const media = useMediaPlayer({ url: bundle.audioUrl, duration, simulate: SIMULATE_MEDIA });
  const { seek, play, toggle, playing } = media;

  const cardsSet = sets.find((s) => s.kind === 'flashcards');
  const quizSet = sets.find((s) => s.kind === 'quiz');
  const cardCount = cardsSet?.item_count ?? cards.length;

  const jump = useCallback(
    (s: number) => {
      seek(s);
      play();
    },
    [seek, play],
  );

  const bySection = useMemo(() => {
    const sections = notes?.sections ?? [];
    const map = new Map<number, MaterialBookmark[]>();
    for (const b of bookmarks) {
      // a bookmark that duplicates a section's own hint stays with that section
      const i = sectionIndexFor(sections, b.at_seconds);
      map.set(i, [...(map.get(i) ?? []), b]);
    }
    return map;
  }, [notes, bookmarks]);

  const tabs = useMemo(
    () => [
      { value: 'transcript' as const, label: 'Transcript' },
      { value: 'notes' as const, label: 'Notes' },
      { value: 'cards' as const, label: `Cards · ${cardCount}` },
      { value: 'quiz' as const, label: 'Quiz' },
    ],
    [cardCount],
  );

  const segments = material.transcript ?? [];
  const meta = [course.name, shortDate(material.created_at), duration > 0 ? `${Math.max(1, Math.round(duration / 60))} min` : null].filter(Boolean).join(' · ');

  return (
    <Screen gap={14}>
      <ScreenHeader
        back
        center={<View />}
        right={
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause recording' : 'Play recording'} onPress={toggle} style={styles.play}>
            <Glyph name={playing ? 'pause' : 'play'} size={18} />
          </Pressable>
        }
      />
      <View style={styles.titleBlock}>
        <Text variant="sm" weight="700">
          {meta}
        </Text>
        <Text variant="h1" style={styles.title}>
          {material.title}
        </Text>
        {duration > 0 ? <ProgressBar value={media.duration > 0 ? media.current / media.duration : 0} height={4} /> : null}
      </View>
      <SegmentedControl variant="tabs" options={tabs} value={tab} onChange={setTab} />

      <View style={styles.content}>
        {tab === 'notes' ? (
          notes && notes.sections.length > 0 ? (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
              {notes.sections.map((s, i) => (
                <NoteCard key={`${s.title}-${i}`} index={i} section={s} bookmarks={bySection.get(i) ?? []} onSeek={jump} />
              ))}
            </ScrollView>
          ) : (
            <EmptyState title="Notes are on the way" message="Stoodley is still writing your notes. They will appear here." mascotSize={72} />
          )
        ) : null}

        {tab === 'transcript' ? (
          segments.length > 0 ? (
            <FlashList
              data={segments}
              keyExtractor={(s) => String(s.start)}
              contentContainerStyle={styles.scroll}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => (
                <Pressable accessibilityRole="button" onPress={() => jump(item.start)} style={styles.segment}>
                  <Text variant="sm" weight="800" color={colors.muted} style={styles.stamp}>
                    {stamp(item.start)}
                  </Text>
                  <Text variant="p" color={colors.textSoft} style={styles.segmentText}>
                    {item.text}
                  </Text>
                </Pressable>
              )}
            />
          ) : (
            <EmptyState title="No transcript yet" message="The transcript appears once processing finishes." mascotSize={72} />
          )
        ) : null}

        {tab === 'cards' ? (
          cards.length > 0 ? (
            <View style={styles.fill}>
              <FlashList
                data={cards}
                keyExtractor={(c) => c.id}
                contentContainerStyle={styles.scroll}
                showsVerticalScrollIndicator={false}
                renderItem={({ item }) => (
                  <Card padding={14} flat style={styles.cardItem}>
                    <Text variant="p" weight="700" color={colors.text}>
                      {item.front}
                    </Text>
                    <Text variant="p">{item.back}</Text>
                  </Card>
                )}
              />
              {cardsSet ? <Button label={`Study ${cardCount} cards`} icon="layers" onPress={() => router.push(`/deck/${cardsSet.id}`)} /> : null}
            </View>
          ) : (
            <EmptyState title="No flashcards yet" message="Choose Flashcards when you add a lecture to make a deck from it." mascotSize={72} />
          )
        ) : null}

        {tab === 'quiz' ? (
          quizSet ? (
            <Card padding={16} style={styles.quizCard}>
              <Text variant="h2Heavy">{quizSet.title}</Text>
              <Text variant="p">{`${quizSet.item_count} questions from this lecture`}</Text>
              <Button label="Start quiz" icon="play" onPress={() => router.push(`/quiz/${quizSet.id}`)} disabled={quizSet.status !== 'ready'} />
            </Card>
          ) : (
            <EmptyState title="No quiz yet" message="Choose Quiz when you add a lecture to practise it." mascotSize={72} />
          )
        ) : null}
      </View>
    </Screen>
  );
}

/** 37 · Lecture notes: review a processed lecture as numbered notes, with transcript, cards and quiz tabs. */
export function LectureNotesScreen() {
  const { materialId } = useLocalSearchParams<{ materialId: string }>();
  const bundle = useQuery(['material-bundle', materialId], (c) => getMaterialBundle(c, materialId), { demo: demoLectureBundle, enabled: !!materialId });
  const data = bundle.data;
  const processing = !!data && (data.material.status !== 'ready' || data.sets.some((s) => s.status === 'queued' || s.status === 'generating') || (data.sets.length === 0 && !data.notes));
  usePolling(processing && data?.material.status !== 'failed', bundle.refresh, 4000);

  if (bundle.loading) return <Screen><ScreenHeader back title="Lecture notes" /><LoadingState label="Opening your lecture" /></Screen>;
  if (bundle.error || !data) {
    return (
      <Screen>
        <ScreenHeader back title="Lecture notes" />
        <ErrorState message={bundle.error} onRetry={bundle.reload} />
      </Screen>
    );
  }
  if (data.material.status === 'failed') {
    return (
      <Screen>
        <ScreenHeader back title="Lecture notes" />
        <ErrorState message={failedMaterialMessage(data.material.error, !!data.material.source_url) ?? data.material.error ?? 'We could not process this lecture. Try adding it again.'} />
      </Screen>
    );
  }
  if (data.material.status !== 'ready') {
    return (
      <Screen>
        <ScreenHeader back title="Lecture notes" />
        <View style={styles.processing}>
          <EmptyState title="Turning your lecture into notes" message="This usually takes a few minutes. You can leave this screen, we will notify you when it is ready." />
          <ProgressBar value={data.material.progress} height={8} />
        </View>
      </Screen>
    );
  }
  return <LectureBody bundle={data} />;
}

const styles = StyleSheet.create({
  play: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { gap: spacing.xs },
  title: { fontSize: 24, lineHeight: 28, letterSpacing: -0.5 },
  content: { flex: 1 },
  fill: { flex: 1, gap: spacing.md },
  scroll: { gap: spacing.s14, paddingBottom: spacing.md },
  noteCard: { gap: spacing.s10 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  noteTitle: { flexShrink: 1, color: colors.heading },
  timeChip: { backgroundColor: colors.tile, borderRadius: radius.pill, paddingVertical: 3, paddingHorizontal: spacing.sm },
  timeChipText: { fontSize: 11, lineHeight: 14 },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.purple, marginTop: 7 },
  bulletText: { flex: 1, fontSize: 13, lineHeight: 20, color: colors.textSoft },
  formula: { backgroundColor: colors.surfaceSoft, borderRadius: 14, paddingVertical: spacing.s10, paddingHorizontal: spacing.md },
  formulaText: { fontSize: 14, lineHeight: 22 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6, alignSelf: 'flex-start', backgroundColor: accents.amber.bg, borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: spacing.s10 },
  segment: { flexDirection: 'row', gap: spacing.s10, paddingVertical: spacing.sm },
  stamp: { width: 44 },
  segmentText: { flex: 1 },
  cardItem: { gap: spacing.s6, marginBottom: spacing.s10 },
  quizCard: { gap: spacing.md },
  processing: { flex: 1, justifyContent: 'center', gap: spacing.lg },
});
