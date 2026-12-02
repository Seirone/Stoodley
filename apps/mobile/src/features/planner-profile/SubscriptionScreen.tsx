import { getEntitlement, getUsage, summarizeSubscription, type Entitlement, type UsageMetric, type Usage } from '@stoodley/core';
import { useRouter } from 'expo-router';
import { memo, useMemo, type ReactNode } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, ErrorState, Icon, LoadingState, Mascot, Screen, ScreenHeader, Text, type IconName } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { useQuery } from '@/hooks/use-query';
import { DEMO_NOW, demoResolve, isDemo } from '@/lib/demo';
import { PLAN_OFFERS, restorePurchases } from '@/lib/purchases';
import { colors, spacing } from '@/theme';

import { demoEntitlement, demoUsage } from './demo';
import { dateLabel, minutesLabel } from './format';

const STORE_NAMES: Record<string, string> = {
  app_store: 'App Store',
  play_store: 'Google Play',
  stripe: 'Web',
  promotional: 'Promotional',
};

const MANAGE_URL = Platform.select({
  ios: 'https://apps.apple.com/account/subscriptions',
  default: 'https://play.google.com/store/account/subscriptions',
});

/** getEntitlement returns null before a first purchase; the helpers want a row. */
async function fetchEntitlement(client: Parameters<typeof getEntitlement>[0]): Promise<Entitlement | null> {
  return (await getEntitlement(client)) ?? null;
}

async function restore() {
  if (isDemo) return demoResolve({ status: 'unavailable' as const }, 300);
  return restorePurchases();
}

function metric(usage: Usage | undefined, key: UsageMetric) {
  return usage?.metrics[key];
}

interface ActionRowProps {
  icon: IconName;
  label: string;
  first?: boolean;
  value?: string;
  chevron?: boolean;
  onPress?: () => void;
}

const ActionRow = memo(function ActionRow({ icon, label, first, value, chevron = true, onPress }: ActionRowProps) {
  const body: ReactNode = (
    <>
      <View style={styles.rowIcon}>
        <Icon name={icon} size={19} color={colors.inkViolet} />
      </View>
      <Text variant="pLarge" weight="700" color={colors.text} style={styles.flex}>
        {label}
      </Text>
      {value ? <Text variant="sm">{value}</Text> : null}
      {chevron ? <Icon name="chevron-right" size={18} color={colors.placeholder} /> : null}
    </>
  );
  const style = [styles.actionRow, first ? null : styles.rowBorder];
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={style}>
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
});

const UsageRow = memo(function UsageRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.usageRow}>
      <Text variant="p" weight="600" color={colors.text} style={styles.usageText}>
        {label}
      </Text>
      <Text variant="p" weight="700" color={colors.text} style={styles.usageText}>
        {value}
      </Text>
    </View>
  );
});

function countLabel(m: ReturnType<typeof metric>): string {
  if (!m) return '0';
  const n = m.month_used ?? m.used;
  return m.limit === null ? `${n} · unlimited` : `${n} of ${m.limit}`;
}

export function SubscriptionScreen() {
  const router = useRouter();
  const entitlement = useQuery('entitlement', fetchEntitlement, { demo: demoEntitlement });
  const usage = useQuery('usage', (c) => getUsage(c), { demo: demoUsage });
  const restoring = useMutation(restore);

  const summary = useMemo(() => (entitlement.data ? summarizeSubscription(entitlement.data, isDemo ? DEMO_NOW : new Date()) : null), [entitlement.data]);
  const isPro = summary?.isPro ?? false;
  const period = entitlement.data?.billing_period ?? usage.data?.billing_period ?? null;
  const offer = PLAN_OFFERS.find((o) => o.period === period);
  const priceText = offer?.priceString ? `${offer.priceString} / ${period === 'yearly' ? 'year' : 'month'}` : `Billed per ${period === 'yearly' ? 'year' : 'month'}`;
  const store = summary?.store ?? entitlement.data?.store ?? null;
  const end = summary?.periodEnd ? dateLabel(summary.periodEnd) : null;

  const openManage = () => void Linking.openURL(MANAGE_URL);
  const onRestore = async () => {
    const res = await restoring.run();
    if (!res.ok) return;
    Alert.alert('Restore purchases', res.value.status === 'purchased' ? 'Your purchase was restored.' : 'No purchases could be restored right now.');
  };

  const planLine = !summary ? '' : summary.state === 'renews' ? `Renews ${end} · ${priceText}` : summary.state === 'grace' ? 'Payment failed. Update your payment method to keep Pro.' : `Pro until ${end}`;
  const caption = summary?.state === 'renews' ? `You'll keep Pro until ${end}.` : summary?.state === 'ends' ? `You'll keep Pro until ${end}.` : null;

  return (
    <Screen scroll gap={14}>
      <ScreenHeader back title="Subscription" />

      {entitlement.loading || usage.loading ? (
        <LoadingState />
      ) : entitlement.error || usage.error ? (
        <ErrorState message={entitlement.error ?? usage.error} onRetry={() => void Promise.all([entitlement.reload(), usage.reload()])} />
      ) : !isPro ? (
        <Card background={colors.inkViolet} borderColor={colors.inkViolet} style={styles.plan}>
          <View style={styles.planTop}>
            <View style={styles.flex}>
              <Text variant="lbl" color={colors.gold}>
                Current plan
              </Text>
              <Text variant="h1" color={colors.white} style={styles.planName}>
                Stoodley Free
              </Text>
            </View>
            <Mascot size={64} />
          </View>
          <Text variant="p" color={colors.onDarkSoft}>
            {summary?.state === 'grace' ? planLine : 'Unlock unlimited uploads, tutor messages, podcasts and lecture recording.'}
          </Text>
          <Button label={summary?.state === 'grace' ? 'Fix payment' : 'See Pro plans'} variant="gold" onPress={() => (summary?.state === 'grace' ? openManage() : router.push('/paywall'))} />
        </Card>
      ) : (
        <Card background={colors.inkViolet} borderColor={colors.inkViolet} style={styles.plan}>
          <View style={styles.planTop}>
            <View style={styles.flex}>
              <Text variant="lbl" color={colors.gold}>
                Current plan
              </Text>
              <Text variant="h1" color={colors.white} style={styles.planName}>
                {`Stoodley Pro${period ? ` · ${period === 'yearly' ? 'Yearly' : 'Monthly'}` : ''}${summary?.isTrial ? ' (trial)' : ''}`}
              </Text>
            </View>
            <Mascot size={64} />
          </View>
          <Text variant="sm" color={colors.onDarkSoft}>
            {planLine}
          </Text>
        </Card>
      )}

      {usage.data ? (
        <>
          <Text variant="lbl">Usage this month</Text>
          <Card style={styles.usage}>
            <UsageRow label="Uploads" value={countLabel(metric(usage.data, 'uploads'))} />
            <UsageRow label="Tutor messages" value={countLabel(metric(usage.data, 'tutor_messages'))} />
            <UsageRow label="Lecture recording" value={minutesLabel((metric(usage.data, 'lecture_seconds')?.month_used ?? 0) / 60)} />
            <UsageRow label="Podcasts generated" value={String(metric(usage.data, 'podcasts')?.month_used ?? 0)} />
          </Card>
        </>
      ) : null}

      <Card padding={0} style={styles.actions}>
        <ActionRow first icon="maximize-2" label="Change plan" onPress={() => router.push('/paywall')} />
        <ActionRow icon="credit-card" label="Payment method" value={store ? (STORE_NAMES[store] ?? store) : undefined} chevron={false} />
        <ActionRow icon="rotate-ccw" label="Restore purchases" onPress={() => void onRestore()} />
        <ActionRow icon="file-text" label="Billing history" onPress={openManage} />
      </Card>

      {isPro ? (
        <>
          <Button label="Cancel subscription" variant="danger" onPress={openManage} />
          {caption ? (
            <Text variant="sm" align="center">
              {caption}
            </Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  plan: { gap: spacing.md },
  planTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  planName: { fontSize: 24, lineHeight: 29, letterSpacing: 0 },
  usage: { gap: spacing.md },
  usageText: { fontSize: 14, lineHeight: 18 },
  usageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actions: { paddingLeft: spacing.lg, paddingRight: spacing.lg },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s14, paddingVertical: 13 },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.divider },
  rowIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.tile, alignItems: 'center', justifyContent: 'center' },
});
