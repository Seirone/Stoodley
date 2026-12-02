import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/hooks/use-auth';
import { fontAssets } from '@/lib/fonts';
import { PushBridge } from '@/lib/PushBridge';
import { isDemo } from '@/lib/demo';
import { colors } from '@/theme';

void SplashScreen.preventAutoHideAsync();

/**
 * Route map (see docs in apps/mobile/src/app):
 *   index            splash, then routes by auth status
 *   (auth)/          welcome, sign-up, sign-in               signed out only
 *   onboarding/      level, subjects, goals                  signed in, not onboarded
 *   paywall          modal, reachable from anywhere
 *   (app)/           everything else                         signed in and onboarded
 * In demo mode (EXPO_PUBLIC_DEMO=1 or Supabase not configured) the guards are off so every route opens.
 */
function RootStack() {
  const { status } = useAuth();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }}>
      <Stack.Screen name="index" options={{ animation: 'fade' }} />
      <Stack.Screen name="paywall" options={{ presentation: 'modal' }} />
      <Stack.Protected guard={isDemo || status === 'signedOut'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={isDemo || status === 'needsOnboarding'}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={isDemo || status === 'ready'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const ready = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <PushBridge />
          <RootStack />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
