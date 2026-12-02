/**
 * Demo mode. EXPO_PUBLIC_DEMO=1, or Supabase not configured, makes every screen use local fixtures so the app
 * renders without a backend. Auth is simulated in memory (see hooks/use-auth) and route guards are off, so any
 * route can be opened directly.
 *
 * Convention for feature builders:
 *   - put fixtures in src/features/<group-key>/demo.ts (typed with @stoodley/core types);
 *   - pass them to `useQuery(key, fetcher, { demo: fixtures })`; never branch on isDemo inside components;
 *   - mutations: `if (isDemo) return demoResolve(fakeResult)` inside the action function (see demoResolve).
 */
import type { Profile } from '@stoodley/core';
import { isSupabaseConfigured } from './supabase';

export const isDemo: boolean = process.env.EXPO_PUBLIC_DEMO === '1' || !isSupabaseConfigured;

/** Resolve a fixture after a short delay so loading states are exercised. */
export function demoResolve<T>(value: T, ms = 250): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

/** Fixed "today" for fixtures so screenshots are stable: Tuesday, 1 December 2026. */
export const DEMO_NOW = new Date('2026-12-01T09:00:00');

export const DEMO_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'maya.reyes@university.edu',
  full_name: 'Maya Reyes',
} as const;

/** The demo learner's profile row (onboarded). */
export const demoProfile: Profile = {
  id: DEMO_USER.id,
  full_name: DEMO_USER.full_name,
  avatar_url: null,
  avatar_path: null,
  study_level: 'college',
  school: 'Westbrook University',
  subjects: ['Biology', 'Calculus', 'Psychology', 'World History'],
  goals: ['ace_exams', 'keep_up_with_lectures'],
  daily_goal_minutes: 30,
  onboarded_at: '2026-11-01T09:00:00.000Z',
  timezone: 'Asia/Manila',
  notify_daily_reminder: true,
  daily_reminder_time: '18:00:00',
  notify_exam_countdown: true,
  notify_streak_at_risk: true,
  notify_study_set_ready: true,
  theme: 'light',
  podcast_host1_voice: 'nova',
  podcast_host2_voice: 'onyx',
  podcast_default_speed: 1,
  default_difficulty: 'medium',
  created_at: '2026-11-01T09:00:00.000Z',
  updated_at: '2026-11-01T09:00:00.000Z',
  quiet_hours_start: '22:00:00',
  quiet_hours_end: '07:00:00',
};
