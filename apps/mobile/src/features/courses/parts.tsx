import type { CourseOverview, Material, StudySetOverview } from '@stoodley/core';
import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Icon, IconBubble, Pill, ProgressBar, Text, type IconName, type PillTone } from '@/components';
import { accents, colors, courseColor, radius, type AccentName, spacing } from '@/theme';

import { daysLabel, daysUntil, formatDuration, formatExamDate, relativeDate } from './format';

/** Accent name for a core course colour key (falls back to violet). */
export function accentNameFor(key: string | null | undefined): AccentName {
  const a = courseColor(key);
  return (Object.keys(accents) as AccentName[]).find((n) => accents[n] === a) ?? 'violet';
}

const courseIcons: Record<string, IconName> = {
  blue: 'trending-up',
  green: 'droplet',
  pink: 'heart',
  coral: 'globe',
  amber: 'sun',
  teal: 'compass',
  violet: 'book',
};

/* ---------- course card ---------- */

export interface CourseCardProps {
  course: CourseOverview;
  onPress: (id: string) => void;
}

export const CourseCard = memo(function CourseCard({ course, onPress }: CourseCardProps) {
  const accent = courseColor(course.color);
  const days = course.next_exam_at ? daysUntil(course.next_exam_at) : null;
  const sub = [course.code, course.instructor].filter(Boolean).join(' · ');
  const meta = [
    course.material_count > 0 ? `${course.material_count} materials` : null,
    course.study_set_count > 0 ? `${course.study_set_count} study sets` : null,
    course.next_exam_at && course.material_count > 0 ? `${(course.next_exam_name ?? 'Exam').replace(/ exam$/i, '')} ${formatExamDate(course.next_exam_at)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const handle = useCallback(() => onPress(course.id), [onPress, course.id]);
  return (
    <Card onPress={handle} style={styles.courseCard} accessibilityLabel={`${course.name}, ${sub}`}>
      <View style={styles.row}>
        <IconBubble icon={courseIcons[course.color] ?? 'book'} accent={accentNameFor(course.color)} size={44} shape="tile" />
        <View style={styles.flex}>
          <Text variant="title" numberOfLines={1}>
            {course.name}
          </Text>
          {sub ? (
            <Text variant="sm" numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {days !== null && days >= 0 ? <Pill label={daysLabel(days)} tone={days <= 10 ? 'dark' : 'violet'} /> : null}
      </View>
      {course.mastery > 0 ? (
        <View style={styles.row}>
          <ProgressBar value={course.mastery / 100} color={accent.fg} style={styles.flex} />
          <Text variant="sm" weight="700">
            {Math.round(course.mastery)}%
          </Text>
        </View>
      ) : null}
      {meta ? <Text variant="sm">{meta}</Text> : null}
    </Card>
  );
});

/* ---------- materials ---------- */

interface Badge {
  accent: AccentName | 'red';
  text?: string;
  icon?: IconName;
}

const badges: Record<Material['kind'], Badge> = {
  pdf: { accent: 'pink', text: 'PDF' },
  slides: { accent: 'coral', text: 'PPT' },
  doc: { accent: 'blue', text: 'DOC' },
  recording: { accent: 'red', icon: 'mic' },
  audio: { accent: 'red', icon: 'headphones' },
  video: { accent: 'blue', icon: 'youtube' },
  image: { accent: 'amber', icon: 'camera' },
  text: { accent: 'violet', icon: 'file-text' },
};

/** 30x30 round file type badge. */
export const FileBadge = memo(function FileBadge({ kind }: { kind: Material['kind'] }) {
  const b = badges[kind];
  const bg = b.accent === 'red' ? colors.dangerSoft : accents[b.accent].bg;
  const fg = b.accent === 'red' ? colors.danger : accents[b.accent].fg;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      {b.text ? (
        <Text variant="sm" weight="800" color={fg} style={styles.badgeText}>
          {b.text}
        </Text>
      ) : (
        <Icon name={b.icon ?? 'file'} size={16} color={fg} />
      )}
    </View>
  );
});

/** "46 pages · Today", "51 min · 3 bookmarks" style second line. */
export function materialMeta(m: Material): string {
  const when = relativeDate(m.created_at);
  switch (m.kind) {
    case 'pdf':
    case 'doc':
      return m.page_count ? `${m.page_count} ${m.page_count === 1 ? 'page' : 'pages'} · ${when}` : when;
    case 'slides':
      return m.page_count ? `${m.page_count} slides · ${when}` : when;
    case 'recording':
    case 'audio':
      return m.duration_seconds ? `${Math.max(1, Math.round(m.duration_seconds / 60))} min · ${when}` : when;
    case 'video':
      return m.duration_seconds ? `Video · ${formatDuration(m.duration_seconds)}` : `Video · ${when}`;
    case 'image':
      return `Photo scan · ${when}`;
    default:
      return `Typed notes · ${when}`;
  }
}

export function statusPill(m: Material): { label: string; tone: PillTone } {
  switch (m.status) {
    case 'ready':
      return { label: 'Ready', tone: 'green' };
    case 'failed':
      return { label: 'Failed', tone: 'coral' };
    case 'processing':
      return { label: `${Math.round(m.progress)}%`, tone: 'violet' };
    default:
      return { label: 'Queued', tone: 'neutral' };
  }
}

export interface MaterialRowProps {
  material: Material;
  onPress: (m: Material) => void;
  /** Hairline under the row (all but the last in a list). */
  divider?: boolean;
  showStatus?: boolean;
}

export const MaterialRow = memo(function MaterialRow({ material, onPress, divider = true, showStatus = true }: MaterialRowProps) {
  const pill = statusPill(material);
  const handle = useCallback(() => onPress(material), [onPress, material]);
  return (
    <Pressable accessibilityRole="button" onPress={handle} style={[styles.materialRow, divider ? styles.divider : null]}>
      <FileBadge kind={material.kind} />
      <View style={styles.flex}>
        <Text variant="p" weight="700" color={colors.text} numberOfLines={2}>
          {material.title}
        </Text>
        <Text variant="sm" numberOfLines={1}>
          {materialMeta(material)}
        </Text>
      </View>
      {showStatus ? <Pill label={pill.label} tone={pill.tone} /> : null}
    </Pressable>
  );
});

/* ---------- study set summary (hub tiles) ---------- */

export interface SetTile {
  key: 'flashcards' | 'quiz' | 'notes' | 'written_test' | 'podcast' | 'lesson';
  label: string;
  icon: IconName;
  accent: AccentName;
  count: string;
  route: string;
}

function average(sets: StudySetOverview[]): number | null {
  const scored = sets.filter((s) => s.best_score_percent !== null);
  if (scored.length === 0) return null;
  return Math.round(scored.reduce((sum, s) => sum + (s.best_score_percent ?? 0), 0) / scored.length);
}

/** Folds a course's study sets into the six hub tiles: "3 decks", "4 · avg 81%", "1 · 2/5 done". */
export function summarizeSets(sets: StudySetOverview[]): SetTile[] {
  const by = (k: SetTile['key']) => sets.filter((s) => s.kind === k);
  const flash = by('flashcards');
  const quiz = by('quiz');
  const notes = by('notes');
  const tests = by('written_test');
  const pods = by('podcast');
  const lessons = by('lesson');
  const withAvg = (n: number, list: StudySetOverview[]) => {
    if (n === 0) return 'None yet';
    const avg = average(list);
    return avg === null ? String(n) : `${n} · avg ${avg}%`;
  };
  const lessonDone = lessons.reduce((s, l) => s + (l.progress_count ?? 0), 0);
  const lessonTotal = lessons.reduce((s, l) => s + l.item_count, 0);
  return [
    { key: 'flashcards', label: 'Flashcards', icon: 'cards', accent: 'pink', count: flash.length ? `${flash.length} ${flash.length === 1 ? 'deck' : 'decks'}` : 'None yet', route: 'flashcards' },
    { key: 'quiz', label: 'Quizzes', icon: 'help-circle', accent: 'blue', count: withAvg(quiz.length, quiz), route: 'quiz' },
    { key: 'notes', label: 'Notes', icon: 'list', accent: 'violet', count: notes.length ? `${notes.length} ${notes.length === 1 ? 'doc' : 'docs'}` : 'None yet', route: 'notes' },
    { key: 'written_test', label: 'Tests', icon: 'edit-2', accent: 'coral', count: withAvg(tests.length, tests), route: 'test' },
    { key: 'podcast', label: 'Podcasts', icon: 'headphones', accent: 'green', count: pods.length ? `${pods.length} ${pods.length === 1 ? 'episode' : 'episodes'}` : 'None yet', route: 'podcast' },
    { key: 'lesson', label: 'Lessons', icon: 'graduation-cap', accent: 'amber', count: lessons.length ? `${lessons.length} · ${lessonDone}/${lessonTotal} done` : 'None yet', route: 'lesson' },
  ];
}

const styles = StyleSheet.create({
  courseCard: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  badge: { width: 30, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 10, lineHeight: 12 },
  materialRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
});
