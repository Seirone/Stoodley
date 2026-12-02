import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, Icon, LoadingState, Screen, ScreenHeader, Text } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { friendlyError } from '@/lib/supabase';
import { accents, colors, courseColor, radius, withAlpha, spacing } from '@/theme';

import { importMaterials, pickFiles, type ImportOutput, type PickedFile } from '../api';
import { bytesLabel, stripExtension } from '../format';
import { useCourseChoice } from '../hooks';
import { Glyph, InlineNote } from '../ui';
import { LinkImport } from '../link/LinkImport';

type VideoOutput = 'timestamps' | 'takeaways' | 'flashcards';

const OUTPUT_CHIPS: { value: VideoOutput; label: string }[] = [
  { value: 'timestamps', label: 'Timestamped notes' },
  { value: 'takeaways', label: 'Key takeaways' },
  { value: 'flashcards', label: 'Flashcards' },
];

/** 38 · Summarize a video: upload a video or recorded lecture and choose what to make from it. */
export function VideoNewScreen() {
  const params = useLocalSearchParams<{ courseId?: string }>();
  const router = useRouter();
  const choice = useCourseChoice(params.courseId);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [outputs, setOutputs] = useState<VideoOutput[]>(['timestamps', 'takeaways']);
  const [pickError, setPickError] = useState<string | null>(null);
  const run = useMutation(importMaterials);

  const pick = useCallback(async () => {
    setPickError(null);
    try {
      const picked = await pickFiles('video');
      if (picked[0]) setFile(picked[0]);
    } catch (e) {
      setPickError(friendlyError(e));
    }
  }, []);

  const toggle = useCallback(
    (o: VideoOutput) => setOutputs((cur) => (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o])),
    [],
  );

  const course = choice.course;
  const canSubmit = !!file && !!course && outputs.length > 0;

  const submit = useCallback(async () => {
    if (!file || !course) return;
    // the notes set carries both the timestamped sections and the key takeaways
    const mapped: ImportOutput[] = [];
    if (outputs.includes('timestamps') || outputs.includes('takeaways')) mapped.push('notes');
    if (outputs.includes('flashcards')) mapped.push('flashcards');
    const res = await run.run({ courseId: course.id, title: stripExtension(file.name), files: [file], outputs: mapped });
    if (res.ok) router.replace(`/videos/${res.value.materialId}`);
  }, [file, course, outputs, run, router]);

  if (choice.loading) return <Screen><ScreenHeader back title="Summarize a video" /><LoadingState /></Screen>;
  if (choice.error) {
    return (
      <Screen>
        <ScreenHeader back title="Summarize a video" />
        <ErrorState message={choice.error} onRetry={choice.reload} />
      </Screen>
    );
  }
  if (!course) {
    return (
      <Screen>
        <ScreenHeader back title="Summarize a video" />
        <EmptyState title="Add a course first" message="Video summaries are saved to a course." actionLabel="Create a course" onAction={() => router.push('/course/new')} />
      </Screen>
    );
  }

  const dot = courseColor(course.color).fg;

  return (
    <Screen
      scroll
      keyboard
      gap={14}
      footer={<Button label="Summarize video" icon="sparkle" onPress={submit} loading={run.loading} disabled={!canSubmit} />}>
      <ScreenHeader back title="Summarize a video" />

      {file ? (
        <Card padding={0} style={styles.preview}>
          <View style={styles.thumb}>
            <Text variant="h1" color={colors.white} style={styles.thumbTitle} numberOfLines={3}>
              {stripExtension(file.name).toUpperCase()}
            </Text>
            <View style={styles.ring} />
            <View style={styles.playBadge}>
              <Glyph name="play" size={24} color={colors.playerBg} />
            </View>
          </View>
          <View style={styles.caption}>
            <Text variant="p" weight="700" color={colors.text} numberOfLines={2}>
              {stripExtension(file.name)}
            </Text>
            <Text variant="sm">{bytesLabel(file.size) || 'Video file'}</Text>
          </View>
        </Card>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="Choose a video" onPress={pick} style={styles.drop}>
          <View style={styles.dropIcon}>
            <Icon name="video" size={26} color={accents.blue.fg} />
          </View>
          <Text variant="h2Heavy" align="center">
            Choose a video
          </Text>
          <Text variant="p" align="center">
            Upload a video or recorded lecture (mp4 or mov, up to 500 MB), or paste a YouTube link below, and Stoodley will summarize it with timestamps.
          </Text>
        </Pressable>
      )}
      {pickError ? <InlineNote tone="error">{pickError}</InlineNote> : null}

      {file ? <Button label="Choose a different video" variant="secondary" icon="upload" onPress={pick} /> : <Button label="Upload video or recorded lecture" variant="secondary" icon="upload" onPress={pick} />}

      <View style={styles.saveRow}>
        <Text variant="p" weight="700" color={colors.text}>
          Save to
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Course ${course.name}. Tap to change`} onPress={choice.cycle} style={styles.courseChip}>
          <View style={[styles.courseDot, { backgroundColor: dot }]} />
          <Text variant="chip" numberOfLines={1}>
            {course.name}
          </Text>
        </Pressable>
      </View>

      <View style={styles.chips}>
        {OUTPUT_CHIPS.map((o) => (
          <Chip key={o.value} label={o.label} selected={outputs.includes(o.value)} onPress={() => toggle(o.value)} />
        ))}
      </View>

      {run.error ? <InlineNote tone="error">{run.error}</InlineNote> : null}

      <LinkImport courseId={course.id} courseName={course.name} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { overflow: 'hidden' },
  thumb: { height: 170, backgroundColor: colors.playerBg, alignItems: 'center', justifyContent: 'center' },
  thumbTitle: { position: 'absolute', top: 18, left: 18, right: 90, fontSize: 22, lineHeight: 26, letterSpacing: 0 },
  ring: { position: 'absolute', right: 18, bottom: 18, width: 70, height: 70, borderRadius: 35, borderWidth: 6, borderColor: colors.gold, borderRightColor: colors.purple, borderBottomColor: colors.success },
  playBadge: { width: 58, height: 58, borderRadius: 29, backgroundColor: withAlpha(colors.white, 0.92), alignItems: 'center', justifyContent: 'center' },
  caption: { paddingVertical: spacing.md, paddingHorizontal: spacing.s14, gap: spacing.xxs },
  drop: { alignItems: 'center', gap: spacing.s10, padding: spacing.xl, borderRadius: radius.card, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.checkBorder, backgroundColor: colors.white },
  dropIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: accents.blue.bg, alignItems: 'center', justifyContent: 'center' },
  saveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  courseChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 36, paddingHorizontal: spacing.s14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.white, maxWidth: '65%' },
  courseDot: { width: 10, height: 10, borderRadius: 5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
