import { avatarSignedUrl, BADGE_CATALOGUE, badgeDefinition, getProgress, getUsage, type BadgeDefinition } from '@stoodley/core';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, ErrorState, Icon, IconButton, LoadingState, Pill, Screen, ScreenHeader, Text, type IconName } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { useQuery } from '@/hooks/use-query';
import { accents, colors, shadow, spacing } from '@/theme';

import { BadgesSheet, BadgeTile, FEATURED_BADGES } from './badges';
import { demoProgress, demoUsage } from './demo';

const LEVELS: Record<string, string> = {
  high_school: 'High school',
  college: 'University',
  grad_school: 'Grad school',
  professional_cert: 'Professional',
  other: 'Learner',
};

function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const StatTile = memo(function StatTile({ value, label, tint }: { value: string; label: string; tint?: string }) {
  return (
    <Card padding={12} radius={20} flat style={styles.stat}>
      <Text variant="stat" color={tint} style={styles.statValue}>
        {value}
      </Text>
      <Text variant="sm">{label}</Text>
    </Card>
  );
});

const MenuRow = memo(function MenuRow({ icon, label, first, onPress }: { icon: IconName; label: string; first?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.menuRow, first ? null : styles.menuBorder]}>
      <View style={styles.menuIcon}>
        <Icon name={icon} size={19} color={colors.inkViolet} />
      </View>
      <Text variant="pLarge" weight="700" color={colors.text} style={styles.flex}>
        {label}
      </Text>
      <Icon name="chevron-right" size={18} color={colors.placeholder} />
    </Pressable>
  );
});

export function ProfileScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const [allBadges, setAllBadges] = useState(false);

  const progress = useQuery(['progress', 'profile'], (c) => getProgress(c, { days: 366 }), { demo: demoProgress });
  const usage = useQuery('usage', (c) => getUsage(c), { demo: demoUsage });
  const avatarPath = profile?.avatar_path ?? null;
  const avatar = useQuery(['avatar', avatarPath ?? ''], (c) => avatarSignedUrl(c, avatarPath ?? ''), { demo: '', enabled: !!avatarPath });

  const earned = useMemo(() => new Set((progress.data?.badges ?? []).map((b) => b.badge)), [progress.data]);
  const featured = useMemo(() => FEATURED_BADGES.map((k) => badgeDefinition(k)).filter((d): d is BadgeDefinition => !!d), []);
  const total = progress.data?.total_minutes ?? 0;
  const isPro = usage.data?.plan === 'pro';
  const name = profile?.full_name?.trim() || 'Stoodley learner';
  const sub = [profile?.study_level ? LEVELS[profile.study_level] : null, ...(profile?.subjects ?? []).slice(0, 1)].filter(Boolean).join(' · ');
  const school = profile?.school?.trim() || null;

  return (
    <Screen scroll tabs gap={14} onRefresh={() => void progress.refresh()} refreshing={progress.refreshing}>
      <ScreenHeader title="Profile" right={<IconButton icon="settings" label="Settings" onPress={() => router.push('/profile/settings')} />} />

      <View style={styles.identity}>
        <View style={styles.avatar}>
          {avatar.data ? (
            <Image source={{ uri: avatar.data }} style={styles.avatarImage} contentFit="cover" accessibilityLabel={`${name} profile photo`} />
          ) : (
            <Text variant="stat" color={colors.inkViolet} style={styles.initials}>
              {initials(profile?.full_name)}
            </Text>
          )}
        </View>
        <Text variant="h2" weight="700" align="center" style={styles.name}>
          {name}
        </Text>
        {sub ? (
          <Text variant="sm" align="center">
            {sub}
          </Text>
        ) : null}
        {school ? (
          <Text variant="sm" align="center" weight="600" color={colors.link}>
            {school}
          </Text>
        ) : null}
        {isPro ? <Pill label="STOODLEY PRO" tone="gold" style={styles.pro} /> : null}
      </View>

      {progress.loading ? (
        <LoadingState />
      ) : progress.error || !progress.data ? (
        <ErrorState message={progress.error} onRetry={progress.reload} />
      ) : (
        <>
          <View style={styles.statGrid}>
            <StatTile value={`${progress.data.current_streak} ${progress.data.current_streak === 1 ? 'day' : 'days'}`} label="Study streak" tint={accents.amber.fg} />
            <StatTile value={`${Math.round(total / 60)} h`} label="Total study time" />
            <StatTile value={progress.data.cards_mastered.toLocaleString('en-US')} label="Cards mastered" />
            <StatTile value={progress.data.quiz_avg === null ? '–' : `${Math.round(progress.data.quiz_avg)}%`} label="Avg quiz score" />
          </View>

          <Card padding={14} style={styles.badgesCard}>
            <View style={styles.badgesHead}>
              <Text variant="title">Badges</Text>
              <Text variant="field" weight="700" color={colors.link} onPress={() => setAllBadges(true)} accessibilityRole="link">
                {`All ${BADGE_CATALOGUE.length}`}
              </Text>
            </View>
            <View style={styles.badgeRow}>
              {featured.map((d) => (
                <BadgeTile key={d.key} def={d} earned={earned.has(d.key)} />
              ))}
            </View>
          </Card>
        </>
      )}

      <Card padding={0}>
        <View style={styles.menuCard}>
          <MenuRow first icon="star" label="Subscription" onPress={() => router.push('/profile/subscription')} />
          <MenuRow icon="help-circle" label="Help & legal" onPress={() => router.push('/profile/help')} />
        </View>
      </Card>
      <Pressable accessibilityRole="button" onPress={() => router.push('/progress')} style={styles.progressLink}>
        <Icon name="trending-up" size={18} color={colors.link} />
        <Text variant="field" weight="700" color={colors.link}>
          See full progress
        </Text>
      </Pressable>

      <BadgesSheet visible={allBadges} onClose={() => setAllBadges(false)} earned={earned} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  identity: { alignItems: 'center', gap: spacing.sm },
  avatar: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.tile,
    borderWidth: 4,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadow.float,
  },
  avatarImage: { width: '100%', height: '100%' },
  initials: { fontSize: 36, lineHeight: 40 },
  name: { fontSize: 20, lineHeight: 26 },
  pro: { paddingHorizontal: spacing.md, paddingVertical: 5, alignSelf: 'center' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s10 },
  stat: { width: '48%', flexGrow: 1, gap: spacing.xxs },
  statValue: { fontSize: 22, lineHeight: 25 },
  badgesCard: { gap: spacing.s10 },
  badgesHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badgeRow: { flexDirection: 'row', gap: spacing.s6 },
  menuCard: { paddingLeft: spacing.lg, paddingRight: spacing.lg },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14, paddingVertical: 13 },
  menuBorder: { borderTopWidth: 1, borderTopColor: colors.divider },
  menuIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.tile, alignItems: 'center', justifyContent: 'center' },
  progressLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
});
