import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorState, PageDots, Screen, Text, Wordmark } from '@/components';
import { useAuth } from '@/hooks/use-auth';
import { Sparkle } from '@/features/signup/parts';
import { welcomeSeen } from '@/features/signup/welcome-seen';
import { colors } from '@/theme';

const SPLASH_MS = 1600;
let introDone = false;

/**
 * Splash and traffic cop: shows the brand for 1.6 s on first launch, then routes by auth status.
 * Route guards send users back here when their status changes, so this screen decides where they land.
 */
export default function Splash() {
  const router = useRouter();
  const { status, error, retry } = useAuth();
  const [minElapsed, setMinElapsed] = useState(introDone);

  useEffect(() => {
    if (introDone) return;
    const t = setTimeout(() => {
      introDone = true;
      setMinElapsed(true);
    }, SPLASH_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!minElapsed) return;
    if (status === 'signedOut') router.replace(welcomeSeen() ? '/sign-in' : '/welcome');
    else if (status === 'needsOnboarding') router.replace('/onboarding/level');
    else if (status === 'ready') router.replace('/home');
  }, [minElapsed, status, router]);

  if (status === 'error') {
    return (
      <Screen background="splash">
        <ErrorState message={error} onRetry={retry} />
        <Button label="Reload" variant="secondary" onPress={retry} />
      </Screen>
    );
  }

  return (
    <Screen background="splash" padded={false}>
      <View style={[styles.sparkle, { left: 62, top: 210 }]}>
        <Sparkle size={26} fill={colors.sparkle} />
      </View>
      <View style={[styles.sparkle, { right: 52, top: 250 }]}>
        <Sparkle size={40} fill={colors.gold} outlined />
      </View>
      <View style={[styles.sparkle, { right: 96, top: 520 }]}>
        <Sparkle size={22} fill={colors.sparkle} />
      </View>
      <View style={styles.center}>
        <Wordmark size={66} />
        <Text variant="pLarge" weight="600" color={colors.tagline} style={styles.tagline}>
          Study smarter, stress less.
        </Text>
      </View>
      <View style={styles.dots}>
        <PageDots count={3} active={0} gap={8} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sparkle: { position: 'absolute' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 18 },
  tagline: { fontSize: 17 },
  dots: { position: 'absolute', bottom: 70, left: 0, right: 0 },
});
