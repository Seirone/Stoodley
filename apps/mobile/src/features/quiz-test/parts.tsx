import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, ProgressRing, Text, type IconName } from '@/components';
import { accents, colors, fonts, radius, withAlpha, spacing } from '@/theme';

/** Answer and feedback tints (QuizTest.md .ans.ok / .fb). Opaque, because alpha tints go grey over the lavender gradient. */
export const tint = {
  successBg: colors.successSoft,
  successBorder: withAlpha(colors.success, 0.22),
  warnBg: colors.warnSoft,
  warnTitle: colors.warnText,
  warnBullet: colors.warnIcon,
  successTitle: accents.green.deep,
} as const;

export type AnswerState = 'default' | 'correct' | 'wrong';

export interface AnswerOptionProps {
  index: number;
  text: string;
  state: AnswerState;
  disabled: boolean;
  onPress: (index: number) => void;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** One answer row (design `.ans`): letter circle, text, and a state icon once answered. */
export const AnswerOption = memo(function AnswerOption({ index, text, state, disabled, onPress }: AnswerOptionProps) {
  const ok = state === 'correct';
  const wrong = state === 'wrong';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Option ${LETTERS[index] ?? index + 1}: ${text}`}
      accessibilityState={{ disabled, selected: ok || wrong }}
      disabled={disabled}
      onPress={() => onPress(index)}
      style={({ pressed }) => [styles.ans, ok ? styles.ansOk : null, wrong ? styles.ansWrong : null, pressed ? styles.pressed : null]}>
      <View style={[styles.letter, ok ? styles.letterOk : null, wrong ? styles.letterWrong : null]}>
        <Text variant="sm" weight="800" color={ok || wrong ? colors.white : colors.inkViolet} style={styles.letterText}>
          {LETTERS[index] ?? index + 1}
        </Text>
      </View>
      <Text variant="pLarge" weight="600" color={colors.text} style={styles.ansText}>
        {text}
      </Text>
      {ok ? <Icon name="check" size={20} color={colors.success} /> : null}
      {wrong ? <Icon name="x" size={20} color={colors.dangerStrong} /> : null}
    </Pressable>
  );
});

export interface TopicRowProps {
  id: string;
  name: string;
  checked: boolean;
  first: boolean;
  onToggle: (id: string) => void;
}

/** Topic checklist row (design `.tp` + `.ck`). */
export const TopicRow = memo(function TopicRow({ id, name, checked, first, onToggle }: TopicRowProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={name}
      onPress={() => onToggle(id)}
      style={[styles.topic, first ? null : styles.topicBorder]}>
      <View style={[styles.ck, checked ? styles.ckOn : styles.ckOff]}>{checked ? <Icon name="check" size={16} color={colors.white} /> : null}</View>
      <Text variant="p" weight="600" color={colors.text} style={styles.fill}>
        {name}
      </Text>
    </Pressable>
  );
});

export interface ScoreRingProps {
  value: number;
  size: number;
  stroke: number;
  color: string;
  children: ReactNode;
}

/** Ring with a white disc in the middle (results and test feedback score). */
export function ScoreRing({ value, size, stroke, color, children }: ScoreRingProps) {
  return (
    <ProgressRing value={value} size={size} stroke={stroke} color={color} track={colors.border}>
      {children}
    </ProgressRing>
  );
}

export interface FeedbackBlockProps {
  title: string;
  icon: IconName;
  background: string;
  titleColor: string;
  bulletColor: string;
  items: string[];
}

/** "What you got right" / "What you missed" block (design `.fb`). */
export const FeedbackBlock = memo(function FeedbackBlock({ title, icon, background, titleColor, bulletColor, items }: FeedbackBlockProps) {
  if (items.length === 0) return null;
  return (
    <View style={[styles.fb, { backgroundColor: background }]}>
      <View style={styles.fbHead}>
        <Icon name={icon} size={18} color={titleColor} />
        <Text variant="p" weight="800" color={titleColor}>
          {title}
        </Text>
      </View>
      {items.map((item, i) => (
        <View key={`${i}-${item}`} style={styles.fbi}>
          <Text variant="sm" weight="700" color={bulletColor} style={styles.fbText}>
            •
          </Text>
          <Text variant="sm" color={colors.text} style={[styles.fbText, styles.fill]}>
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
});

/** m:ss for timers. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/** "9 min 42 s" for result subtitles. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.9 },
  ans: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    alignSelf: 'stretch',
    padding: spacing.s14,
    borderRadius: radius.option,
    borderWidth: 1.5,
    borderColor: colors.cardBorder,
    backgroundColor: colors.white,
  },
  ansOk: { borderColor: colors.success, backgroundColor: tint.successBg },
  ansWrong: { borderColor: colors.dangerStrong, backgroundColor: colors.dangerSoft },
  ansText: { flex: 1 },
  letter: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.tile, alignItems: 'center', justifyContent: 'center' },
  letterOk: { backgroundColor: colors.success },
  letterWrong: { backgroundColor: colors.dangerStrong },
  letterText: { fontSize: 13, lineHeight: 16, fontFamily: fonts.heading },
  topic: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.s10 },
  topicBorder: { borderTopWidth: 1, borderTopColor: colors.divider },
  ck: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  ckOn: { backgroundColor: colors.inkViolet },
  ckOff: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.radioBorder },
  fb: { borderRadius: radius.option, padding: spacing.s14, gap: spacing.sm },
  fbHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fbi: { flexDirection: 'row', gap: spacing.sm },
  fbText: { fontSize: 13, lineHeight: 19.5 },
});
