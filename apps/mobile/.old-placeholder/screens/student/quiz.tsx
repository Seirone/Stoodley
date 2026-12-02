import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Empty, Ionicons, Pill, ProgressBar, Row, Screen, T } from '@/components/ui';
import { DECKS } from '@/data/content';
import type { Deck } from '@/data/types';
import { useApp, useMe } from '@/store/app-store';
import { Colors, Fonts, Radius, Spacing, subjectColor } from '@/theme';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildQuestions(deck: Deck) {
  const allAnswers = [...new Set(deck.cards.map((c) => c.a))];
  return shuffle(deck.cards).map((c) => ({
    q: c.q,
    correct: c.a,
    options: shuffle([c.a, ...shuffle(allAnswers.filter((a) => a !== c.a)).slice(0, 3)]),
  }));
}

export function Quiz() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { actions } = useApp();
  const me = useMe();
  const deck = DECKS.find((d) => d.id === deckId);
  const [round, setRound] = useState(0);
  const questions = useMemo(() => (deck ? buildQuestions(deck) : []), [deck, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  if (!deck) return <Screen inset={false}><Empty icon="alert-circle" text="Deck not found" /></Screen>;
  const color = subjectColor(deck.subject);

  if (i >= questions.length) {
    const perfect = score === questions.length;
    const hadBadge = me.perfectQuiz;
    return (
      <Screen inset={false}>
        <Card style={{ alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xxl }}>
          <T style={{ fontSize: 56, lineHeight: 68 }}>{perfect ? '🏆' : score >= questions.length / 2 ? '🌟' : '💪'}</T>
          <T variant="title">{score} / {questions.length}</T>
          <T muted>{perfect ? 'Perfect score!' : 'Nice effort! Try again to beat your score.'}</T>
          {perfect && !hadBadge ? <Pill text="Badge unlocked: Quiz Whiz" icon="trophy" color={Colors.warning} /> : null}
          <Row gap={Spacing.sm} style={{ marginTop: Spacing.md }}>
            <Button title="Retry" icon="refresh" variant="ghost" onPress={() => { setRound((r) => r + 1); setI(0); setScore(0); setPicked(null); }} />
            <Button title="Done" icon="checkmark" onPress={() => { if (perfect && !hadBadge) actions.perfectQuiz().catch((e) => console.warn(e)); router.back(); }} />
          </Row>
        </Card>
      </Screen>
    );
  }

  const q = questions[i];
  const choose = (opt: string) => {
    if (picked) return;
    setPicked(opt);
    if (opt === q.correct) setScore((s) => s + 1);
  };

  return (
    <Screen inset={false}>
      <Row style={{ justifyContent: 'space-between', marginBottom: Spacing.sm }}>
        <T variant="heading">{deck.title}</T>
        <T variant="label" muted>Question {i + 1} of {questions.length}</T>
      </Row>
      <ProgressBar value={i / questions.length} color={color} />
      <T style={styles.question}>{q.q}</T>

      <View style={{ gap: Spacing.sm }}>
        {q.options.map((opt) => {
          const isCorrect = picked && opt === q.correct;
          const isWrong = picked === opt && opt !== q.correct;
          return (
            <Pressable
              key={opt}
              onPress={() => choose(opt)}
              style={[
                styles.option,
                isCorrect && { borderColor: Colors.success, backgroundColor: Colors.successSoft },
                isWrong && { borderColor: Colors.danger, backgroundColor: Colors.dangerSoft },
              ]}>
              <T variant="heading" style={{ flex: 1, fontSize: 16 }}>{opt}</T>
              {isCorrect ? <Ionicons name="checkmark-circle" size={22} color={Colors.success} /> : null}
              {isWrong ? <Ionicons name="close-circle" size={22} color={Colors.danger} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Button
        title={i + 1 === questions.length ? 'See results' : 'Next'}
        icon="arrow-forward"
        disabled={!picked}
        style={{ marginTop: Spacing.xl }}
        onPress={() => { setPicked(null); setI(i + 1); }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  question: { fontSize: 24, lineHeight: 31, fontWeight: '800', color: Colors.text, fontFamily: Fonts.rounded, marginVertical: Spacing.xl },
  option: {
    flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, borderRadius: Radius.md,
    borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.card,
  },
});
