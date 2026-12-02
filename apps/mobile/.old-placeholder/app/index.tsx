import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { Button, T } from '@/components/ui';
import { Welcome } from '@/screens/welcome';
import { useApp } from '@/store/app-store';
import { Colors, Spacing } from '@/theme';

export default function WelcomeRoute() {
  const { ready, session, role, actions, reload } = useApp();

  if (!ready) {
    return (
      <View style={centered}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }
  if (role) return <Redirect href={`/${role}`} />;
  if (session) {
    // Signed in but the profile row couldn't be loaded (e.g. schema not installed yet).
    return (
      <View style={[centered, { padding: Spacing.xl, gap: Spacing.md }]}>
        <T variant="heading" style={{ textAlign: 'center' }}>We couldn’t load your profile</T>
        <T muted style={{ textAlign: 'center' }}>Check that supabase/schema.sql has been run, then try again.</T>
        <Button title="Try again" icon="refresh" onPress={reload} />
        <Button title="Sign out" variant="ghost" onPress={actions.signOut} />
      </View>
    );
  }
  return <Welcome />;
}

const centered = { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background } as const;
