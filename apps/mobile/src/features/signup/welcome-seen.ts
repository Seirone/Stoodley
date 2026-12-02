import { isDemo } from '@/lib/demo';

const KEY = 'stoodley.welcomeSeen';

/** Remembered on this device once the welcome slides were shown, so returning users go straight to sign in. */
export function markWelcomeSeen(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // storage unavailable: harmless
  }
}

export function welcomeSeen(): boolean {
  if (isDemo) return false;
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
