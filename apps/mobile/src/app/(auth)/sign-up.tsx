import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Screen, ScreenHeader, Text, TextField, Wordmark } from '@/components';
import { LinkText, OrDivider } from '@/features/signup/parts';
import { PRIVACY_URL, TERMS_URL } from '@/features/signup/data';
import { useAuth } from '@/hooks/use-auth';
import { useMutation } from '@/hooks/use-mutation';
import { colors, spacing } from '@/theme';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 05 Sign up: Apple, Google or email. */
export default function SignUp() {
  const router = useRouter();
  const auth = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const emailSignUp = useMutation(auth.signUp);
  const social = useMutation(auth.signInWithProvider);

  const errors = {
    name: fullName.trim() ? null : 'Enter your name.',
    email: EMAIL.test(email.trim()) ? null : 'Enter a valid email address.',
    password: password.length >= 6 ? null : 'Use at least 6 characters.',
  };

  const submit = async () => {
    setTouched(true);
    setNotice(null);
    if (errors.name || errors.email || errors.password) return;
    const result = await emailSignUp.run({ fullName, email, password });
    if (!result.ok) return;
    if (result.value.needsConfirmation) setNotice('Check your inbox to confirm your email, then log in.');
    else router.replace('/');
  };

  const continueWith = async (provider: 'apple' | 'google') => {
    const result = await social.run(provider);
    if (result.ok) router.replace('/');
  };

  const error = emailSignUp.error ?? social.error;

  return (
    <Screen scroll keyboard>
      <ScreenHeader back center={<Wordmark size={24} />} />
      <View>
        <Text variant="h1">Create your account</Text>
        <Text variant="p" style={{ marginTop: spacing.s6 }}>
          Free forever. Upgrade any time.
        </Text>
      </View>
      <Button label="Continue with Apple" variant="secondary" size="md" icon="apple" loading={social.loading} onPress={() => continueWith('apple')} />
      <Button label="Continue with Google" variant="secondary" size="md" icon="google" loading={social.loading} onPress={() => continueWith('google')} />
      <OrDivider label="or with email" />
      <TextField label="Full name" value={fullName} onChangeText={setFullName} autoCapitalize="words" autoComplete="name" textContentType="name" error={touched ? errors.name : null} returnKeyType="next" />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        error={touched ? errors.email : null}
        returnKeyType="next"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        error={touched ? errors.password : null}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      {error ? (
        <Text variant="p" weight="600" color={colors.danger} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {notice ? (
        <Text variant="p" weight="600" color={colors.success} accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}
      <Button label="Create account" loading={emailSignUp.loading} onPress={submit} style={{ marginTop: spacing.xs }} />
      <Text variant="p" align="center" style={{ fontSize: 13 }}>
        Already have an account? <LinkText onPress={() => router.replace('/sign-in')}>Log in</LinkText>
      </Text>
      <Text variant="sm" align="center">
        By continuing you agree to our <LinkText onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)}>Terms</LinkText> and{' '}
        <LinkText onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)}>Privacy Policy</LinkText>.
      </Text>
    </Screen>
  );
}
