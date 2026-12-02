import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chips, Field, Screen, T } from '@/components/ui';
import { useApp, useAsyncAction } from '@/store/app-store';
import { Colors, Radius, Spacing } from '@/theme';

const MODES = ['Sign in', 'Create account'] as const;

export function Welcome() {
  const { configured, actions } = useApp();
  const { busy, error, exec, setError } = useAsyncAction();
  const [mode, setMode] = useState<(typeof MODES)[number]>('Sign in');
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmSent, setConfirmSent] = useState(false);

  const signingUp = mode === 'Create account';
  const canSubmit = email.includes('@') && password.length >= 6 && (!signingUp || name.trim().length > 0);

  const submit = () =>
    exec(async () => {
      if (signingUp) {
        const needsConfirm = await actions.signUp({ email, password, name, role: 'student', grade });
        if (needsConfirm) {
          setConfirmSent(true);
          setMode('Sign in');
        }
      } else {
        await actions.signIn(email, password);
      }
      // On success the root screen redirects to the right area automatically.
    });

  return (
    <Screen>
      <Image source={require('@/assets/images/logo.png')} style={styles.logo} contentFit="contain" accessibilityLabel="Stoodley" />
      <T variant="heading" muted style={{ textAlign: 'center', marginBottom: Spacing.xl }}>
        Study smarter, stress less.
      </T>

      {!configured ? (
        <Card tint={Colors.warningSoft} style={{ marginBottom: Spacing.lg }}>
          <T variant="label" color={Colors.warning}>Supabase isn’t connected yet</T>
          <T variant="caption" style={{ marginTop: 4 }}>
            The backend is set up in Phase 1. Until then you can browse the sign-in screen only.
          </T>
        </Card>
      ) : null}

      <View style={{ alignItems: 'center', marginBottom: Spacing.lg }}>
        <Chips options={MODES} value={mode} onChange={(m) => { setMode(m); setError(null); }} />
      </View>

      {confirmSent ? (
        <Card tint={Colors.successSoft} style={{ marginBottom: Spacing.lg }}>
          <T variant="label" color={Colors.success}>Check your email</T>
          <T variant="caption" style={{ marginTop: 4 }}>We sent you a confirmation link. Open it, then sign in here.</T>
        </Card>
      ) : null}

      {signingUp ? (
        <>
          <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
          <Field label="School or year (optional)" value={grade} onChangeText={setGrade} placeholder="e.g. University · Sophomore" />
        </>
      ) : null}

      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="you@example.com" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={signingUp ? 'new-password' : 'current-password'} placeholder="At least 6 characters" />

      {error ? <T color={Colors.danger} style={{ marginBottom: Spacing.md }}>{error}</T> : null}
      <Button
        title={busy ? 'Please wait…' : signingUp ? 'Create account' : 'Sign in'}
        icon={signingUp ? 'person-add' : 'log-in'}
        onPress={submit}
        disabled={!configured || !canSubmit || busy}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { width: '100%', aspectRatio: 3429 / 1410, marginTop: Spacing.xl, marginBottom: Spacing.sm },
  role: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md,
    borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.card,
  },
});
