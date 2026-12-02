import { getCourse, getLesson, type LessonContent, type LessonPart } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, ErrorState, Icon, IconButton, LoadingState, Mascot, Screen, Text } from '@/components';
import { invalidateQueries, useQuery } from '@/hooks/use-query';
import { useMutation } from '@/hooks/use-mutation';
import { accents, colors, courseColor, layout, radius, spacing } from '@/theme';

import { completePart } from '../api';
import { demoCourseById, demoLesson } from '../demo';
import { InlineNote } from '../ui';

type Block = LessonContent['blocks'][number];

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
function strOf(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}
function listOf(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

interface DiagramBox {
  title: string;
  sub: string | null;
}

function diagramBoxes(block: Block): DiagramBox[] {
  return listOf(block.boxes ?? block.steps ?? block.items)
    .map((b): DiagramBox | null => {
      if (typeof b === 'string') return { title: b, sub: null };
      const r = asRecord(b);
      const title = r && (strOf(r.title) ?? strOf(r.label));
      return title ? { title, sub: strOf(r.sub) ?? strOf(r.caption) } : null;
    })
    .filter((b): b is DiagramBox => b !== null);
}

const Diagram = memo(function Diagram({ boxes, captions }: { boxes: DiagramBox[]; captions: string[] }) {
  return (
    <Card padding={14} style={styles.diagram}>
      <View style={styles.diagramRow}>
        {boxes.map((b, i) => {
          const last = i === boxes.length - 1 && boxes.length > 1;
          return (
            <View key={`${b.title}-${i}`} style={styles.diagramItem}>
              <View style={[styles.box, last ? styles.boxLast : null]}>
                <Text variant="sm" weight="800" color={last ? colors.white : colors.heading} align="center">
                  {b.title}
                </Text>
                {b.sub ? (
                  <Text variant="sm" weight="600" color={last ? colors.onDarkSoft : colors.heading} align="center">
                    {b.sub}
                  </Text>
                ) : null}
              </View>
              {i < boxes.length - 1 ? <Icon name="arrow-right" size={20} color={colors.purple} /> : null}
            </View>
          );
        })}
      </View>
      {captions.length > 0 ? (
        <View style={styles.captions}>
          {captions.map((c) => (
            <Text key={c} variant="sm" weight="700" color={colors.heading}>
              {c}
            </Text>
          ))}
        </View>
      ) : null}
    </Card>
  );
});

const Blocks = memo(function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        const key = `${b.type}-${i}`;
        const text = strOf(b.text) ?? strOf(b.body) ?? strOf(b.content);
        if (b.type === 'diagram') {
          const boxes = diagramBoxes(b);
          if (boxes.length === 0) return null;
          return <Diagram key={key} boxes={boxes} captions={listOf(b.captions).filter((c): c is string => typeof c === 'string')} />;
        }
        if (b.type === 'heading' && text) {
          return (
            <Text key={key} variant="h2Heavy">
              {text}
            </Text>
          );
        }
        const items = listOf(b.items ?? b.bullets).filter((x): x is string => typeof x === 'string');
        if (items.length > 0 && b.type !== 'diagram') {
          return (
            <View key={key} style={styles.bullets}>
              {items.map((it) => (
                <View key={it} style={styles.bulletRow}>
                  <View style={styles.dot} />
                  <Text variant="pLarge" color={colors.textSoft} style={styles.bulletText}>
                    {it}
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        return text ? (
          <Text key={key} variant="pLarge" color={colors.textSoft}>
            {text}
          </Text>
        ) : null;
      })}
    </>
  );
});

interface BodyProps {
  parts: LessonPart[];
  index: number;
  courseId: string;
  lessonId: string;
  courseColorKey: string | undefined;
}

/** Remounted per part (keyed) so the quick-check answer resets. */
function PartBody({ parts, index, courseId, lessonId, courseColorKey }: BodyProps) {
  const router = useRouter();
  const part = parts[index]!;
  const content = part.content;
  const accent = courseColor(courseColorKey ?? 'pink');
  const [answer, setAnswer] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const isLast = index === parts.length - 1;
  const finish = useMutation(() => (part.completed_at ? Promise.resolve() : completePart(part.id)));
  const check = content.quick_check;

  const leave = useCallback(() => router.replace(`/tutor/${courseId}/lesson/${lessonId}`), [router, courseId, lessonId]);

  const next = useCallback(async () => {
    const res = await finish.run();
    if (!res.ok) return;
    invalidateQueries('lesson');
    if (isLast) leave();
    else router.replace(`/tutor/${courseId}/lesson/${lessonId}/${index + 2}`);
  }, [finish, isLast, leave, router, courseId, lessonId, index]);

  const stuck = useCallback(() => {
    const prompt = encodeURIComponent(`I'm stuck on "${part.title}". Can you explain it another way?`);
    router.push(`/tutor/${courseId}/chat/new?prompt=${prompt}`);
  }, [router, courseId, part.title]);

  return (
    <Screen
      scroll
      gap={14}
      footer={
        <View style={styles.footerRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="I'm stuck" onPress={stuck} style={[styles.footerBtn, styles.stuck]}>
            <Mascot size={28} />
            <Text variant="buttonSmall">I&apos;m stuck</Text>
          </Pressable>
          <Button label={isLast ? 'Finish' : 'Next part'} onPress={next} loading={finish.loading} style={styles.footerBtn} />
        </View>
      }>
      <View style={styles.top}>
        <IconButton icon="x" label="Close lesson" onPress={leave} />
        <PartDots total={parts.length} current={index} />
        <IconButton icon="volume-2" label="Read aloud" onPress={() => setNote('Read aloud is coming soon.')} />
      </View>

      <View style={styles.titleBlock}>
        <Text variant="sm" weight="800" color={accent.deep}>
          {`PART ${index + 1} OF ${parts.length}`}
        </Text>
        <Text variant="h1" style={styles.title}>
          {part.title}
        </Text>
      </View>

      {note ? <InlineNote>{note}</InlineNote> : null}
      {finish.error ? <InlineNote tone="error">{finish.error}</InlineNote> : null}

      <Blocks blocks={content.blocks ?? []} />

      {content.exam_tip ? (
        <View style={styles.tip}>
          <Icon name="lightbulb" size={20} color={accents.amber.fg} />
          <Text variant="p" color={accents.amber.deep} style={styles.tipText}>
            <Text variant="p" weight="800" color={accents.amber.deep}>
              Exam tip:{' '}
            </Text>
            {content.exam_tip}
          </Text>
        </View>
      ) : null}

      {check ? (
        <Card padding={14} style={styles.quick}>
          <Text variant="p" weight="700" color={colors.text}>
            {`Quick check: ${check.question}`}
          </Text>
          <View style={styles.chips}>
            {check.options.map((o, i) => (
              <Chip key={o} label={o} selected={answer === i} onPress={() => setAnswer(i)} style={styles.chipGrow} />
            ))}
          </View>
          {answer !== null ? (
            <Text variant="sm" weight="700" color={answer === check.answer_index ? colors.success : colors.danger}>
              {answer === check.answer_index ? 'Correct!' : `Not quite. The answer is ${check.options[check.answer_index] ?? ''}.`}
            </Text>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

/** 31 · Lesson part view: read one part, answer a quick check, then go on or ask the tutor. */
export function LessonPartScreen() {
  const { courseId, lessonId, partIndex } = useLocalSearchParams<{ courseId: string; lessonId: string; partIndex: string }>();
  const lesson = useQuery(['lesson', lessonId], (c) => getLesson(c, lessonId), { demo: demoLesson, enabled: !!lessonId });
  const course = useQuery(['course', courseId], (c) => getCourse(c, courseId), { demo: () => demoCourseById(courseId), enabled: !!courseId });

  if (lesson.loading) return <Screen><LoadingState label="Loading this part" /></Screen>;
  if (lesson.error || !lesson.data) {
    return (
      <Screen>
        <ErrorState message={lesson.error} onRetry={lesson.reload} />
      </Screen>
    );
  }
  const parts = lesson.data.parts;
  // route param is 1-based ("part 2 of 5")
  const index = Math.min(Math.max((Number.parseInt(partIndex ?? '1', 10) || 1) - 1, 0), parts.length - 1);
  if (parts.length === 0) {
    return (
      <Screen>
        <EmptyState title="This lesson has no parts yet" message="It is still being built." />
      </Screen>
    );
  }
  return <PartBody key={index} parts={parts} index={index} courseId={courseId} lessonId={lessonId} courseColorKey={course.data?.color} />;
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  dots: { flexDirection: 'row', gap: 5, flexShrink: 1 },
  pill: { width: 28, height: 6, borderRadius: 6 },
  titleBlock: { gap: spacing.xxs },
  title: { fontSize: 25, lineHeight: 29, letterSpacing: -0.6 },
  diagram: { gap: spacing.s10 },
  diagramRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  diagramItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  box: { flex: 1, borderWidth: 2, borderColor: colors.inkViolet, borderRadius: radius.md, paddingVertical: spacing.s10, paddingHorizontal: spacing.sm, alignItems: 'center', backgroundColor: colors.white },
  boxLast: { backgroundColor: colors.inkViolet },
  captions: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 18 },
  bullets: { gap: spacing.sm },
  bulletRow: { flexDirection: 'row', gap: spacing.s10, alignItems: 'flex-start' },
  bulletText: { flex: 1 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.purple, marginTop: spacing.sm },
  tip: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s10, backgroundColor: accents.amber.bg, borderRadius: 20, paddingVertical: spacing.md, paddingHorizontal: spacing.s14 },
  tipText: { flex: 1, fontSize: 13, lineHeight: 19 },
  quick: { gap: spacing.s10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chipGrow: { flexGrow: 1, flexBasis: '45%', alignSelf: 'stretch' },
  footerRow: { flexDirection: 'row', gap: spacing.s10 },
  footerBtn: { flex: 1 },
  stuck: { height: layout.buttonHeightSmall, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
});

/** Five 28x6 pills: done (green), current (Ink Violet), upcoming (light). */
const PartDots = memo(function PartDots({ total, current }: { total: number; current: number }) {
  return (
    <View style={styles.dots} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: current + 1 }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.pill, { backgroundColor: i < current ? colors.success : i === current ? colors.inkViolet : colors.border }]} />
      ))}
    </View>
  );
});
