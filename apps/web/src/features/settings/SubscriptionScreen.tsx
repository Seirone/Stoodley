'use client';

import { getEntitlement, getUsage, manageSubscriptionUrl, summarizeSubscription, type BillingPeriod, type Usage, type UsageMetric } from '@stoodley/core';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';

import { Button, ButtonLink, Card, ErrorState, LoadingState, Mascot } from '@/components';
import { useMutation } from '@/hooks/use-mutation';
import { useQuery } from '@/hooks/use-query';
import { apiFetch } from '@/lib/client';
import { DEMO_NOW, demoResolve, isDemo } from '@/lib/demo';
import { demoEntitlement } from '@/lib/demo-billing';

import { demoUsage } from './demo';
import { dateLabel, minutesLabel } from './format';

const STORE_NAMES: Record<string, string> = {
  app_store: 'App Store',
  play_store: 'Google Play',
  stripe: 'Card (web)',
  promotional: 'Promotional',
};

function countLabel(usage: Usage, key: UsageMetric): string {
  const m = usage.metrics[key];
  if (!m) return '0';
  const n = m.month_used ?? m.used;
  return m.limit === null ? `${n} · unlimited` : `${n} of ${m.limit}`;
}

function UsageRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-divider py-3 text-[14px] font-semibold text-text first:border-t-0">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

/** POST an /api/billing route and send the browser to the returned Stripe URL. */
async function goToBilling(path: string, body?: unknown): Promise<void> {
  if (isDemo) {
    await demoResolve(null, 300);
    throw new Error('Billing is not available in demo mode.');
  }
  const res = await apiFetch(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
  const { url } = (await res.json()) as { url?: string };
  if (!url) throw new Error('Billing is unavailable right now. Try again in a moment.');
  window.location.assign(url);
}

export function SubscriptionScreen() {
  const entitlement = useQuery(['entitlement'], async (c) => (await getEntitlement(c)) ?? null, { demo: demoEntitlement });
  const usage = useQuery(['usage'], (c) => getUsage(c), { demo: demoUsage });
  const checkout = useMutation((period: BillingPeriod) => goToBilling('/api/billing/checkout', { period }));
  const portal = useMutation(() => goToBilling('/api/billing/portal'));
  const [pending, setPending] = useState<BillingPeriod | null>(null);

  const summary = useMemo(() => (entitlement.data ? summarizeSubscription(entitlement.data, isDemo ? DEMO_NOW : new Date()) : null), [entitlement.data]);

  const back = (
    <Link href="/settings" className="inline-flex items-center gap-1.5 text-sm font-bold text-link">
      <ArrowLeft size={16} aria-hidden />
      Settings
    </Link>
  );
  const header = (
    <header className="flex flex-col gap-1">
      {back}
      <h1 className="text-h1 text-heading">Subscription</h1>
    </header>
  );

  if (entitlement.loading || usage.loading) {
    return (
      <div className="flex max-w-[720px] flex-col gap-5">
        {header}
        <LoadingState />
      </div>
    );
  }
  if (entitlement.error || usage.error) {
    return (
      <div className="flex max-w-[720px] flex-col gap-5">
        {header}
        <ErrorState message={(entitlement.error ?? usage.error) as string} onRetry={() => void Promise.all([entitlement.reload(), usage.reload()])} />
      </div>
    );
  }

  const isPro = summary?.isPro ?? false;
  const period = entitlement.data?.billing_period ?? usage.data?.billing_period ?? null;
  const store = summary?.store ?? entitlement.data?.store ?? null;
  const end = summary?.periodEnd ? dateLabel(summary.periodEnd) : null;
  const state = summary?.state ?? 'free';
  const manageUrl = manageSubscriptionUrl(store);
  const viaStripe = store === 'stripe';

  const planName = isPro ? `Stoodley Pro${period ? ` · ${period === 'yearly' ? 'Yearly' : 'Monthly'}` : ''}${summary?.isTrial ? ' (trial)' : ''}` : 'Stoodley Free';
  const planLine =
    state === 'grace'
      ? 'Payment failed. Update your payment method to keep Pro.'
      : isPro
        ? state === 'renews'
          ? `Renews ${end}`
          : `Pro until ${end}`
        : 'Unlock unlimited uploads, tutor messages, podcasts and lecture recording.';

  let actions: ReactNode = null;
  if (!isPro || state === 'expired') {
    actions = (
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary"
          loading={checkout.loading && pending === 'monthly'}
          disabled={checkout.loading}
          onClick={() => {
            setPending('monthly');
            void checkout.run('monthly');
          }}>
          Go Pro monthly
        </Button>
        <Button variant="secondary"
          loading={checkout.loading && pending === 'yearly'}
          disabled={checkout.loading}
          onClick={() => {
            setPending('yearly');
            void checkout.run('yearly');
          }}>
          Go Pro yearly
        </Button>
      </div>
    );
  } else if (viaStripe) {
    actions = (
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" loading={portal.loading} onClick={() => void portal.run()}>
          {state === 'grace' ? 'Fix payment' : 'Manage billing'}
        </Button>
      </div>
    );
  } else if (manageUrl) {
    actions = (
      <div className="flex flex-wrap items-center gap-3">
        <a href={manageUrl} target="_blank" rel="noreferrer" className="inline-flex h-[46px] items-center justify-center rounded-full bg-white px-5 text-[15px] font-bold text-heading hover:bg-surface-soft hover:text-heading">
          Manage in {STORE_NAMES[store ?? ''] ?? 'your store'}
        </a>
      </div>
    );
  }

  return (
    <div className="flex max-w-[720px] flex-col gap-5">
      {header}

      <Card className="flex flex-col gap-3 border-ink-violet bg-ink-violet p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lbl uppercase text-gold">Current plan</p>
            <p className="mt-1 text-[24px] leading-[29px] font-extrabold text-white">{planName}</p>
          </div>
          <Mascot size={64} />
        </div>
        <p className="text-p text-on-dark-soft">{planLine}</p>
        {actions}
      </Card>
      {(checkout.error || portal.error) && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {checkout.error ?? portal.error}
        </p>
      )}

      {usage.data && (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-lbl uppercase text-body">Usage this month</h2>
          <Card className="px-4 py-0">
            <UsageRow label="Uploads" value={countLabel(usage.data, 'uploads')} />
            <UsageRow label="Tutor messages" value={countLabel(usage.data, 'tutor_messages')} />
            <UsageRow label="Lecture recording" value={minutesLabel((usage.data.metrics.lecture_seconds?.month_used ?? 0) / 60)} />
            <UsageRow label="Podcasts generated" value={String(usage.data.metrics.podcasts?.month_used ?? 0)} />
          </Card>
        </section>
      )}

      <Card className="px-4 py-0">
        <UsageRow label="Payment method" value={store ? (STORE_NAMES[store] ?? store) : 'None'} />
      </Card>

      {isPro && state !== 'grace' && (
        <p className="text-center text-sm text-body">
          {end ? `You'll keep Pro until ${end}.` : null}{' '}
          {viaStripe ? 'Cancel or change your plan from Manage billing.' : manageUrl ? 'Cancel or change your plan in your store account.' : ''}
        </p>
      )}
      {!isPro && (
        <ButtonLink href="/settings" variant="ghost" className="self-start">
          Back to settings
        </ButtonLink>
      )}
    </div>
  );
}
