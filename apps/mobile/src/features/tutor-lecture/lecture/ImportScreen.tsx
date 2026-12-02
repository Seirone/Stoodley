import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, Icon, LoadingState, Screen, ScreenHeader, Text, TextField, type IconName } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { friendlyError } from '@/lib/supabase';
import { accents, colors, radius, spacing } from '@/theme';

import { importMaterials, pickFiles, type ImportOutput, type PickedFile, type PickerKind } from '../api';
import { bytesLabel, extensionOf, stripExtension } from '../format';
import { useCourseChoice } from '../hooks';
import { LinkImport } from '../link/LinkImport';
import { FileBadge, InlineNote, SectionLabel } from '../ui';

interface Tile {
  kind: PickerKind;
  icon: IconName;
  color: string;
  title: string;
  sub: string;
}

const TILES: Tile[] = [
  { kind: 'audio', icon: 'mic', color: colors.danger, title: 'Audio recording', sub: 'm4a, mp3, wav' },
  { kind: 'video', icon: 'video', color: accents.blue.fg, title: 'Video file', sub: 'mp4, mov' },
  { kind: 'slides', icon: 'monitor', color: accents.coral.fg, title: 'Lecture slides', sub: 'PDF, PPTX' },
  { kind: 'media', icon: 'link', color: colors.success, title: 'Meeting recording', sub: 'Audio or video file' },
];

const OUTPUTS: { value: ImportOutput; label: string }[] = [
  { value: 'notes', label: 'Notes' },
  { value: 'flashcards', label: 'Flashcards' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'podcast', label: 'Podcast' },
];

const SourceTile = memo(function SourceTile({ tile, onPress }: { tile: Tile; onPress: (kind: PickerKind) => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${tile.title}, ${tile.sub}`} onPress={() => onPress(tile.kind)} style={styles.tile}>
      <Icon name={tile.icon} size={22} color={tile.color} />
      <View>
        <Text variant="p" weight="700" color={colors.text}>
          {tile.title}
        </Text>
        <Text variant="sm">{tile.sub}</Text>
      </View>
    </Pressable>
  );
});

function badgeFor(f: PickedFile): { label: string; background: string; color: string } {
  const ext = extensionOf(f.name) || 'FILE';
  if (/^(M4A|MP3|WAV|AAC|MP4|MOV)$/.test(ext)) return { label: ext, background: colors.dangerSoft, color: colors.danger };
  return { label: ext.slice(0, 4), background: accents.coral.bg, color: accents.coral.fg };
}

const FileRow = memo(function FileRow({ file, first, onRemove }: { file: PickedFile; first: boolean; onRemove: (id: string) => void }) {
  const badge = badgeFor(file);
  return (
    <View style={[styles.fileRow, first ? null : styles.fileDivider]}>
      <FileBadge label={badge.label} background={badge.background} color={badge.color} />
      <View style={styles.fileText}>
        <Text variant="p" weight="700" color={colors.text} numberOfLines={1}>
          {file.name}
        </Text>
        <Text variant="sm">{bytesLabel(file.size) || 'Ready to upload'}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${file.name}`} onPress={() => onRemove(file.id)} style={styles.check}>
        <Icon name="check" size={14} color={colors.white} />
      </Pressable>
    </View>
  );
});

/** 36 · Add a lecture: import audio, video or slides after class, name it, and choose what to make. */
export function ImportScreen() {
  const params = useLocalSearchParams<{ courseId?: string }>();
  const router = useRouter();
  const choice = useCourseChoice(params.courseId);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [title, setTitle] = useState('');
  const [outputs, setOutputs] = useState<ImportOutput[]>(['notes', 'flashcards', 'quiz']);
  const [pickError, setPickError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useMutation(importMaterials);

  const pick = useCallback(async (kind: PickerKind) => {
    setPickError(null);
    try {
      const picked = await pickFiles(kind);
      if (picked.length === 0) return;
      setFiles((cur) => [...cur, ...picked]);
      setTitle((t) => t || stripExtension(picked[0]!.name));
    } catch (e) {
      setPickError(friendlyError(e));
    }
  }, []);
  const removeFile = useCallback((id: string) => setFiles((cur) => cur.filter((f) => f.id !== id)), []);
  const toggleOutput = useCallback(
    (o: ImportOutput) => setOutputs((cur) => (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o])),
    [],
  );

  const course = choice.course;
  const submit = useCallback(async () => {
    if (!course || files.length === 0) return;
    const res = await run.run({
      courseId: course.id,
      title: title.trim() || stripExtension(files[0]!.name),
      files,
      outputs,
      onProgress: (done, total) => setProgress({ done, total }),
    });
    if (res.ok) router.replace(`/lectures/${res.value.materialId}`);
    else setProgress(null);
  }, [course, files, title, outputs, run, router]);

  if (choice.loading) return <Screen><ScreenHeader back title="Add a lecture" /><LoadingState /></Screen>;
  if (choice.error) {
    return (
      <Screen>
        <ScreenHeader back title="Add a lecture" />
        <ErrorState message={choice.error} onRetry={choice.reload} />
      </Screen>
    );
  }
  if (!course) {
    return (
      <Screen>
        <ScreenHeader back title="Add a lecture" />
        <EmptyState title="Add a course first" message="Lectures are saved to a course." actionLabel="Create a course" onAction={() => router.push('/course/new')} />
      </Screen>
    );
  }

  const label = run.loading && progress ? `Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : `Process lecture · ${course.name}`;

  return (
    <Screen scroll keyboard gap={14} footer={<Button label={label} onPress={submit} loading={run.loading} disabled={files.length === 0} />}>
      <ScreenHeader back title="Add a lecture" />
      <Text variant="p">Missed recording live? Add the audio, video or slides afterwards.</Text>

      <View style={styles.grid}>
        {TILES.map((t) => (
          <SourceTile key={t.kind} tile={t} onPress={pick} />
        ))}
      </View>
      {pickError ? <InlineNote tone="error">{pickError}</InlineNote> : null}

      {files.length > 0 ? (
        <Card padding={0} style={styles.files}>
          {files.map((f, i) => (
            <FileRow key={f.id} file={f} first={i === 0} onRemove={removeFile} />
          ))}
        </Card>
      ) : null}

      <TextField label="Lecture title" value={title} onChangeText={setTitle} placeholder="Lecture 14 – Related Rates" maxLength={200} />

      <SectionLabel>Turn it into</SectionLabel>
      <View style={styles.chips}>
        {OUTPUTS.map((o) => (
          <Chip key={o.value} label={o.label} selected={outputs.includes(o.value)} onPress={() => toggleOutput(o.value)} />
        ))}
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel="Change course" onPress={choice.cycle} style={styles.course}>
        <Text variant="sm">Saving to</Text>
        <Text variant="sm" weight="700" color={colors.heading}>
          {course.name}
        </Text>
        {choice.courses.length > 1 ? <Icon name="repeat" size={14} color={colors.muted} /> : null}
      </Pressable>

      {run.error ? <InlineNote tone="error">{run.error}</InlineNote> : null}

      <LinkImport courseId={course.id} courseName={course.name} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s10 },
  tile: { flexBasis: '47%', flexGrow: 1, gap: spacing.sm, padding: spacing.s14, borderRadius: 20, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.cardBorder },
  files: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  fileDivider: { borderTopWidth: 1, borderTopColor: colors.divider },
  fileText: { flex: 1 },
  check: { width: 24, height: 24, borderRadius: 8, backgroundColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  course: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6, alignSelf: 'flex-start', paddingVertical: spacing.xs, borderRadius: radius.sm },
});
