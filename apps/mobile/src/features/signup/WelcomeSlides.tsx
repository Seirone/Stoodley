import { StyleSheet, View } from 'react-native';

import { Card, Icon, IconBubble, Mascot, Text, type IconName } from '@/components';
import { colors, radius, type AccentName, spacing } from '@/theme';

import { FloatTag, IllustrationPanel } from './parts';

/** Slide 1: sources float around the mascot. */
export function SlideSources() {
  return (
    <IllustrationPanel>
      <View style={styles.center}>
        <Mascot size={140} />
      </View>
      <FloatTag label="Lecture 12.pdf" icon="file" accent="pink" position={{ left: 14, top: 30 }} />
      <FloatTag label="YouTube link" icon="youtube" accent="blue" position={{ right: 14, top: 76 }} />
      <FloatTag label="Lecture audio" icon="mic" accent="green" position={{ left: 22, top: 272 }} />
      <FloatTag label="30 flashcards" icon="sparkle" dark position={{ right: 18, top: 318 }} />
    </IllustrationPanel>
  );
}

const features: { icon: IconName; accent: AccentName; title: string; sub: string }[] = [
  { icon: 'cards', accent: 'pink', title: 'Flashcards', sub: 'Flip, mark, repeat' },
  { icon: 'check', accent: 'blue', title: 'Practice quiz', sub: 'With explanations' },
  { icon: 'headphones', accent: 'green', title: 'AI podcast', sub: 'Two hosts, your notes' },
  { icon: 'message-square', accent: 'amber', title: 'AI Tutor', sub: 'Ask when stuck' },
];

/** Slide 2: 2x2 grid of study modes with the mascot peeking in. */
export function SlideModes() {
  return (
    <IllustrationPanel style={styles.grid}>
      {features.map((f) => (
        <Card key={f.title} padding={14} radius={20} style={styles.gridCard}>
          <IconBubble icon={f.icon} accent={f.accent} size={38} />
          <Text variant="title" weight="800" style={styles.cardTitle}>
            {f.title}
          </Text>
          <Text variant="sm">{f.sub}</Text>
        </Card>
      ))}
      <View style={styles.peek} pointerEvents="none">
        <Mascot size={96} />
      </View>
    </IllustrationPanel>
  );
}

const plan = [
  { label: 'Flashcards · Glycolysis', done: true },
  { label: 'Quiz · Derivatives', done: true },
  { label: 'Written test · Krebs cycle', done: false },
];

/** Slide 3: sample countdown, today's plan and streak (illustrative, not live data). */
export function SlideCountdown() {
  return (
    <IllustrationPanel style={styles.stack}>
      <Card padding={16} radius={22} background={colors.inkViolet} borderColor={colors.inkViolet} flat style={styles.countdown}>
        <View style={{ gap: spacing.xxs }}>
          <Text variant="lbl" color={colors.onDarkSoft} style={styles.countdownLabel}>
            BIOLOGY 101 {'·'} FINAL
          </Text>
          <Text variant="stat" color={colors.white}>
            13 days
          </Text>
          <Text variant="chip" weight="500" color={colors.onDarkSoft}>
            Mon, Dec 14 {'·'} 9:00 AM
          </Text>
        </View>
        <Mascot size={78} />
      </Card>
      <Card padding={16} radius={22} style={{ gap: spacing.s10 }}>
        <View style={styles.planHeader}>
          <Text variant="title" weight="800">
            Today&apos;s plan
          </Text>
          <Text variant="sm">3 of 4 done</Text>
        </View>
        {plan.map((p) => (
          <View key={p.label} style={styles.planRow}>
            {p.done ? (
              <View style={styles.doneDot}>
                <Icon name="check" size={14} color={colors.white} />
              </View>
            ) : (
              <View style={styles.todoDot} />
            )}
            <Text variant="chip" weight={p.done ? '500' : '600'} color={p.done ? colors.body : colors.heading} style={p.done ? styles.struck : null}>
              {p.label}
            </Text>
          </View>
        ))}
      </Card>
      <View style={styles.streak}>
        <Icon name="flame" size={22} color={colors.flame} />
        <Text variant="title" weight="800">
          12-day study streak
        </Text>
      </View>
    </IllustrationPanel>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  grid: { padding: 22, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s14, alignContent: 'flex-start' },
  gridCard: { width: '47.5%', height: 161, gap: spacing.sm },
  cardTitle: { fontSize: 14 },
  peek: { position: 'absolute', right: -6, bottom: -10 },
  stack: { padding: 22, gap: spacing.md },
  countdown: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  countdownLabel: { letterSpacing: 0 },
  planHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s10 },
  doneDot: { width: 22, height: 22, borderRadius: radius.pill, backgroundColor: colors.inkViolet, alignItems: 'center', justifyContent: 'center' },
  todoDot: { width: 22, height: 22, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.checkBorder },
  struck: { textDecorationLine: 'line-through' },
  streak: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
});
