import { getNotificationSettings, type NotificationSettings } from '@stoodley/core';
import { memo, useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, ErrorState, Screen, ScreenHeader, Skeleton, Text, Toggle } from '@/components';
import { useQuery } from '@/hooks/use-query';
import { friendlyError } from '@/lib/supabase';
import { colors, spacing } from '@/theme';

import { saveNotificationSetting } from './actions';
import { demoNotificationSettings } from './demo';

type ToggleKey = 'notify_daily_reminder' | 'notify_exam_countdown' | 'notify_streak_at_risk' | 'notify_study_set_ready';

const ROWS: readonly { key: ToggleKey; title: string; sub: string }[] = [
  { key: 'notify_study_set_ready', title: 'Study sets ready', sub: 'When flashcards, quizzes and notes finish building' },
  { key: 'notify_daily_reminder', title: 'Daily reminder', sub: 'A nudge to study at your usual time' },
  { key: 'notify_streak_at_risk', title: 'Streak at risk', sub: 'Before your streak runs out for the day' },
  { key: 'notify_exam_countdown', title: 'Exam countdown', sub: '7, 3 and 1 days before each exam' },
];

const SettingRow = memo(function SettingRow({ title, sub, value, onChange, last }: { title: string; sub: string; value: boolean; onChange: (v: boolean) => void; last: boolean }) {
  return (
    <View style={[styles.row, last ? null : styles.divider]}>
      <View style={styles.flex}>
        <Text variant="pLarge" weight="700" color={colors.text}>
          {title}
        </Text>
        <Text variant="sm">{sub}</Text>
      </View>
      <Toggle value={value} onValueChange={onChange} label={title} />
    </View>
  );
});

/**
 * Opened from the Home bell. Core has no query for a notification inbox (only the settings), so this screen is
 * the notification preferences: it is what the bell can honestly show today.
 */
export function NotificationsScreen() {
  const { data, loading, error, reload, setData } = useQuery(['notification-settings'], (c) => getNotificationSettings(c), { demo: demoNotificationSettings });
  const [saveError, setSaveError] = useState<string | null>(null);

  const change = useCallback(
    async (key: ToggleKey, value: boolean) => {
      if (!data) return;
      const previous: NotificationSettings = data;
      setData({ ...data, [key]: value });
      setSaveError(null);
      try {
        await saveNotificationSetting({ [key]: value });
      } catch (e) {
        setData(previous);
        setSaveError(friendlyError(e));
      }
    },
    [data, setData],
  );

  return (
    <Screen scroll>
      <ScreenHeader back title="Notifications" />
      {loading ? (
        <View style={styles.gap}>
          <Skeleton height={72} />
          <Skeleton height={72} />
          <Skeleton height={72} />
        </View>
      ) : error || !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <Text variant="p">Choose what Stoodley is allowed to ping you about.</Text>
          <Card padding={4}>
            {ROWS.map((r, i) => (
              <SettingRow key={r.key} title={r.title} sub={r.sub} value={data[r.key]} last={i === ROWS.length - 1} onChange={(v) => change(r.key, v)} />
            ))}
          </Card>
          {saveError ? (
            <Text variant="sm" weight="600" color={colors.danger} accessibilityRole="alert">
              {saveError}
            </Text>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.s14, paddingHorizontal: spacing.md },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
});
