import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, ErrorState, IconButton, LoadingState, Mascot, Screen, ScreenHeader, Text } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { colors, radius, spacing } from '@/theme';

import { loadDeck } from './actions';
import { demoDeck } from './demo';

type Order = 'shuffle' | 'term' | 'definition';
const ORDERS: readonly { key: Order; label: string }[] = [
  { key: 'shuffle', label: 'Shuffle' },
  { key: 'term', label: 'Term first' },
  { key: 'definition', label: 'Definition first' },
];

const PREVIEW_CARDS = 3;

function ago(iso: string | null): string {
  if (!iso) return 'Not studied yet';
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `Last studied ${mins}m ago`;
  if (mins < 60 * 24) return `Last studied ${Math.round(mins / 60)}h ago`;
  return `Last studied ${Math.round(mins / 1440)}d ago`;
}

function Legend({ color, count, label }: { color: string; count: number; label: string }) {
  return (
    <View style={styles.legend}>
      <View style={[styles.dotk, { backgroundColor: color }]} />
      <Text variant="sm">
        <Text variant="sm" weight="800" color={colors.text}>
          {count}
        </Text>
        {` ${label}`}
      </Text>
    </View>
  );
}

export function DeckScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order>('shuffle');
  const { data, loading, error, reload } = useQuery(['deck', deckId], (c) => loadDeck(c, deckId), { demo: demoDeck, enabled: !!deckId });

  const back = () => (router.canGoBack() ? router.back() : router.replace('/library'));
  const header = (
    <ScreenHeader
      back
      onBack={back}
      right={<IconButton icon="more-vertical" label="More options" onPress={() => Alert.alert('Deck options', 'Rename, delete and reset are coming soon.')} />}
    />
  );

  if (loading || !data) {
    return (
      <Screen>
        {header}
        {error ? <ErrorState message={error} onRetry={reload} /> : <LoadingState label="Loading deck" />}
      </Screen>
    );
  }

  const { set, cards, counts, courseName } = data;
  const total = cards.length;
  const unknown = counts.new + counts.learning;
  const study = (mode: 'all' | 'unknown') => router.push(`/deck/${set.id}/study?mode=${mode}&order=${order}` as never);
  const sub = [`${total} cards`, set.difficulty ? set.difficulty[0]!.toUpperCase() + set.difficulty.slice(1) : null].filter(Boolean).join(' · ');

  return (
    <Screen scroll gap={14}>
      {header}
      <View style={styles.stack}>
        <View style={styles.stackBack} />
        <View style={styles.stackFront}>
          <View style={styles.stackText}>
            <Text variant="sm" weight="700" color={colors.onDarkSoft}>
              {courseName}
            </Text>
            <Text variant="h1" color={colors.white} style={styles.deckTitle} numberOfLines={2}>
              {set.title}
            </Text>
            <Text variant="chip" color={colors.onDarkSoft}>
              {sub}
            </Text>
          </View>
          <Mascot size={80} />
        </View>
      </View>

      <Card style={styles.progress}>
        <View style={styles.between}>
          <Text variant="title" color={colors.text}>
            Your progress
          </Text>
          <Text variant="sm" weight="700">
            {ago(set.last_studied_at)}
          </Text>
        </View>
        <View style={styles.bar}>
          <View style={{ flex: counts.known, backgroundColor: colors.success }} />
          <View style={{ flex: counts.learning, backgroundColor: colors.flame }} />
          <View style={{ flex: counts.new, backgroundColor: colors.border }} />
        </View>
        <View style={styles.between}>
          <Legend color={colors.success} count={counts.known} label="known" />
          <Legend color={colors.flame} count={counts.learning} label="learning" />
          <Legend color={colors.border} count={counts.new} label="new" />
        </View>
      </Card>

      <View style={styles.buttons}>
        <Button size="md" label={`Study all ${total}`} fullWidth={false} style={styles.flex} disabled={total === 0} onPress={() => study('all')} />
        <Button size="md" variant="secondary" label={`Unknown only · ${unknown}`} fullWidth={false} style={styles.flex} disabled={unknown === 0} onPress={() => study('unknown')} />
      </View>

      <View style={styles.chips}>
        {ORDERS.map((o) => (
          <Chip key={o.key} label={o.label} selected={order === o.key} onPress={() => setOrder(o.key)} />
        ))}
      </View>

      <View style={styles.between}>
        <Text variant="lbl">Cards</Text>
        <Text variant="field" weight="700" color={colors.link} onPress={() => Alert.alert('Edit deck', 'The card editor is coming soon.')} accessibilityRole="link">
          Edit deck
        </Text>
      </View>
      {total === 0 ? (
        <Text variant="p">This deck has no cards yet.</Text>
      ) : (
        <Card padding={0} style={styles.cardList}>
          {cards.slice(0, PREVIEW_CARDS).map((c, i) => (
            <View key={c.id} style={[styles.fc, i > 0 ? styles.fcBorder : null]}>
              <Text variant="title" color={colors.text} style={styles.q}>
                {c.front}
              </Text>
              <Text variant="sm">{c.back}</Text>
            </View>
          ))}
          {total > PREVIEW_CARDS ? (
            <View style={[styles.fc, styles.fcBorder]}>
              <Text variant="sm" weight="700" color={colors.link}>
                {`+ ${total - PREVIEW_CARDS} more cards`}
              </Text>
            </View>
          ) : null}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { height: 150 },
  stackBack: { position: 'absolute', left: 34, right: 34, top: 0, height: 130, borderRadius: radius.card, backgroundColor: colors.lavender, transform: [{ rotate: '-4deg' }] },
  stackFront: { position: 'absolute', left: 22, right: 22, top: 8, height: 134, borderRadius: radius.card, backgroundColor: colors.inkViolet, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 },
  stackText: { flex: 1, gap: spacing.xxs },
  deckTitle: { fontSize: 24, lineHeight: 28, letterSpacing: 0 },
  progress: { gap: spacing.md },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { height: 12, borderRadius: 12, flexDirection: 'row', gap: 3, overflow: 'hidden', backgroundColor: colors.border },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.s6 },
  dotk: { width: 10, height: 10, borderRadius: 5 },
  buttons: { flexDirection: 'row', gap: spacing.s10 },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cardList: { paddingHorizontal: spacing.lg },
  fc: { gap: spacing.xs, paddingVertical: spacing.md },
  fcBorder: { borderTopWidth: 1, borderTopColor: colors.divider },
  q: { fontSize: 14 },
});
