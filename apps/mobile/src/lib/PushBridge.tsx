import { usePushSetup } from '@/hooks/use-push';

/** Renders nothing; sets up push registration and notification-tap routing. Place under <AuthProvider>. */
export function PushBridge() {
  usePushSetup();
  return null;
}
