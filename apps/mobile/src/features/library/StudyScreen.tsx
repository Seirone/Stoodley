import { getReviewQueue, type Flashcard } from '@stoodley/core';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorState, Icon, IconButton, LoadingState, Pill, ProgressBar, Screen, Text } from '@/components';
import { useQuery, invalidateQueries } from '@/hooks/use-query';
import { client } from '@/lib/client';
import { accents, colors, radius, shadow, spacing, withAlpha } from '@/theme';

import { RATING_KNOW_IT, RATING_STILL_LEARNING, rateCard } from './actions';
import { demoQueueAll, demoQueueUnknown } from './demo';

type Mode = 'all' | 'unknown';
type Order = 'shuffle' | 'term' | 'definition';

function shuffled<T>(items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

interface SessionProps {
  cards: Flashcard[];
  order: Order;
  onExit: () => void;
}

function Session({ cards, order, onExit }: SessionProps) {
  const [queue, setQueue] = useState<Flashcard[]>(() => (order === 'shuffle' ? shuffled(cards) : cards));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [learning, setLearning] = useState(0);
  const [known, setKnown] = useState(0);
  const busy = useRef(false);

  const total = queue.length;
  const card = queue[index];
  const definitionFirst = order === 'definition';

  const exit = useCallback(() => {
    invalidateQueries('deck');
    invalidateQueries('library');
    onExit();
  }, [onExit]);

  const rate = useCallback(
    async (rating: typeof RATING_KNOW_IT | typeof RATING_STILL_LEARNING) => {
      if (!card || busy.current) return;
      busy.current = true;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      if (rating === RATING_KNOW_IT) setKnown((n) => n + 1);
      else setLearning((n) => n + 1);
      setFlipped(false);
      setIndex((i) => i + 1);
      try {
        await rateCard(client, card, rating);
      } catch {
        // The review is retried by the next session; do not block the learner.
      } finally {
        busy.current = false;
      }
    },
    [card],
  );

  const reshuffle = useCallback(() => {
    setQueue((q) => [...q.slice(0, index), ...shuffled(q.slice(index))]);
    setFlipped(false);
  }, [index]);

  const toggle = useCallback(() => setFlipped((f) => !f), []);

  if (!card) {
    return (
      <Screen background="paywall" gap={18}>
        <EmptyState
          title="Deck complete"
          message={`${known} known, ${learning} still learning.`}
          actionLabel="Back to deck"
          onAction={exit}
        />
      </Screen>
    );
  }

  const prompt = definitionFirst ? card.back : card.front;
  const answer = definitionFirst ? card.front : card.back;

  return (
    <Screen background="paywall" gap={18}>
      <View style={styles.top}>
        <IconButton icon="x" label="Exit study" onPress={exit} />
        <Text variant="title" color={colors.text}>{`${index + 1} / ${total}`}</Text>
        <IconButton icon="shuffle" label="Shuffle" onPress={reshuffle} />
      </View>
      <ProgressBar value={(index + 1) / total} height={8} />
      <View style={styles.between}>
        <View style={styles.legend}>
          <View style={[styles.dot, { backgroundColor: colors.flame }]} />
          <Text variant="chip" weight="800" color={accents.amber.fg}>{`Still learning · ${learning}`}</Text>
        </View>
        <View style={styles.legend}>
          <Text variant="chip" weight="800" color={accents.green.deep}>{`Known · ${known}`}</Text>
          <View style={[styles.dot, { backgroundColor: colors.success }]} />
        </View>
      </View>

      <View style={styles.stack}>
        <View style={styles.stackBack} />
        <Pressable accessibilityRole="button" accessibilityLabel={flipped ? 'Flip to question' : 'Flip to answer'} onPress={toggle} style={styles.front}>
          <View style={styles.between}>
            <Pill label={flipped ? 'ANSWER' : 'QUESTION'} tone="violet" />
            <Text variant="sm">{flipped ? 'Tap to flip back' : 'Tap to flip'}</Text>
          </View>
          {flipped ? (
            <>
              <Text variant="p" weight="600" style={styles.prompt}>
                {prompt}
              </Text>
              <View style={styles.divider} />
              <Text variant="h1" color={colors.heading} style={styles.answer}>
                {answer}
              </Text>
              {card.explanation ? <Text variant="pLarge">{card.explanation}</Text> : null}
              <View style={styles.spacer} />
              {card.memory_tip ? (
                <View style={styles.tip}>
                  <Icon name="lightbulb" size={16} color={accents.amber.deep} />
                  <Text variant="sm" weight="600" color={accents.amber.deep} style={styles.tipText}>
                    {`Memory tip: "${card.memory_tip}"`}
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.questionWrap}>
              <Text variant="h1" color={colors.heading} style={styles.answer}>
                {prompt}
              </Text>
            </View>
          )}
        </Pressable>
      </View>

      {flipped ? (
        <View style={styles.rating}>
          <Button
            variant="secondary"
            icon="rotate-ccw"
            label="Still learning"
            fullWidth={false}
            style={[styles.rateBtn, styles.learningBtn]}
            onPress={() => void rate(RATING_STILL_LEARNING)}
          />
          <Button icon="check-circle" label="Know it" fullWidth={false} style={[styles.rateBtn, styles.knowBtn]} onPress={() => void rate(RATING_KNOW_IT)} />
        </View>
      ) : (
        <View style={styles.rating}>
          <Button label="Show answer" style={styles.rateBtn} onPress={toggle} />
        </View>
      )}
    </Screen>
  );
}

export function StudyScreen() {
  const { deckId, mode, order } = useLocalSearchParams<{ deckId: string; mode?: string; order?: string }>();
  const router = useRouter();
  const m: Mode = mode === 'unknown' ? 'unknown' : 'all';
  const o: Order = order === 'term' || order === 'definition' ? order : 'shuffle';
  // A fresh key per visit so a new session always reads the latest card states.
  const [session] = useState(() => String(Date.now()));
  const { data, loading, error, reload } = useQuery(['deckQueue', deckId, m, session], (c) => getReviewQueue(c, deckId, { mode: m }), {
    demo: m === 'unknown' ? demoQueueUnknown : demoQueueAll,
    enabled: !!deckId,
  });
  const exit = useCallback(() => (router.canGoBack() ? router.back() : router.replace(`/deck/${deckId}` as never)), [router, deckId]);

  if (loading || !data) {
    return (
      <Screen background="paywall">
        <View style={styles.top}>
          <IconButton icon="x" label="Exit study" onPress={exit} />
        </View>
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState label="Getting your cards" />}
      </Screen>
    );
  }
  if (data.length === 0) {
    return (
      <Screen background="paywall">
        <EmptyState title="Nothing to study" message="Every card in this deck is already known." actionLabel="Back to deck" onAction={exit} />
      </Screen>
    );
  }
  return <Session cards={data} order={o} onExit={exit} />;
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  stack: { flex: 1, marginBottom: spacing.s14 },
  stackBack: { position: 'absolute', left: 22, right: 22, top: 18, bottom: -14, borderRadius: radius.panel, backgroundColor: colors.white, opacity: 0.55 },
  front: { flex: 1, borderRadius: radius.panel, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.cardBorder, padding: 26, gap: spacing.s14, ...shadow.float },
  prompt: { fontSize: 14, margin: 0 },
  divider: { height: 1, backgroundColor: colors.divider },
  answer: { fontSize: 30, lineHeight: 36, letterSpacing: 0 },
  questionWrap: { flex: 1, justifyContent: 'center' },
  spacer: { flex: 1 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: accents.amber.bg, borderRadius: radius.md, paddingVertical: spacing.s10, paddingHorizontal: spacing.md },
  tipText: { flex: 1 },
  rating: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.s10 },
  rateBtn: { flex: 1, height: 60 },
  learningBtn: { backgroundColor: accents.amber.bg, borderColor: withAlpha(colors.flame, 0.4) },
  knowBtn: { backgroundColor: colors.success, borderColor: colors.success },
});
