import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chips, IconBubble, Pill, Row, Screen, SectionHeader, T } from '@/components/ui';
import { DECKS } from '@/data/content';
import { useApp, useMe } from '@/store/app-store';
import { Colors, Fonts, Spacing, subjectColor } from '@/theme';

const LENGTHS = ['15 min', '25 min', '45 min'] as const;

export function StudentStudy() {
  const { actions } = useApp();
  const focusSessions = useMe().sessionCount;
  const decks = DECKS;
  const [length, setLength] = useState<(typeof LENGTHS)[number]>('25 min');
  const total = parseInt(length, 10) * 60;
  const [left, setLeft] = useState(total);
  const [running, setRunning] = useState(false);
  const [justFinished, setJustFinished] = useState(false);
  const leftRef = useRef(total);

  const setRemaining = (v: number) => {
    leftRef.current = v;
    setLeft(v);
  };

  const complete = useCallback(() => {
    leftRef.current = 0;
    setLeft(0);
    setRunning(false);
    setJustFinished(true);
    actions.logStudy(Math.round(total / 60)).catch((e) => console.warn(e));
  }, [actions, total]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const next = leftRef.current - 1;
      if (next <= 0) {
        clearInterval(id);
        complete();
      } else {
        leftRef.current = next;
        setLeft(next);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [running, complete]);

  const pick = (l: (typeof LENGTHS)[number]) => {
    setLength(l);
    setRunning(false);
    setRemaining(parseInt(l, 10) * 60);
    setJustFinished(false);
  };

  const reset = () => {
    setRunning(false);
    setRemaining(total);
    setJustFinished(false);
  };

  // Demo helper so the reward flow can be seen without waiting 25 minutes.
  const finishNow = complete;

  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const progress = 1 - left / total;

  return (
    <Screen>
      <T variant="display">Study</T>
      <T muted style={{ marginBottom: Spacing.lg }}>Focus timer, flashcards and quick quizzes.</T>

      <Card style={{ alignItems: 'center', gap: Spacing.lg, paddingVertical: Spacing.xl }}>
        <Chips options={LENGTHS} value={length} onChange={pick} />
        <View style={styles.ring}>
          <View style={[styles.ringFill, { height: `${progress * 100}%` }]} />
          <T style={styles.time}>{mm}:{ss}</T>
          <T variant="caption">{running ? 'Stay focused…' : justFinished ? 'Session complete! 🎉' : 'Ready when you are'}</T>
        </View>
        <Row gap={Spacing.sm}>
          <Button title={running ? 'Pause' : left < total && left > 0 ? 'Resume' : 'Start'} icon={running ? 'pause' : 'play'} onPress={() => (left === 0 ? reset() : setRunning((r) => !r))} />
          <Button title="Reset" icon="refresh" variant="ghost" onPress={reset} />
        </Row>
        {justFinished ? (
          <Pill text={`+${Math.round(total / 60) * 4} XP earned`} icon="star" color={Colors.warning} />
        ) : (
          <Button title="Demo: finish session now" variant="secondary" icon="flash" onPress={finishNow} style={{ paddingVertical: 8 }} />
        )}
        <T variant="caption">{focusSessions} focus sessions completed · 10 unlocks “Focus Pro”</T>
      </Card>

      <SectionHeader title="Flashcard decks" />
      <View style={{ gap: Spacing.sm }}>
        {decks.map((d) => {
          const c = subjectColor(d.subject);
          return (
            <Card key={d.id}>
              <Row gap={Spacing.md}>
                <IconBubble name="albums" color={c} size={44} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T variant="heading" style={{ fontSize: 16 }}>{d.title}</T>
                  <Row gap={6}>
                    <Pill text={d.subject} color={c} />
                    <T variant="caption">{d.cards.length} cards</T>
                  </Row>
                </View>
              </Row>
              <Row gap={Spacing.sm} style={{ marginTop: Spacing.md }}>
                <Button title="Flashcards" icon="layers" variant="secondary" style={{ flex: 1, paddingHorizontal: 8 }} onPress={() => router.push(`/flashcards/${d.id}`)} />
                <Button title="Quiz" icon="help-circle" variant="ghost" style={{ flex: 1, paddingHorizontal: 8 }} onPress={() => router.push(`/quiz/${d.id}`)} />
              </Row>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ring: {
    width: 200, height: 200, borderRadius: 100, borderWidth: 6, borderColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: Colors.primarySoft,
  },
  ringFill: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: Colors.primaryLight + '66' },
  time: { fontSize: 48, lineHeight: 58, fontWeight: '900', color: Colors.text, fontFamily: Fonts.rounded, fontVariant: ['tabular-nums'] },
});
