import { listCourses, listMaterials, MAX_UPLOAD_BYTES, quotaFromError, type CourseOverview } from '@stoodley/core';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, Icon, LoadingState, Screen, ScreenHeader, Text, TextField } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/supabase';
import { accents, colors, courseColor, radius, type, spacing } from '@/theme';

import { createTextNote, uploadPickedFiles } from './actions';
import { demoCourses, demoRecentFiles } from './demo';
import { setFlow } from './flow';
import { formatBytes, materialKindFor, materialToRow, plural, tileFor } from './helpers';
import { CheckMark, ExtTile } from './parts';
import type { PickedFile, RecentFile } from './types';

type Source = 'files' | 'scan' | 'youtube' | 'notes';

const SOURCE_COPY: Record<Source, { title: string; sub: string; chips: string[] }> = {
  files: { title: 'Choose files to upload', sub: 'PDF, slides, docs, audio or video · max 500 MB', chips: ['Files', 'Google Drive', 'iCloud'] },
  scan: { title: 'Scan or choose photos', sub: 'Whiteboards, handouts, textbook pages', chips: ['Camera', 'Photos'] },
  youtube: { title: 'Paste YouTube link', sub: '', chips: [] },
  notes: { title: 'Add notes', sub: '', chips: [] },
};

function asSource(v: string | undefined): Source {
  return v === 'scan' || v === 'youtube' || v === 'notes' ? v : 'files';
}

const FileRow = memo(function FileRow({ file, selected, last, onToggle }: { file: RecentFile; selected: boolean; last: boolean; onToggle: (id: string) => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={file.name}
      onPress={() => onToggle(file.id)}
      style={[styles.fileRow, last ? null : styles.fileRowDivider]}>
      <ExtTile label={file.ext} accent={file.accent} />
      <View style={styles.fileText}>
        <Text variant="p" weight="700" color={colors.text} numberOfLines={1}>
          {file.name}
        </Text>
        <Text variant="sm">{file.meta}</Text>
      </View>
      <CheckMark checked={selected} />
    </Pressable>
  );
});

function pickedToRow(f: PickedFile): RecentFile {
  const tile = tileFor(materialKindFor(f.name, f.mimeType), f.name);
  return { id: `device:${f.uri}`, name: f.name, ext: tile.ext, accent: tile.accent, meta: formatBytes(f.size) || 'Ready to upload', source: 'device' };
}

export function UploadScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ source?: string; courseId?: string }>();
  const [source, setSource] = useState<Source>(asSource(params.source));
  const [chosenCourse, setChosenCourse] = useState<string | null>(params.courseId ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const courses = useQuery(['courses', 'picker'], (c) => listCourses(c), { demo: demoCourses });
  const course: CourseOverview | undefined = courses.data?.find((c) => c.id === chosenCourse) ?? courses.data?.[0];
  const courseId = course?.id;

  const library = useQuery(
    ['materials', courseId ?? 'none', 'picker'],
    async (c) => (await listMaterials(c, courseId as string)).filter((m) => m.status === 'ready' && m.kind !== 'recording').slice(0, 20).map(materialToRow),
    { demo: demoRecentFiles, enabled: Boolean(courseId) },
  );

  const rows = useMemo(() => [...picked.map(pickedToRow), ...(library.data ?? [])], [picked, library.data]);
  const selected = useMemo<ReadonlySet<string>>(() => selection ?? new Set(rows.filter((r) => r.preselected).map((r) => r.id)), [selection, rows]);
  const selectedCount = rows.filter((r) => selected.has(r.id)).length;

  const toggle = useCallback(
    (id: string) => {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setSelection(next);
    },
    [selected],
  );

  const addPicked = useCallback(
    (files: PickedFile[]) => {
      const tooBig = files.find((f) => f.size != null && f.size > MAX_UPLOAD_BYTES);
      if (tooBig) {
        setMessage(`"${tooBig.name}" is over 500 MB. Pick a smaller file.`);
        return;
      }
      setMessage(null);
      setPicked((prev) => [...files.filter((f) => !prev.some((p) => p.uri === f.uri)), ...prev]);
      const next = new Set(selected);
      files.forEach((f) => next.add(`device:${f.uri}`));
      setSelection(next);
    },
    [selected],
  );

  const pickFiles = useCallback(async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: '*/*' });
      if (res.canceled) return;
      addPicked(res.assets.map((a) => ({ uri: a.uri, name: a.name, size: a.size ?? null, mimeType: a.mimeType ?? null, file: a.file })));
    } catch (e) {
      setMessage(friendlyError(e));
    }
  }, [addPicked]);

  const pickPhotos = useCallback(
    async (camera: boolean) => {
      try {
        if (camera) {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            setMessage('Allow camera access in Settings to scan photos.');
            return;
          }
        }
        const res = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true });
        if (res.canceled) return;
        addPicked(res.assets.map((a, i) => ({ uri: a.uri, name: a.fileName ?? `Scan ${i + 1}.jpg`, size: a.fileSize ?? null, mimeType: a.mimeType ?? 'image/jpeg', file: a.file })));
      } catch (e) {
        setMessage(friendlyError(e));
      }
    },
    [addPicked],
  );

  const onChip = useCallback(
    (label: string) => {
      if (source === 'scan') void pickPhotos(label === 'Camera');
      else void pickFiles();
    },
    [source, pickFiles, pickPhotos],
  );

  const goNext = useCallback(
    async (materialIds: string[], fileNames: string[]) => {
      setFlow({ courseId: courseId ?? null, courseName: course?.name ?? '', materialIds, fileNames, batchId: null, jobs: [] });
      router.push('/generate');
    },
    [courseId, course?.name, router],
  );

  const onContinue = useCallback(async () => {
    if (!courseId || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      if (source === 'notes') {
        const id = await createTextNote(courseId, noteTitle.trim() || 'My notes', noteText.trim());
        await goNext([id], [noteTitle.trim() || 'My notes']);
        return;
      }
      const chosen = rows.filter((r) => selected.has(r.id));
      const device = picked.filter((f) => selected.has(`device:${f.uri}`));
      const uploaded = device.length > 0 ? await uploadPickedFiles(courseId, device) : [];
      const existing = chosen.filter((r) => r.source === 'library').map((r) => r.id);
      await goNext([...existing, ...uploaded], chosen.map((r) => r.name));
    } catch (e) {
      const quota = quotaFromError(e);
      if (quota) router.push(`/paywall?reason=${quota.metric}`);
      else setMessage(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }, [courseId, busy, source, rows, selected, picked, noteTitle, noteText, goNext, router]);

  const copy = SOURCE_COPY[source];
  const canContinue = source === 'notes' ? noteText.trim().length > 0 : source === 'youtube' ? false : selectedCount > 0;
  const ctaLabel = source === 'notes' ? 'Continue' : `Continue with ${plural(selectedCount, 'file')}`;
  const dot = course ? courseColor(course.color).fg : accents.green.fg;

  const footer = <Button label={ctaLabel} onPress={onContinue} loading={busy} disabled={!canContinue || !courseId} />;

  return (
    <Screen scroll footer={footer} keyboard gap={14}>
      <ScreenHeader back title={source === 'notes' ? 'Add notes' : source === 'scan' ? 'Scan photo' : 'Upload material'} />
      {courses.loading ? (
        <LoadingState />
      ) : courses.error ? (
        <ErrorState message={courses.error} onRetry={courses.reload} />
      ) : !course ? (
        <EmptyState title="Create a course first" message="Study material lives inside a course, like Biology 101." actionLabel="New course" onAction={() => router.push('/course/new')} />
      ) : (
        <>
          <Card padding={12} style={styles.courseCard} onPress={() => setPickerOpen((o) => !o)} accessibilityLabel={`Adding to ${course.name}. Change course`}>
            <View style={[styles.dot, { backgroundColor: dot }]} />
            <View style={styles.flex}>
              <Text variant="sm">Adding to</Text>
              <Text variant="pLarge" weight="700" color={colors.text}>
                {course.name}
              </Text>
            </View>
            <Icon name={pickerOpen ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
          </Card>
          {pickerOpen ? (
            <Card padding={4} flat>
              {(courses.data ?? []).map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: c.id === course.id }}
                  onPress={() => {
                    setChosenCourse(c.id);
                    setSelection(null);
                    setPickerOpen(false);
                  }}
                  style={styles.courseOption}>
                  <View style={[styles.dot, { backgroundColor: courseColor(c.color).fg }]} />
                  <Text variant="p" weight="700" color={colors.text} style={styles.flex}>
                    {c.name}
                  </Text>
                  {c.id === course.id ? <Icon name="check" size={18} color={colors.inkViolet} /> : null}
                </Pressable>
              ))}
            </Card>
          ) : null}

          {source === 'youtube' ? (
            <View style={styles.gap}>
              <TextField label="YouTube link" icon="link" value={link} onChangeText={setLink} placeholder="https://youtube.com/watch?v=..." autoCapitalize="none" autoCorrect={false} keyboardType="url" />
              <Card flat style={styles.notice}>
                <Text variant="p" color={colors.text}>
                  Importing from a link isn&apos;t available yet. Upload the video or recording as a file and Stoodley will do the rest.
                </Text>
                <Button label="Upload a video file" variant="secondary" size="md" icon="upload" onPress={() => setSource('files')} />
              </Card>
            </View>
          ) : source === 'notes' ? (
            <View style={styles.gap}>
              <TextField label="Title" value={noteTitle} onChangeText={setNoteTitle} placeholder="Chapter 4 notes" maxLength={120} />
              <View style={styles.gap}>
                <Text variant="field">Notes</Text>
                <TextInput
                  accessibilityLabel="Notes"
                  value={noteText}
                  onChangeText={setNoteText}
                  placeholder="Type or paste your notes"
                  placeholderTextColor={colors.muted}
                  multiline
                  textAlignVertical="top"
                  style={styles.noteInput}
                />
              </View>
            </View>
          ) : (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={copy.title} onPress={source === 'scan' ? () => pickPhotos(true) : pickFiles} style={styles.dropzone}>
                <View style={styles.dropIcon}>
                  <Icon name={source === 'scan' ? 'camera' : 'upload'} size={26} color={colors.white} />
                </View>
                <Text variant="pLarge" weight="800" color={colors.text}>
                  {copy.title}
                </Text>
                <Text variant="sm" align="center">
                  {copy.sub}
                </Text>
                <View style={styles.chips}>
                  {copy.chips.map((c) => (
                    <Chip key={c} label={c} onPress={() => onChip(c)} />
                  ))}
                </View>
              </Pressable>
              <View style={styles.between}>
                <Text variant="lbl">Recent files</Text>
                <Text variant="sm" weight="700">
                  {`${selectedCount} selected`}
                </Text>
              </View>
              {library.loading ? (
                <LoadingState />
              ) : rows.length === 0 ? (
                <Card flat>
                  <Text variant="p" align="center">
                    {library.error ?? 'No files yet. Choose some above.'}
                  </Text>
                </Card>
              ) : (
                <Card padding={0} flat style={styles.list}>
                  {rows.map((f, i) => (
                    <FileRow key={f.id} file={f} selected={selected.has(f.id)} last={i === rows.length - 1} onToggle={toggle} />
                  ))}
                </Card>
              )}
            </>
          )}
          {message ? (
            <Text variant="sm" weight="600" color={colors.danger} accessibilityRole="alert">
              {message}
            </Text>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.s14 },
  courseCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  courseOption: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.s10 },
  dot: { width: 12, height: 12, borderRadius: radius.pill },
  dropzone: { borderWidth: 2, borderStyle: 'dashed', borderColor: colors.checkBorder, borderRadius: 26, backgroundColor: colors.surfaceSoft, padding: 22, alignItems: 'center', gap: spacing.s10 },
  dropIcon: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.xs },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { paddingHorizontal: spacing.s14, paddingVertical: spacing.xs },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  fileRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  fileText: { flex: 1, minWidth: 0 },
  notice: { gap: spacing.md },
  noteInput: { ...type.input, color: colors.text, minHeight: 200, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.field, backgroundColor: colors.white, padding: spacing.lg },
});
