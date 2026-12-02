import type { OnboardingInput } from '@stoodley/core';
import { useSyncExternalStore } from 'react';

/** Answers collected over the three onboarding questions, kept in memory until "Build my plan". */
export interface OnboardingDraft {
  studyLevel: OnboardingInput['study_level'] | null;
  subjects: string[];
  goals: OnboardingInput['goals'];
  dailyMinutes: number;
}

const initial: OnboardingDraft = { studyLevel: null, subjects: [], goals: [], dailyMinutes: 30 };

let draft: OnboardingDraft = initial;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateDraft(patch: Partial<OnboardingDraft>): void {
  draft = { ...draft, ...patch };
  listeners.forEach((l) => l());
}

export function resetDraft(): void {
  draft = initial;
  listeners.forEach((l) => l());
}

export function getDraft(): OnboardingDraft {
  return draft;
}

export function useOnboardingDraft(): OnboardingDraft {
  return useSyncExternalStore(subscribe, getDraft, getDraft);
}

/** Draft to the payload of core completeOnboarding. Requires a study level (question 1). */
export function draftToInput(d: OnboardingDraft): OnboardingInput {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return {
    study_level: d.studyLevel ?? 'other',
    subjects: d.subjects,
    goals: d.goals,
    daily_goal_minutes: d.dailyMinutes,
    timezone,
  };
}
