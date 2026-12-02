import type { Profile, SettingsPatch } from '@stoodley/core';
import { memo, useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Chip, Icon, Screen, ScreenHeader, SegmentedControl, Text, TextField, Toggle } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { useMutation } from '@/hooks/use-mutation';
import { client } from '@/lib/client';
import { colors, spacing } from '@/theme';

import { saveSettings } from './actions';
import { timeLabel } from './format';
import { PickerSheet } from './Sheet';

/** Podcast voices. Core has no voice catalogue yet; keys match profiles.podcast_host*_voice. */
const VOICES = [
  { value: 'nova', label: 'Sam · warm' },
  { value: 'onyx', label: 'Jo · bright' },
  { value: 'alloy', label: 'Alex · calm' },
  { value: 'echo', label: 'Eli · steady' },
  { value: 'fable', label: 'Ria · lively' },
  { value: 'shimmer', label: 'Kai · clear' },
] as const;
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => ({ value: v, label: `${v}×` }));
const GOALS = [15, 30, 45, 60, 90, 120].map((v) => ({ value: v, label: v >= 60 && v % 60 === 0 ? `${v / 60} hr` : `${v} min` }));
const DIFFICULTIES = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
] as const;
const THEMES = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
] as const;
const TIMES = Array.from({ length: 19 }, (_, i) => {
  const t = `${String(i + 5).padStart(2, '0')}:00:00`;
  return { value: t, label: timeLabel(t) };
});

type Picker = 'time' | 'voice1' | 'voice2' | 'speed' | 'goal' | 'difficulty' | null;

const voiceLabel = (key: string) => VOICES.find((v) => v.value === key)?.label ?? key;
const goalLabel = (m: number) => GOALS.find((g) => g.value === m)?.label ?? `${m} min`;
const normTime = (t: string) => (t.length === 5 ? `${t}:00` : t);

function Label({ children }: { children: string }) {
  return (
    <Text variant="lbl" style={styles.label}>
      {children}
    </Text>
  );
}

interface RowProps {
  title: string;
  first?: boolean;
  children?: ReactNode;
  onPress?: () => void;
}

const Row = memo(function Row({ title, first, children, onPress }: RowProps) {
  const body = (
    <>
      <Text variant="p" weight="600" color={colors.text} style={styles.rowTitle}>
        {title}
      </Text>
      {children}
    </>
  );
  const style = [styles.row, first ? null : styles.rowBorder];
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={style}>
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
});

const ValueText = ({ children, chevron }: { children: string; chevron?: boolean }) => (
  <View style={styles.value}>
    <Text variant="p" weight="700" color={colors.link}>
      {children}
    </Text>
    {chevron ? <Icon name="chevron-right" size={16} color={colors.placeholder} /> : null}
  </View>
);

export function SettingsScreen() {
  const { profile, refreshProfile } = useAuth();
  const [local, setLocal] = useState<Partial<Profile>>({});
  const [picker, setPicker] = useState<Picker>(null);
  const save = useMutation(saveSettings);

  const p = { ...profile, ...local } as Partial<Profile>;
  const [school, setSchool] = useState<string | null>(null);
  const schoolValue = school ?? p.school ?? '';

  const update = useCallback(
    async (patch: SettingsPatch) => {
      const previous = Object.fromEntries(Object.keys(patch).map((k) => [k, (local as Record<string, unknown>)[k] ?? (profile as Record<string, unknown> | null)?.[k]]));
      setLocal((s) => ({ ...s, ...patch }));
      const res = await save.run(client, patch);
      if (res.ok) void refreshProfile();
      else setLocal((s) => ({ ...s, ...previous }));
    },
    [local, profile, save, refreshProfile],
  );

  const closePicker = useCallback(() => setPicker(null), []);
  const saveSchool = useCallback(() => {
    if (school === null) return;
    const next = school.trim();
    setSchool(null);
    if (next !== (p.school ?? '')) void update({ school: next });
  }, [school, p.school, update]);

  return (
    <Screen scroll keyboard gap={12}>
      <ScreenHeader back title="Settings" />

      <Label>Profile</Label>
      <TextField
        label="School"
        icon="school"
        value={schoolValue}
        onChangeText={setSchool}
        onBlur={saveSchool}
        onSubmitEditing={saveSchool}
        placeholder="Where do you study?"
        maxLength={120}
        autoCapitalize="words"
        returnKeyType="done"
      />

      <Label>Notifications</Label>
      <Card padding={0} style={styles.card}>
        <Row first title="Daily study reminder">
          <Toggle label="Daily study reminder" value={p.notify_daily_reminder ?? false} onValueChange={(v) => void update({ notify_daily_reminder: v })} />
        </Row>
        <Row title="Reminder time">
          <Chip label={timeLabel(p.daily_reminder_time ?? '18:00:00')} onPress={() => setPicker('time')} style={styles.smallChip} />
        </Row>
        <Row title="Exam countdown alerts">
          <Toggle label="Exam countdown alerts" value={p.notify_exam_countdown ?? false} onValueChange={(v) => void update({ notify_exam_countdown: v })} />
        </Row>
        <Row title="Streak at risk">
          <Toggle label="Streak at risk" value={p.notify_streak_at_risk ?? false} onValueChange={(v) => void update({ notify_streak_at_risk: v })} />
        </Row>
        <Row title="New study set ready">
          <Toggle label="New study set ready" value={p.notify_study_set_ready ?? false} onValueChange={(v) => void update({ notify_study_set_ready: v })} />
        </Row>
      </Card>

      <Label>Appearance</Label>
      <SegmentedControl variant="tabs" options={THEMES} value={p.theme ?? 'light'} onChange={(v) => void update({ theme: v })} />

      <Label>Podcast voices</Label>
      <Card padding={0} style={styles.card}>
        <Row first title="Host 1" onPress={() => setPicker('voice1')}>
          <ValueText chevron>{voiceLabel(p.podcast_host1_voice ?? 'nova')}</ValueText>
        </Row>
        <Row title="Host 2" onPress={() => setPicker('voice2')}>
          <ValueText chevron>{voiceLabel(p.podcast_host2_voice ?? 'onyx')}</ValueText>
        </Row>
        <Row title="Default speed">
          <Chip label={`${p.podcast_default_speed ?? 1}×`} onPress={() => setPicker('speed')} style={styles.smallChip} />
        </Row>
      </Card>

      <Label>Study</Label>
      <Card padding={0} style={styles.card}>
        <Row first title="Daily goal" onPress={() => setPicker('goal')}>
          <ValueText>{goalLabel(p.daily_goal_minutes ?? 30)}</ValueText>
        </Row>
        <Row title="Default difficulty" onPress={() => setPicker('difficulty')}>
          <ValueText>{DIFFICULTIES.find((d) => d.value === p.default_difficulty)?.label ?? 'Medium'}</ValueText>
        </Row>
      </Card>

      {save.error ? (
        <Text variant="sm" weight="600" color={colors.danger}>
          {save.error}
        </Text>
      ) : null}

      <PickerSheet visible={picker === 'time'} title="Reminder time" options={TIMES} value={normTime(p.daily_reminder_time ?? '18:00:00')} onSelect={(v) => void update({ daily_reminder_time: v })} onClose={closePicker} />
      <PickerSheet visible={picker === 'voice1'} title="Host 1 voice" options={VOICES} value={p.podcast_host1_voice} onSelect={(v) => void update({ podcast_host1_voice: v })} onClose={closePicker} />
      <PickerSheet visible={picker === 'voice2'} title="Host 2 voice" options={VOICES} value={p.podcast_host2_voice} onSelect={(v) => void update({ podcast_host2_voice: v })} onClose={closePicker} />
      <PickerSheet visible={picker === 'speed'} title="Default speed" options={SPEEDS} value={p.podcast_default_speed ?? 1} onSelect={(v) => void update({ podcast_default_speed: v })} onClose={closePicker} />
      <PickerSheet visible={picker === 'goal'} title="Daily goal" options={GOALS} value={p.daily_goal_minutes ?? 30} onSelect={(v) => void update({ daily_goal_minutes: v })} onClose={closePicker} />
      <PickerSheet visible={picker === 'difficulty'} title="Default difficulty" options={DIFFICULTIES} value={p.default_difficulty ?? 'medium'} onSelect={(v) => void update({ default_difficulty: v })} onClose={closePicker} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: spacing.xs },
  card: { paddingLeft: spacing.lg, paddingRight: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.md, minHeight: 54, gap: spacing.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.divider },
  rowTitle: { flex: 1 },
  value: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  smallChip: { height: 32 },
});
