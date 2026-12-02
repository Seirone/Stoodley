import { listMaterials, listTopics, type Material, type PodcastStyle } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, Icon, LoadingState, Screen, ScreenHeader, SegmentedControl, Text } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { useMutation } from '@/hooks/use-mutation';
import { useQuery } from '@/hooks/use-query';
import { accents, colors, radius, type AccentName, spacing } from '@/theme';

import { requestPodcast } from '../api';
import { demoMaterials, demoTopics } from '../demo';
import { useCourseChoice } from '../hooks';
import { InlineNote, SectionLabel } from '../ui';

const LENGTHS = [
  { value: 5, label: '5 min' },
  { value: 10, label: '10 min' },
  { value: 20, label: '20 min' },
] as const;
const STYLES = [
  { value: 'casual_chat', label: 'Casual chat' },
  { value: 'deep_dive', label: 'Deep dive' },
  { value: 'exam_review', label: 'Exam review' },
] as const satisfies readonly { value: PodcastStyle; label: string }[];

const SOURCE_ACCENTS: AccentName[] = ['pink', 'coral', 'blue', 'green', 'teal', 'amber'];

interface SourceChipProps {
  material: Material;
  accent: AccentName | null;
  onPress: (id: string) => void;
}

/** Coloured source chip (height 32). Selected sources use their accent colour, others the default chip look. */
const SourceChip = memo(function SourceChip({ material, accent, onPress }: SourceChipProps) {
  const a = accent ? accents[accent] : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!a }}
      accessibilityLabel={`${material.title}${a ? ', included' : ', not included'}`}
      onPress={() => onPress(material.id)}
      style={[styles.sourceChip, a ? { backgroundColor: a.bg, borderColor: a.bg } : null]}>
      <Text variant="chip" color={a ? a.deep : colors.heading} numberOfLines={1}>
        {material.title}
      </Text>
    </Pressable>
  );
});

const HOSTS = [
  { key: 'host1', name: 'Sam', trait: 'Warm · explains', initial: 'S', bg: accents.violet.bg, fg: colors.inkViolet },
  { key: 'host2', name: 'Jo', trait: 'Bright · asks', initial: 'J', bg: accents.amber.bg, fg: accents.amber.deep },
] as const;

/** 33 · Create a podcast: pick sources, length, style and focus topics, then generate a two-host review. */
export function PodcastNewScreen() {
  const params = useLocalSearchParams<{ courseId?: string; materialId?: string }>();
  const router = useRouter();
  const { profile } = useAuth();
  const choice = useCourseChoice(params.courseId);
  const courseId = choice.course?.id;

  const materials = useQuery(['materials', courseId, 'ready'], (c) => listMaterials(c, courseId!), { demo: demoMaterials, enabled: !!courseId });
  const topics = useQuery(['topics', courseId], (c) => listTopics(c, courseId!), { demo: demoTopics, enabled: !!courseId });

  const [picked, setPicked] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [length, setLength] = useState<5 | 10 | 20>(10);
  const [style, setStyle] = useState<PodcastStyle>('exam_review');
  const [chosenTopics, setChosenTopics] = useState<string[] | null>(null);

  const ready = useMemo(() => (materials.data ?? []).filter((m) => m.status === 'ready'), [materials.data]);
  // default: the requested material, else the two most recent sources
  const selectedIds = useMemo(
    () => picked ?? (params.materialId ? [params.materialId] : ready.slice(0, 2).map((m) => m.id)),
    [picked, params.materialId, ready],
  );
  // default focus topics: the weakest three
  const selectedTopics = useMemo(
    () => chosenTopics ?? [...(topics.data ?? [])].sort((a, b) => a.mastery - b.mastery).slice(0, 3).map((t) => t.name),
    [chosenTopics, topics.data],
  );

  const toggleSource = useCallback(
    (id: string) => setPicked((cur) => {
      const base = cur ?? selectedIds;
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    }),
    [selectedIds],
  );
  const toggleTopic = useCallback(
    (name: string) => setChosenTopics((cur) => {
      const base = cur ?? selectedTopics;
      return base.includes(name) ? base.filter((x) => x !== name) : [...base, name];
    }),
    [selectedTopics],
  );

  const generate = useMutation(requestPodcast);
  const onGenerate = useCallback(async () => {
    if (!courseId || selectedIds.length === 0) return;
    const res = await generate.run({
      courseId,
      materialIds: selectedIds,
      lengthMinutes: length,
      style,
      focusTopics: selectedTopics,
      host1Voice: profile?.podcast_host1_voice,
      host2Voice: profile?.podcast_host2_voice,
    });
    if (res.ok) router.replace(`/podcasts/${res.value}`);
  }, [courseId, selectedIds, generate, length, style, selectedTopics, profile, router]);

  const needsPro = generate.error !== null && /quota|podcast|plan/i.test(generate.error);

  if (choice.loading) return <Screen><ScreenHeader back title="Create a podcast" /><LoadingState /></Screen>;
  if (choice.error) {
    return (
      <Screen>
        <ScreenHeader back title="Create a podcast" />
        <ErrorState message={choice.error} onRetry={choice.reload} />
      </Screen>
    );
  }
  if (!choice.course) {
    return (
      <Screen>
        <ScreenHeader back title="Create a podcast" />
        <EmptyState title="Add a course first" message="Podcasts are built from your course materials." actionLabel="Create a course" onAction={() => router.push('/course/new')} />
      </Screen>
    );
  }

  const unselected = ready.filter((m) => !selectedIds.includes(m.id));
  const canGenerate = selectedIds.length > 0 && !generate.loading;

  return (
    <Screen
      scroll
      gap={14}
      footer={<Button label="Generate podcast" icon="headphones" onPress={onGenerate} loading={generate.loading} disabled={!canGenerate} />}>
      <ScreenHeader back title="Create a podcast" />

      <Card padding={14} style={styles.sources}>
        <Pressable accessibilityRole="button" accessibilityLabel="Change course" onPress={choice.cycle}>
          <Text variant="sm" weight="700" color={colors.text}>
            {`${choice.course.name} · ${selectedIds.length} ${selectedIds.length === 1 ? 'source' : 'sources'}`}
          </Text>
        </Pressable>
        {materials.loading ? (
          <Text variant="sm">Loading sources…</Text>
        ) : ready.length === 0 ? (
          <Text variant="sm">No processed materials in this course yet. Upload one first.</Text>
        ) : (
          <View style={styles.chipWrap}>
            {ready.filter((m) => selectedIds.includes(m.id)).map((m, i) => (
              <SourceChip key={m.id} material={m} accent={SOURCE_ACCENTS[i % SOURCE_ACCENTS.length]!} onPress={toggleSource} />
            ))}
            {unselected.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Add more sources" onPress={() => setAdding((v) => !v)} style={styles.sourceChip}>
                <Icon name={adding ? 'minus' : 'plus'} size={16} color={colors.heading} />
              </Pressable>
            ) : null}
            {adding ? unselected.map((m) => <SourceChip key={m.id} material={m} accent={null} onPress={toggleSource} />) : null}
          </View>
        )}
      </Card>

      <SectionLabel>Hosts</SectionLabel>
      <View style={styles.hosts}>
        {HOSTS.map((h) => (
          <View key={h.key} style={styles.host}>
            <View style={[styles.avatar, { backgroundColor: h.bg }]}>
              <Text variant="p" weight="800" color={h.fg}>
                {h.initial}
              </Text>
            </View>
            <View style={styles.hostText}>
              <Text variant="p" weight="700" color={colors.text}>
                {h.name}
              </Text>
              <Text variant="sm" numberOfLines={1}>
                {h.trait}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <SectionLabel>Length</SectionLabel>
      <SegmentedControl options={LENGTHS} value={length} onChange={setLength} />

      <SectionLabel>Style</SectionLabel>
      <SegmentedControl options={STYLES} value={style} onChange={setStyle} />

      {(topics.data ?? []).length > 0 ? (
        <>
          <SectionLabel>Focus topics</SectionLabel>
          <View style={styles.chipWrap}>
            {(topics.data ?? []).map((t) => (
              <Chip key={t.id} label={t.name} selected={selectedTopics.includes(t.name)} onPress={() => toggleTopic(t.name)} />
            ))}
          </View>
        </>
      ) : null}

      {generate.error ? (
        <View style={styles.error}>
          <InlineNote tone="error">{generate.error}</InlineNote>
          {needsPro ? <Button label="See Stoodley Pro" variant="gold" size="sm" onPress={() => router.push('/paywall?reason=podcasts')} /> : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sources: { gap: spacing.s10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sourceChip: { height: 32, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  hosts: { flexDirection: 'row', gap: spacing.s10 },
  host: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.s10, padding: spacing.md, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 20 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  hostText: { flex: 1 },
  error: { gap: spacing.sm },
});
