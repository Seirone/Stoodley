import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Empty, Pill, ProgressBar, Row, Screen, T } from '@/components/ui';
import { DECKS } from '@/data/content';
import { useApp } from '@/store/app-store';
import { Colors, Fonts, Radius, Spacing, subjectColor } from '@/theme';

export function Flashcards() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const { actions } = useApp();
  const deck = DECKS.find((d) => d.id === deckId);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);

  if (!deck) return <Screen inset={false}><Empty icon="alert-circle" text="Deck not found" /></Screen>;
  const color = subjectColor(deck.subject);
  const done = i >= deck.cards.length;

  const answer = (gotIt: boolean) => {
    if (gotIt) setKnown((k) => k + 1);
    setFlipped(false);
    if (i + 1 >= deck.cards.length) actions.reviewCards(deck.cards.length).catch((e) => console.warn(e));
    setI(i + 1);
  };

  if (done) {
    return (
      <Screen inset={false}>
        <Card style={{ alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xxl }}>
          <T style={{ fontSize: 56, lineHeight: 68 }}>🎉</T>
          <T variant="title">Deck complete!</T>
          <T muted>You knew {known} of {deck.cards.length} cards</T>
          <Pill text={`+${deck.cards.length * 5} XP`} icon="star" color={Colors.warning} />
          <Row gap={Spacing.sm} style={{ marginTop: Spacing.md }}>
            <Button title="Again" icon="refresh" variant="ghost" onPress={() => { setI(0); setKnown(0); }} />
            <Button title="Done" icon="checkmark" onPress={() => router.back()} />
          </Row>
        </Card>
      </Screen>
    );
  }

  const card = deck.cards[i];
  return (
    <Screen inset={false}>
      <Row style={{ justifyContent: 'space-between', marginBottom: Spacing.sm }}>
        <T variant="heading">{deck.title}</T>
        <T variant="label" muted>{i + 1} / {deck.cards.length}</T>
      </Row>
      <ProgressBar value={i / deck.cards.length} color={color} />

      <Pressable onPress={() => setFlipped((f) => !f)} accessibilityRole="button" accessibilityHint="Flips the card">
        <View style={[styles.card, { borderColor: color, backgroundColor: flipped ? color : Colors.card }]}>
          <T variant="caption" color={flipped ? '#ffffffcc' : Colors.textMuted}>{flipped ? 'ANSWER' : 'QUESTION'}</T>
          <T style={[styles.cardText, flipped && { color: '#fff' }]}>{flipped ? card.a : card.q}</T>
          <T variant="caption" color={flipped ? '#ffffffcc' : Colors.textMuted}>Tap to flip</T>
        </View>
      </Pressable>

      <Row gap={Spacing.sm}>
        <Button title="Still learning" icon="reload" variant="danger" style={{ flex: 1, paddingHorizontal: 8 }} onPress={() => answer(false)} />
        <Button title="Got it" icon="checkmark" style={{ flex: 1, paddingHorizontal: 8 }} onPress={() => answer(true)} />
      </Row>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 260, borderRadius: Radius.lg, borderWidth: 3, marginVertical: Spacing.xl,
    alignItems: 'center', justifyContent: 'space-between', padding: Spacing.xl,
  },
  cardText: { fontSize: 26, lineHeight: 34, fontWeight: '800', textAlign: 'center', color: Colors.text, fontFamily: Fonts.rounded },
});
