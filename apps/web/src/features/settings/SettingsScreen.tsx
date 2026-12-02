'use client';

import type { Profile, SettingsPatch } from '@stoodley/core';
import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { Button, ButtonLink, Card, ErrorState, LoadingState, SegmentedControl, TextField, Toggle } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { useMutation } from '@/hooks/use-mutation';
import { client } from '@/lib/client';

import { saveSettings } from './actions';
import { timeLabel } from './format';

/** Podcast voices. Core has no voice catalogue yet; keys match profiles.podcast_host*_voice. */
const VOICES = [
  { value: 'nova', label: 'Sam · warm' },
  { value: 'onyx', label: 'Jo · bright' },
  { value: 'alloy', label: 'Alex · calm' },
  { value: 'echo', label: 'Eli · steady' },
  { value: 'fable', label: 'Ria · lively' },
  { value: 'shimmer', label: 'Kai · clear' },
];
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => ({ value: String(v), label: `${v}×` }));
const GOALS = [15, 30, 45, 60, 90, 120].map((v) => ({ value: String(v), label: v >= 60 && v % 60 === 0 ? `${v / 60} hr` : `${v} min` }));
const DIFFICULTIES = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];
const THEMES = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
] as const;
const TIMES = Array.from({ length: 19 }, (_, i) => {
  const t = `${String(i + 5).padStart(2, '0')}:00:00`;
  return { value: t, label: timeLabel(t) };
});

const normTime = (t: string) => (t.length === 5 ? `${t}:00` : t);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-lbl uppercase text-body">{title}</h2>
      {children}
    </section>
  );
}

function Row({ title, children, htmlFor }: { title: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex min-h-[54px] items-center justify-between gap-3 border-t border-divider py-3 first:border-t-0">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="flex-1 text-p font-semibold text-text">
          {title}
        </label>
      ) : (
        <span className="flex-1 text-p font-semibold text-text">{title}</span>
      )}
      {children}
    </div>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <Row title={label} htmlFor={id}>
      <span className="relative inline-flex h-10 items-center rounded-full border-[1.5px] border-border bg-white pr-8 pl-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-purple">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="cursor-pointer appearance-none bg-transparent pr-1 text-[15px] font-bold text-link outline-none">
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-3 text-placeholder" />
      </span>
    </Row>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row title={label}>
      <Toggle label={label} checked={checked} onChange={onChange} />
    </Row>
  );
}

const SCHOOL_MAX = 120;

/** School name: saved on blur or Enter when it changed; empty clears it. */
function SchoolField({ value, onSave }: { value: string; onSave: (school: string | null) => Promise<void> }) {
  const [text, setText] = useState(value);
  const commit = () => {
    const next = text.trim().slice(0, SCHOOL_MAX);
    setText(next);
    if (next !== value.trim()) void onSave(next === '' ? null : next);
  };
  return (
    <TextField
      label="School"
      hint="Shown under your name in the sidebar."
      value={text}
      maxLength={SCHOOL_MAX}
      placeholder="e.g. State University"
      autoComplete="organization"
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function SettingsScreen() {
  const { status, profile, error, retry, refreshProfile, signOut } = useAuth();
  const [local, setLocal] = useState<Partial<Profile>>({});
  const save = useMutation(saveSettings);
  const [signingOut, setSigningOut] = useState(false);

  if (status === 'loading') return <LoadingState />;
  if (status === 'error' || !profile) return <ErrorState message={error ?? 'Could not load your settings.'} onRetry={retry} />;

  const p: Profile = { ...profile, ...local };

  async function update(patch: SettingsPatch) {
    const previous = Object.fromEntries(Object.keys(patch).map((k) => [k, (p as unknown as Record<string, unknown>)[k]]));
    setLocal((s) => ({ ...s, ...patch }) as Partial<Profile>);
    const res = await save.run(client, patch);
    if (res.ok) void refreshProfile();
    else setLocal((s) => ({ ...s, ...previous }) as Partial<Profile>);
  }

  return (
    <div className="flex max-w-[720px] flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 text-heading">Settings</h1>
        <p className="text-p text-body">Reminders, voices and study defaults. Changes save as you make them.</p>
      </header>

      <Section title="Profile">
        <Card className="p-4">
          <SchoolField value={p.school ?? ''} onSave={(school) => update({ school })} />
        </Card>
      </Section>

      <Section title="Notifications">
        <Card className="px-4 py-0">
          <ToggleRow label="Daily study reminder" checked={p.notify_daily_reminder} onChange={(v) => void update({ notify_daily_reminder: v })} />
          <Select label="Reminder time" value={normTime(p.daily_reminder_time ?? '18:00:00')} options={TIMES} onChange={(v) => void update({ daily_reminder_time: v })} />
          <ToggleRow label="Exam countdown alerts" checked={p.notify_exam_countdown} onChange={(v) => void update({ notify_exam_countdown: v })} />
          <ToggleRow label="Streak at risk" checked={p.notify_streak_at_risk} onChange={(v) => void update({ notify_streak_at_risk: v })} />
          <ToggleRow label="New study set ready" checked={p.notify_study_set_ready} onChange={(v) => void update({ notify_study_set_ready: v })} />
        </Card>
      </Section>

      <Section title="Appearance">
        <SegmentedControl variant="tabs" label="Theme" options={THEMES} value={p.theme} onChange={(v) => void update({ theme: v })} />
        <p className="text-sm text-body">Stoodley on the web is light only for now. Your choice is saved for the mobile app.</p>
      </Section>

      <Section title="Podcast voices">
        <Card className="px-4 py-0">
          <Select label="Host 1" value={p.podcast_host1_voice} options={VOICES} onChange={(v) => void update({ podcast_host1_voice: v })} />
          <Select label="Host 2" value={p.podcast_host2_voice} options={VOICES} onChange={(v) => void update({ podcast_host2_voice: v })} />
          <Select label="Default speed" value={String(p.podcast_default_speed)} options={SPEEDS} onChange={(v) => void update({ podcast_default_speed: Number(v) })} />
        </Card>
      </Section>

      <Section title="Study">
        <Card className="px-4 py-0">
          <Select label="Daily goal" value={String(p.daily_goal_minutes)} options={GOALS} onChange={(v) => void update({ daily_goal_minutes: Number(v) })} />
          <Select label="Default difficulty" value={p.default_difficulty} options={DIFFICULTIES} onChange={(v) => void update({ default_difficulty: v as Profile['default_difficulty'] })} />
        </Card>
      </Section>

      <Section title="Account">
        <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-p font-semibold text-text">{p.full_name ?? 'Your account'}</p>
            <p className="text-sm text-body">Manage your plan and billing on the subscription page.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/settings/subscription" variant="secondary" size="sm">
              Subscription
            </ButtonLink>
            <Button
              variant="danger"
              size="sm"
              loading={signingOut}
              onClick={() => {
                setSigningOut(true);
                void signOut().finally(() => setSigningOut(false));
              }}>
              Sign out
            </Button>
          </div>
        </Card>
      </Section>

      {save.error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {save.error}
        </p>
      )}
    </div>
  );
}
