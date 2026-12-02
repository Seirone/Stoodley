import type { OnboardingInput } from '@stoodley/core';

import type { IconName } from '@/components';

type StudyLevel = OnboardingInput['study_level'];
type Goal = OnboardingInput['goals'][number];

export const STUDY_LEVELS: readonly { value: StudyLevel; label: string; icon: IconName }[] = [
  { value: 'high_school', label: 'High school', icon: 'school' },
  { value: 'college', label: 'College / University', icon: 'graduation-cap' },
  { value: 'grad_school', label: 'Graduate school', icon: 'message-square' },
  { value: 'professional_cert', label: 'Professional certification', icon: 'award' },
  { value: 'other', label: 'Something else', icon: 'alert-circle' },
];

export const SUBJECT_SUGGESTIONS = [
  'Biology',
  'Calculus',
  'Chemistry',
  'Physics',
  'Psychology',
  'World History',
  'Economics',
  'Computer Science',
  'Statistics',
  'Literature',
  'Nursing',
  'Spanish',
  'Philosophy',
  'Accounting',
  'Law',
] as const;

export const GOALS: readonly { value: Goal; label: string; icon: IconName }[] = [
  { value: 'ace_exams', label: 'Ace my upcoming exams', icon: 'target' },
  { value: 'keep_up_with_lectures', label: 'Keep up with lectures', icon: 'mic' },
  { value: 'understand_tough_topics', label: 'Understand tough topics', icon: 'lightbulb' },
  { value: 'daily_habit', label: 'Build a daily study habit', icon: 'flame' },
];

export const DAILY_MINUTES = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '1 hr' },
] as const;

export const TERMS_URL = 'https://stoodley.app/terms';
export const PRIVACY_URL = 'https://stoodley.app/privacy';
