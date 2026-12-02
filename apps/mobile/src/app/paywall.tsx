import { listPlanLimits, type BillingPeriod } from '@stoodley/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, IconButton, Mascot, Pill, Screen, Text } from '@/components';
import { TERMS_URL } from '@/features/signup/data';
import { demoPlanLimits } from '@/features/signup/demo';
import { buildPlanRows } from '@/features/signup/plan-table';
import { useMutation } from '@/hooks/use-mutation';
import { useQuery } from '@/hooks/use-query';
import { PLAN_OFFERS, purchasePro, restorePurchases, type PlanOffer } from '@/lib/purchases';
import { colors, radius, spacing } from '@/theme';


function priceLine(offer: PlanOffer): string {
  const unit = offer.period === 'yearly' ? 'year' : 'month';
  return offer.priceString ? `${offer.priceString} / ${unit}` : `Billed per ${unit}`;
}

/**
 * 10 Paywall: Free vs Pro. A modal reachable from onboarding and from any gated action
 * (`router.push('/paywall?reason=podcasts')`). Prices come from the store once RevenueCat is wired (lib/purchases.ts).
 */
export default function Paywall() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string; reason?: string }>();
  const [period, setPeriod] = useState<BillingPeriod>('yearly');
  const [notice, setNotice] = useState<string | null>(null);

  const limits = useQuery(['plan-limits'], (c) => listPlanLimits(c), { demo: demoPlanLimits });
  const rows = buildPlanRows(limits.data ?? demoPlanLimits);

  const buy = useMutation(purchasePro);
  const restore = useMutation(restorePurchases);

  const close = () => {
    if (from === 'onboarding' || !router.canGoBack()) router.replace('/home');
    else router.back();
  };

  const outcome = (status: string) => {
    if (status === 'purchased') close();
    else if (status === 'unavailable') setNotice('Purchases are not available in this build yet. You can keep using Stoodley on Free.');
  };

  const onContinue = async () => {
    setNotice(null);
    const res = await buy.run(period);
    if (res.ok) outcome(res.value.status);
  };
  const onRestore = async () => {
    setNotice(null);
    const res = await restore.run();
    if (res.ok) outcome(res.value.status);
  };

  return (
    <Screen scroll background="paywall" gap={14}>
      <View style={styles.top}>
        <View style={styles.spacer} />
        <Pill label="STOODLEY PRO" tone="gold" style={styles.pro} />
        <IconButton icon="x" label="Close" onPress={close} />
      </View>
      <View style={styles.hero}>
        <Mascot size={92} />
        <Text variant="h1" align="center">
          Study without limits
        </Text>
        <Text variant="p" align="center">
          Unlimited uploads, podcasts and an always-on tutor.
        </Text>
      </View>
      <Card padding={0} style={styles.table}>
        <View style={styles.tableHead}>
          <View style={styles.col1} />
          <Text variant="field" weight="800" align="center" style={styles.col}>
            Free
          </Text>
          <Text variant="field" weight="800" align="center" color={colors.link} style={styles.col}>
            Pro
          </Text>
        </View>
        {rows.map((r) => (
          <View key={r.label} style={styles.row}>
            <Text variant="chip" weight="500" color={colors.text} style={styles.col1}>
              {r.label}
            </Text>
            <Text variant="chip" weight="500" align="center" color={colors.heading} style={styles.col} accessibilityLabel={r.freeNotIncluded ? 'Not included' : undefined}>
              {r.free}
            </Text>
            <Text variant="chip" weight="700" align="center" color={r.proIncluded ? colors.success : colors.heading} style={styles.col}>
              {r.pro}
            </Text>
          </View>
        ))}
      </Card>
      <View style={styles.plans}>
        {PLAN_OFFERS.map((offer) => {
          const selected = offer.period === period;
          return (
            <Pressable
              key={offer.period}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setPeriod(offer.period)}
              style={[styles.plan, selected ? styles.planOn : styles.planOff]}>
              {offer.period === 'yearly' ? (
                <View style={styles.badge}>
                  <Text variant="sm" weight="800" color={colors.white} style={styles.badgeText}>
                    BEST VALUE
                  </Text>
                </View>
              ) : null}
              <Text variant="title" weight="800">
                {offer.period === 'yearly' ? 'Yearly' : 'Monthly'}
              </Text>
              <Text variant="sm" weight="600">
                {priceLine(offer)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {notice ? (
        <Text variant="p" weight="600" align="center" color={colors.heading}>
          {notice}
        </Text>
      ) : null}
      {buy.error || restore.error ? (
        <Text variant="p" weight="600" align="center" color={colors.danger} accessibilityRole="alert">
          {buy.error ?? restore.error}
        </Text>
      ) : null}
      <Button label="Continue with Pro" loading={buy.loading} onPress={onContinue} />
      <View style={styles.links}>
        <Text variant="sm" weight="700" color={colors.link} accessibilityRole="link" onPress={close}>
          Stay on Free
        </Text>
        <Text variant="sm" weight="700" color={colors.link} accessibilityRole="link" onPress={onRestore}>
          Restore
        </Text>
        <Text variant="sm" weight="700" color={colors.link} accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)}>
          Terms
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  spacer: { width: 44, height: 44 },
  pro: { paddingHorizontal: spacing.md, paddingVertical: spacing.s6 },
  hero: { alignItems: 'center', gap: spacing.s6 },
  table: { paddingHorizontal: spacing.lg, paddingTop: spacing.s6, paddingBottom: spacing.xs },
  tableHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.s10 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.s10, borderTopWidth: 1, borderTopColor: colors.divider },
  col1: { flex: 1.6, fontSize: 13 },
  col: { flex: 1, fontSize: 13 },
  plans: { flexDirection: 'row', gap: spacing.s10, marginTop: spacing.xs },
  plan: { flex: 1, borderRadius: radius.option, paddingVertical: spacing.md, paddingHorizontal: spacing.s14, gap: spacing.xxs },
  planOn: { borderWidth: 2.5, borderColor: colors.inkViolet, backgroundColor: colors.surfaceTint },
  planOff: { borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.white },
  badge: { position: 'absolute', top: -11, left: 12, backgroundColor: colors.inkViolet, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  badgeText: { fontSize: 11, lineHeight: 14 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 18 },
});
