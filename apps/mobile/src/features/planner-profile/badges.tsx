import { BADGE_CATALOGUE, type BadgeDefinition, type BadgeKey } from '@stoodley/core';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon, Text, type IconName } from '@/components';
import { accents, colors, spacing } from '@/theme';

import { Sheet } from './Sheet';

const ICONS: Record<string, IconName> = {
  upload: 'upload',
  sparkles: 'sparkle',
  flame: 'flame',
  cards: 'cards',
  target: 'target',
  medal: 'award',
  moon: 'moon',
  sun: 'sun',
  mic: 'mic',
  'check-circle': 'check-circle',
  trophy: 'award',
};

const TONES: Record<string, { bg: string; fg: string }> = {
  streak_3: accents.amber,
  streak_7: accents.amber,
  streak_30: accents.amber,
  perfect_quiz: accents.green,
  quiz_ace: accents.green,
  exam_ready: accents.green,
  early_bird: accents.amber,
  lecture_recorder: accents.blue,
  goal_getter: accents.blue,
};

/** The four badges shown on the profile card (design 42), in design order. */
export const FEATURED_BADGES: readonly BadgeKey[] = ['streak_7', 'perfect_quiz', 'cards_1000', 'night_owl'];

export interface BadgeTileProps {
  def: BadgeDefinition;
  earned: boolean;
}

/** 52x52 badge tile with its label. Locked badges are dashed with a lock. */
export const BadgeTile = memo(function BadgeTile({ def, earned }: BadgeTileProps) {
  const tone = TONES[def.key] ?? accents.violet;
  return (
    <View style={styles.badge} accessibilityLabel={`${def.name}, ${earned ? 'earned' : 'locked'}`}>
      <View style={[styles.tile, earned ? { backgroundColor: tone.bg } : styles.tileLocked]}>
        <Icon name={earned ? (ICONS[def.icon] ?? 'award') : 'lock'} size={24} color={earned ? tone.fg : colors.placeholder} filled={earned && def.icon === 'flame'} />
      </View>
      <Text variant="sm" weight="700" align="center" numberOfLines={2} style={styles.badgeLabel}>
        {def.name}
      </Text>
    </View>
  );
});

interface BadgeRowProps {
  def: BadgeDefinition;
  earned: boolean;
}

const BadgeListRow = memo(function BadgeListRow({ def, earned }: BadgeRowProps) {
  const tone = TONES[def.key] ?? accents.violet;
  return (
    <View style={styles.listRow}>
      <View style={[styles.tile, earned ? { backgroundColor: tone.bg } : styles.tileLocked]}>
        <Icon name={earned ? (ICONS[def.icon] ?? 'award') : 'lock'} size={24} color={earned ? tone.fg : colors.placeholder} />
      </View>
      <View style={styles.listText}>
        <Text variant="p" weight="700" color={colors.text}>
          {def.name}
        </Text>
        <Text variant="sm">{def.description}</Text>
      </View>
    </View>
  );
});

export function BadgesSheet({ visible, onClose, earned }: { visible: boolean; onClose: () => void; earned: ReadonlySet<string> }) {
  return (
    <Sheet visible={visible} title={`Badges · ${earned.size} of ${BADGE_CATALOGUE.length}`} onClose={onClose}>
      {BADGE_CATALOGUE.map((def) => (
        <BadgeListRow key={def.key} def={def} earned={earned.has(def.key)} />
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  badgeLabel: { fontSize: 11, lineHeight: 15 },
  badge: { flex: 1, alignItems: 'center', gap: spacing.s6 },
  tile: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tileLocked: { backgroundColor: accents.violet.bg, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.radioBorder },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14, paddingVertical: spacing.s10 },
  listText: { flex: 1, gap: spacing.xxs },
});
