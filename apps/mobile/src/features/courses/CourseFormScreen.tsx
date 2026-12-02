import type { CourseOverview, Exam } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, ErrorState, Icon, IconButton, LoadingState, Pill, Screen, Text, TextField, Toggle } from '@/components';
import { invalidateQueries } from '@/hooks/use-query';
import { useMutation } from '@/hooks/use-mutation';
import { accents, colors, courseColors, radius, type, spacing } from '@/theme';

import { deleteCourse, saveCourse, useCourse, type ExamDraft } from './data';
import { daysLabel, daysUntil, formatExamDate, formatShortDate, formatTime, joinCodeInstructor, now, parseDateText, parseTimeText, splitCodeInstructor } from './format';

/** Swatch order from the design: green, blue, purple, pink, orange, gold, teal. */
const SWATCHES = ['green', 'blue', 'violet', 'pink', 'coral', 'amber', 'teal'] as const;

interface ExamState {
  key: string;
  id?: string;
  name: string;
  dateText: string;
  timeText: string;
}

interface Initial {
  name: string;
  codeText: string;
  color: string;
  exams: ExamState[];
  past: Exam[];
  planner: boolean;
  reminders: boolean;
}

function toExamState(e: Exam): ExamState {
  return { key: e.id, id: e.id, name: e.name, dateText: formatExamDate(e.starts_at), timeText: e.has_time ? formatTime(e.starts_at) : '' };
}

function initialFor(course: (CourseOverview & { exams: Exam[] }) | undefined): Initial {
  if (!course) return { name: '', codeText: '', color: 'violet', exams: [], past: [], planner: true, reminders: true };
  const nowMs = now().getTime();
  const upcoming = course.exams.filter((e) => new Date(e.starts_at).getTime() >= nowMs || e.score_percent === null);
  const past = course.exams.filter((e) => !upcoming.includes(e));
  return {
    name: course.name,
    codeText: joinCodeInstructor(course.code, course.instructor),
    color: course.color,
    exams: upcoming.map(toExamState),
    past,
    planner: upcoming[0]?.add_to_planner ?? true,
    reminders: upcoming[0]?.countdown_reminders ?? true,
  };
}

/** Create (#17, /course/new) and edit (/course/[courseId]/edit). */
export function CourseFormScreen({ mode }: { mode: 'new' | 'edit' }) {
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const course = useCourse(courseId ?? '', mode === 'edit');
  const needsLoad = mode === 'edit';
  if (needsLoad && course.loading) {
    return (
      <Screen>
        <LoadingState label="Loading course" />
      </Screen>
    );
  }
  if (needsLoad && !course.data) {
    return (
      <Screen>
        <ErrorState message={course.error ?? 'Course not found.'} onRetry={course.reload} />
      </Screen>
    );
  }
  return <CourseForm mode={mode} courseId={needsLoad ? courseId : undefined} initial={initialFor(needsLoad ? course.data : undefined)} />;
}

let draftCounter = 0;

function CourseForm({ mode, courseId, initial }: { mode: 'new' | 'edit'; courseId?: string; initial: Initial }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [codeText, setCodeText] = useState(initial.codeText);
  const [color, setColor] = useState(initial.color);
  const [exams, setExams] = useState<ExamState[]>(initial.exams);
  const [planner, setPlanner] = useState(initial.planner);
  const [reminders, setReminders] = useState(initial.reminders);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const removed = useRef<string[]>([]);

  const save = useMutation(saveCourse);
  const del = useMutation(deleteCourse);

  const cancel = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/courses')), [router]);

  const addExam = useCallback(() => {
    draftCounter += 1;
    setExams((list) => [...list, { key: `new-${draftCounter}`, name: 'Final exam', dateText: '', timeText: '9:00 AM' }]);
  }, []);
  const changeExam = useCallback((key: string, patch: Partial<ExamState>) => {
    setExams((list) => list.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  }, []);
  const removeExam = useCallback((key: string) => {
    setExams((list) => {
      const gone = list.find((e) => e.key === key);
      if (gone?.id) removed.current.push(gone.id);
      return list.filter((e) => e.key !== key);
    });
  }, []);

  const onSave = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Give your course a name.');
      return;
    }
    const drafts: ExamDraft[] = [];
    for (const e of exams) {
      const date = parseDateText(e.dateText);
      const minutes = e.timeText.trim() ? parseTimeText(e.timeText) : 0;
      if (!date || minutes === null) {
        setFormError(`Check the date and time for "${e.name || 'exam'}". Try "Dec 14" and "9:00 AM".`);
        return;
      }
      const when = new Date(date.y, date.m, date.d, Math.floor(minutes / 60), minutes % 60);
      drafts.push({ id: e.id, name: e.name.trim() || 'Final exam', starts_at: when.toISOString(), has_time: e.timeText.trim().length > 0 });
    }
    setFormError(null);
    const { code, instructor } = splitCodeInstructor(codeText);
    const res = await save.run({
      courseId,
      form: { name: trimmed, code, instructor, color },
      exams: drafts,
      removedExamIds: removed.current,
      addToPlanner: planner,
      countdownReminders: reminders,
    });
    if (!res.ok) return;
    invalidateQueries('course');
    if (mode === 'new') router.replace(`/courses/${res.value}`);
    else cancel();
  }, [name, exams, codeText, save, courseId, color, planner, reminders, mode, router, cancel]);

  const onDelete = useCallback(async () => {
    if (!courseId) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const res = await del.run(courseId);
    if (!res.ok) return;
    invalidateQueries('course');
    router.replace('/courses');
  }, [confirmDelete, courseId, del, router]);

  const title = mode === 'new' ? 'New course' : 'Edit course';
  const error = formError ?? save.error ?? del.error;

  return (
    <Screen scroll keyboard>
      <View style={styles.topRow}>
        <IconButton icon="x" label="Cancel" onPress={cancel} />
        <Text variant="h2Heavy">{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Save" onPress={onSave} disabled={save.loading} style={styles.save} hitSlop={8}>
          <Text variant="pLarge" weight="700" color={colors.link} style={save.loading ? styles.dim : null}>
            Save
          </Text>
        </Pressable>
      </View>

      <TextField label="Course name" value={name} onChangeText={setName} placeholder="Biology 101" autoCapitalize="words" returnKeyType="next" />
      <TextField label="Code & instructor (optional)" value={codeText} onChangeText={setCodeText} placeholder="BIO 101 · Dr. Alvarez" />

      <View style={styles.fieldGap}>
        <Text variant="field">Colour</Text>
        <View style={styles.swatches}>
          {SWATCHES.map((k) => (
            <Swatch key={k} id={k} selected={color === k} onSelect={setColor} />
          ))}
        </View>
      </View>

      <View style={styles.sectionRow}>
        <Text variant="lbl">Exams</Text>
        <Text variant="field" weight="700" color={colors.link} onPress={addExam} accessibilityRole="link">
          + Add exam
        </Text>
      </View>
      {exams.map((e) => (
        <ExamCard key={e.key} exam={e} onChange={changeExam} onRemove={removeExam} />
      ))}
      {initial.past.map((e) => (
        <Card key={e.id} padding={14} style={styles.past}>
          <View style={styles.pastRow}>
            <View style={styles.flex}>
              <Text variant="p" weight="700" color={colors.text}>
                {e.name}
              </Text>
              <Text variant="sm">{`${formatShortDate(e.starts_at)}${e.score_percent !== null ? ` · Scored ${Math.round(e.score_percent)}%` : ''}`}</Text>
            </View>
            <Pill label="Done" tone="green" />
          </View>
        </Card>
      ))}

      <Card padding={14} style={styles.toggles}>
        <ToggleRow title="Add to study planner" sub="Daily sessions until the exam" value={planner} onChange={setPlanner} />
        <ToggleRow title="Countdown reminders" sub="7, 3 and 1 day before" value={reminders} onChange={setReminders} />
      </Card>

      {error ? (
        <Text variant="sm" weight="600" color={colors.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <Button label={mode === 'new' ? 'Create course' : 'Save changes'} onPress={onSave} loading={save.loading} />
      {mode === 'edit' ? <Button label={confirmDelete ? 'Tap again to delete course' : 'Delete course'} variant="danger" size="md" onPress={onDelete} loading={del.loading} /> : null}
    </Screen>
  );
}

const Swatch = memo(function Swatch({ id, selected, onSelect }: { id: string; selected: boolean; onSelect: (id: string) => void }) {
  const fg = id === 'violet' ? colors.arrow : courseColors[id].fg; // design swatch purple (#7A4DF0)
  const press = useCallback(() => onSelect(id), [onSelect, id]);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={id === 'coral' ? 'Orange' : id === 'amber' ? 'Gold' : id === 'violet' ? 'Purple' : id[0].toUpperCase() + id.slice(1)}
      accessibilityState={{ selected }}
      onPress={press}
      style={[styles.swatchRing, { borderColor: selected ? fg : 'transparent' }]}>
      <View style={[styles.swatch, { backgroundColor: fg }]} />
    </Pressable>
  );
});

const ToggleRow = memo(function ToggleRow({ title, sub, value, onChange }: { title: string; sub: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <Text variant="p" weight="700" color={colors.text}>
          {title}
        </Text>
        <Text variant="sm">{sub}</Text>
      </View>
      <Toggle value={value} onValueChange={onChange} label={`${title}, ${value ? 'on' : 'off'}`} />
    </View>
  );
});

const ExamCard = memo(function ExamCard({ exam, onChange, onRemove }: { exam: ExamState; onChange: (key: string, patch: Partial<ExamState>) => void; onRemove: (key: string) => void }) {
  const date = parseDateText(exam.dateText);
  const days = useMemo(() => (date ? daysUntil(new Date(date.y, date.m, date.d).toISOString()) : null), [date]);
  const accent = accents.violet;
  return (
    <Card padding={14} style={styles.examCard}>
      <View style={styles.pastRow}>
        <TextInput
          accessibilityLabel="Exam name"
          value={exam.name}
          onChangeText={(v) => onChange(exam.key, { name: v })}
          placeholder="Final exam"
          placeholderTextColor={colors.muted}
          style={[styles.examName, { color: colors.text }]}
        />
        {days !== null ? <Pill label={daysLabel(days)} tone={days >= 0 && days <= 14 ? 'dark' : 'violet'} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Remove exam" hitSlop={8} onPress={() => onRemove(exam.key)}>
          <Icon name="trash-2" size={18} color={accent.fg} />
        </Pressable>
      </View>
      <View style={styles.pastRow}>
        <View style={[styles.pickerBox, styles.flex]}>
          <Icon name="calendar" size={16} color={colors.muted} />
          <TextInput
            accessibilityLabel="Exam date"
            value={exam.dateText}
            onChangeText={(v) => onChange(exam.key, { dateText: v })}
            onBlur={() => {
              const d = parseDateText(exam.dateText);
              if (d) onChange(exam.key, { dateText: formatExamDate(new Date(d.y, d.m, d.d).toISOString()) });
            }}
            placeholder="Mon, Dec 14"
            placeholderTextColor={colors.muted}
            style={styles.pickerInput}
          />
        </View>
        <View style={[styles.pickerBox, styles.timeBox]}>
          <Icon name="clock" size={16} color={colors.muted} />
          <TextInput
            accessibilityLabel="Exam time"
            value={exam.timeText}
            onChangeText={(v) => onChange(exam.key, { timeText: v })}
            onBlur={() => {
              const m = parseTimeText(exam.timeText);
              if (m !== null && exam.timeText.trim()) {
                const d = new Date(2000, 0, 1, Math.floor(m / 60), m % 60);
                onChange(exam.key, { timeText: formatTime(d.toISOString()) });
              }
            }}
            placeholder="9:00 AM"
            placeholderTextColor={colors.muted}
            style={styles.pickerInput}
          />
        </View>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  save: { width: 44, alignItems: 'flex-end' },
  dim: { opacity: 0.5 },
  flex: { flex: 1 },
  fieldGap: { gap: spacing.sm },
  swatches: { flexDirection: 'row', gap: spacing.xs },
  swatchRing: { width: 42, height: 42, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 32, height: 32, borderRadius: radius.pill },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  examCard: { gap: spacing.md },
  examName: { ...type.title, flex: 1, padding: 0 },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
  past: { opacity: 0.75 },
  pickerBox: { height: 46, borderRadius: 14, backgroundColor: colors.surfaceSoft, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  timeBox: { width: 124 },
  pickerInput: { ...type.input, flex: 1, fontSize: 14, color: colors.text, padding: 0, height: '100%' },
  toggles: { gap: spacing.s14 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14 },
});
