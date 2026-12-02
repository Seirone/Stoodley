import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/hooks/use-auth';
import { isDemo } from '@/lib/demo';
import { resolveNotificationUrl } from '@/lib/notification-route';
import { registerForPush } from '@/lib/push';

/**
 * Mount once under <AuthProvider>. While signed in and onboarded it registers this device for push on each launch
 * and opens the screen a tapped notification points at (including the tap that cold-started the app).
 */
export function usePushSetup(): void {
  const { status } = useAuth();
  const router = useRouter();
  const ready = status === 'ready';
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (isDemo || Platform.OS === 'web' || !ready) return;
    void registerForPush();
  }, [ready]);

  useEffect(() => {
    if (isDemo || Platform.OS === 'web' || !ready) return;
    let active = true;
    let remove: (() => void) | undefined;

    const open = async (response: { notification: { request: { identifier: string; content: { data?: Record<string, unknown> } } } } | null) => {
      if (!response) return;
      const { identifier, content } = response.notification.request;
      if (handled.current === identifier) return;
      handled.current = identifier;
      const url = typeof content.data?.url === 'string' ? content.data.url : null;
      const route = await resolveNotificationUrl(url);
      if (active) router.push(route as never);
    };

    void import('expo-notifications').then(async (Notifications) => {
      if (!active) return;
      // Show pushes that arrive while the app is open.
      Notifications.setNotificationHandler({
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
      });
      const sub = Notifications.addNotificationResponseReceivedListener((r) => void open(r));
      remove = () => sub.remove();
      void open(await Notifications.getLastNotificationResponseAsync());
    });

    return () => {
      active = false;
      remove?.();
    };
  }, [ready, router]);
}
