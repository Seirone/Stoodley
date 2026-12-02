import { registerPushToken, unregisterPushToken } from '@stoodley/core';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { client } from '@/lib/client';
import { isDemo } from '@/lib/demo';

/**
 * Push registration. Everything here is best effort: a failure never blocks sign-in or sign-out.
 * Skipped in demo mode, on web, on simulators, and when no EAS projectId is configured.
 */

let currentToken: string | null = null;
let warned = false;

function warnOnce(message: string) {
  if (__DEV__ && !warned) {
    warned = true;
    console.warn(`[push] ${message}`);
  }
}

/** The EAS project id the Expo push token is issued for (app.json extra.eas.projectId). */
function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

export function pushSupported(): boolean {
  return !isDemo && Platform.OS !== 'web' && Device.isDevice;
}

/**
 * Asks for permission (never re-prompts after a denial), gets the Expo push token and registers it.
 * Returns the token, or null when push is unavailable.
 */
export async function registerForPush(): Promise<string | null> {
  if (isDemo || Platform.OS === 'web') return null;
  try {
    const id = projectId();
    if (!id || !Device.isDevice) {
      warnOnce(!id ? 'No EAS projectId (set extra.eas.projectId in app.json): push registration skipped.' : 'Not a physical device: push registration skipped.');
      return null;
    }
    const Notifications = await import('expo-notifications');
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Default', importance: Notifications.AndroidImportance.DEFAULT });
    }
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return null;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
    currentToken = token;
    await registerPushToken(client, {
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      device_name: Device.deviceName?.trim().slice(0, 100) || undefined,
    });
    return token;
  } catch (e) {
    // token_in_use (token belongs to another account on this device) and network errors are non-fatal
    if (__DEV__) console.warn('[push] registration failed', e);
    return null;
  }
}

/** Removes this device's token from the server. Call before signing out. Never throws. */
export async function unregisterForPush(): Promise<void> {
  if (isDemo || Platform.OS === 'web' || !currentToken) return;
  const token = currentToken;
  currentToken = null;
  try {
    await unregisterPushToken(client, token);
  } catch (e) {
    if (__DEV__) console.warn('[push] unregister failed', e);
  }
}
