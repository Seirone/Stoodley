import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Mascot, Screen, Text, TextField } from '@/components';
import { LinkText, OrDivider } from '@/features/signup/parts';
import { useAuth } from '@/hooks/use-auth';
import { useMutation } from '@/hooks/use-mutation';
import { colors, spacing } from '@/theme';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 06 Log in. */
export default function SignIn() {
  const router = useRouter();
  const auth = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const login = useMutation(auth.signIn);
  const social = useMutation(auth.signInWithProvider);
  const reset = useMutation(auth.resetPassword);

  const submit = async () => {
    setNotice(null);
    if (!EMAIL.test(email.trim()) || !password) {
      setNotice('Enter your email and password.');
      return;
    }
    const res = await login.run({ email, password });
    if (res.ok) router.replace('/');
  };

  const forgot = async () => {
    if (!EMAIL.test(email.trim())) {
      setNotice('Enter your email above, then tap Forgot password.');
      return;
    }
    const res = await reset.run(email);
    if (res.ok) setNotice('Password reset link sent. Check your inbox.');
  };

  const continueWith = async (provider: 'apple' | 'google') => {
    const result = await social.run(provider);
    if (result.ok) router.replace('/');
  };

  const error = login.error ?? social.error ?? reset.error;
  const message = error ?? notice;

  return (
    <Screen scroll keyboard contentStyle={styles.content}>
      <View style={styles.hero}>
        <Mascot size={120} />
      </View>
      <View>
        <Text variant="h1" align="center">
          Welcome back!
        </Text>
        <Text variant="p" align="center" style={{ marginTop: spacing.s6 }}>
          Your streak missed you. Let&apos;s keep it going.
        </Text>
      </View>
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
      />
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" returnKeyType="done" onSubmitEditing={submit} />
      <View style={styles.forgot}>
        <LinkText onPress={forgot}>Forgot password?</LinkText>
      </View>
      {message ? (
        <Text variant="p" weight="600" color={error ? colors.danger : colors.success} accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
      <Button label="Log in" loading={login.loading} onPress={submit} />
      <OrDivider label="or" />
      <View style={styles.social}>
        <Button label="Apple" variant="secondary" size="md" fullWidth={false} style={styles.socialButton} onPress={() => continueWith('apple')} />
        <Button label="Google" variant="secondary" size="md" fullWidth={false} style={styles.socialButton} onPress={() => continueWith('google')} />
      </View>
      <View style={styles.spacer} />
      <Text variant="p" align="center" style={{ fontSize: 13 }}>
        New to Stoodley? <LinkText onPress={() => router.replace('/sign-up')}>Create an account</LinkText>
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
  hero: { alignItems: 'center', paddingTop: spacing.xl },
  forgot: { alignItems: 'flex-end' },
  social: { flexDirection: 'row', gap: spacing.md },
  socialButton: { flex: 1 },
  spacer: { flex: 1 },
});
