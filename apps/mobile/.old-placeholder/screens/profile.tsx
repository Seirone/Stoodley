import { Switch, View } from 'react-native';

import { Avatar, Button, Card, IconBubble, IconName, Row, Screen, SectionHeader, T } from '@/components/ui';
import { badgesFor } from '@/data/content';
import type { Settings } from '@/data/types';
import { useApp } from '@/store/app-store';
import { Colors, Spacing } from '@/theme';

const SETTINGS: { key: keyof Settings; label: string; icon: IconName }[] = [
  { key: 'notifications', label: 'Push notifications', icon: 'notifications' },
  { key: 'dailyReminder', label: 'Daily study reminder', icon: 'alarm' },
  { key: 'sounds', label: 'Sounds & celebrations', icon: 'musical-notes' },
];

const ROLE_COLOR = { student: Colors.primary };
const ROLE_LABEL = { student: 'Student' };

export function Profile() {
  const { profile, session, students, tasks, actions } = useApp();
  if (!profile) return null;
  const role = profile.role;
  const me = students.find((s) => s.id === profile.id);
  const badges = badgesFor(me, tasks);
  const earned = badges.filter((b) => b.earned).length;

  const subtitle = [ROLE_LABEL[role], profile.grade].filter(Boolean).join(' · ');

  return (
    <Screen>
      <Card style={{ alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl }}>
        <Avatar name={profile.name} size={80} color={ROLE_COLOR[role]} />
        <T variant="title">{profile.name}</T>
        <T muted>{subtitle}</T>
        <T variant="caption">{session?.user.email}</T>
      </Card>

      {role === 'student' ? (
        <>
          <SectionHeader title={`Badges · ${earned}/${badges.length}`} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
            {badges.map((b) => (
              <Card key={b.id} style={{ width: '31.5%', alignItems: 'center', gap: 6, padding: Spacing.md, opacity: b.earned ? 1 : 0.5 }}>
                <IconBubble name={(b.earned ? b.icon : 'lock-closed') as IconName} color={b.earned ? Colors.warning : Colors.textMuted} size={44} />
                <T variant="label" style={{ textAlign: 'center' }}>{b.name}</T>
                <T variant="caption" style={{ textAlign: 'center', fontSize: 11 }}>{b.description}</T>
              </Card>
            ))}
          </View>
        </>
      ) : null}

      <SectionHeader title="Settings" />
      <Card style={{ paddingVertical: Spacing.xs }}>
        {SETTINGS.map((s, i) => (
          <Row key={s.key} gap={Spacing.md} style={{ paddingVertical: Spacing.sm, borderTopWidth: i ? 1 : 0, borderTopColor: Colors.border }}>
            <IconBubble name={s.icon} size={34} />
            <T style={{ flex: 1, fontWeight: '600' }}>{s.label}</T>
            <Switch
              value={profile.settings[s.key]}
              onValueChange={(v) => actions.setSetting(s.key, v).catch((e) => console.warn(e))}
              trackColor={{ true: Colors.primary, false: Colors.border }}
              thumbColor="#fff"
            />
          </Row>
        ))}
      </Card>

      <SectionHeader title="Sync" />
      <Card>
        <Row gap={Spacing.md}>
          <IconBubble name="cloud-done" color={Colors.success} size={40} />
          <View style={{ flex: 1 }}>
            <T variant="label">Synced across your devices</T>
            <T variant="caption">Sign in with the same account on any phone, tablet or browser. Changes show up live.</T>
          </View>
        </Row>
      </Card>

      <Button title="Sign out" icon="log-out" variant="ghost" onPress={actions.signOut} style={{ marginTop: Spacing.xl }} />
    </Screen>
  );
}
