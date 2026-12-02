import { z } from 'zod';

/** Zod schemas for user input the apps send. Limits mirror the CHECK constraints in the migrations. */

export const studyLevelSchema = z.enum(['high_school', 'college', 'grad_school', 'professional_cert', 'other']);
export const difficultySchema = z.enum(['easy', 'medium', 'hard']);
export const themeSchema = z.enum(['light', 'dark', 'system']);
export const goalSchema = z.enum(['ace_exams', 'keep_up_with_lectures', 'understand_tough_topics', 'daily_habit']);
export const podcastStyleSchema = z.enum(['casual_chat', 'deep_dive', 'exam_review']);
export const materialKindSchema = z.enum(['pdf', 'slides', 'doc', 'audio', 'video', 'image', 'text', 'recording']);
export const studySetKindSchema = z.enum(['notes', 'flashcards', 'quiz', 'written_test', 'lesson', 'podcast']);
export const pushPlatformSchema = z.enum(['ios', 'android', 'web']);

const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Expected HH:MM');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const voiceKey = z.string().regex(/^[a-z0-9_]{1,32}$/);

/* ---------- onboarding ---------- */
export const onboardingSchema = z.object({
  study_level: studyLevelSchema,
  subjects: z.array(z.string().trim().min(1).max(60)).max(30),
  goals: z.array(goalSchema).max(4),
  daily_goal_minutes: z.number().int().min(5).max(240),
  /** IANA name, e.g. "Asia/Manila". The server validates it. */
  timezone: z.string().min(1).max(64),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

/* ---------- courses and exams ---------- */
export const courseFormSchema = z.object({
  name: z.string().trim().min(1).max(80),
  code: z.string().trim().max(20).nullish(),
  instructor: z.string().trim().max(80).nullish(),
  /** Colour key into packages/tokens. */
  color: z.string().regex(/^[a-z][a-z0-9_]{0,23}$/).default('violet'),
  term: z.string().trim().max(40).nullish(),
});
export type CourseFormInput = z.input<typeof courseFormSchema>;
export type CourseForm = z.output<typeof courseFormSchema>;

export const courseUpdateSchema = courseFormSchema.partial();
export type CourseUpdateInput = z.input<typeof courseUpdateSchema>;

export const examFormSchema = z.object({
  id: z.uuid().optional(),
  course_id: z.uuid(),
  name: z.string().trim().min(1).max(80).default('Final exam'),
  starts_at: z.string().min(1), // ISO timestamp
  has_time: z.boolean().default(true),
  score_percent: z.number().min(0).max(100).nullish(),
  add_to_planner: z.boolean().default(true),
  countdown_reminders: z.boolean().default(true),
});
export type ExamFormInput = z.input<typeof examFormSchema>;

/* ---------- materials ---------- */
export const textMaterialSchema = z.object({
  course_id: z.uuid(),
  title: z.string().trim().min(1).max(200),
  text: z.string().trim().min(1).max(200000),
});
export type TextMaterialInput = z.infer<typeof textMaterialSchema>;

/** addLinkMaterial input. The URL itself is checked by classifyLink (links.ts). */
export const linkMaterialSchema = z.object({
  courseId: z.uuid(),
  url: z.string().trim().min(1).max(2048),
  /** Omit to use the YouTube title (filled in by the worker) or the file name of a direct link. */
  title: z.string().trim().min(1).max(200).optional(),
});
export type LinkMaterialInput = z.input<typeof linkMaterialSchema>;

export const bookmarkSchema = z.object({
  material_id: z.uuid(),
  at_seconds: z.number().min(0),
  label: z.string().trim().min(1).max(200).optional(),
});
export type BookmarkInput = z.infer<typeof bookmarkSchema>;

/* ---------- generation: settings per kind (docs/database.md section 2.4) ---------- */
const focusTopics = z.array(z.string().trim().min(1).max(80)).max(10).optional();

export const notesSettingsSchema = z.object({ focus_topics: focusTopics });
export const flashcardSettingsSchema = z.object({ count: z.number().int().min(5).max(100), focus_topics: focusTopics });
export const quizSettingsSchema = z.object({
  question_count: z.union([z.literal(10), z.literal(15), z.literal(20), z.literal(30)]),
  topics: focusTopics,
  timed: z.boolean(),
  seconds_per_question: z.number().int().min(10).max(300).optional(),
});
export const writtenTestSettingsSchema = z.object({
  question_count: z.number().int().min(1).max(20),
  topics: focusTopics,
  time_limit_minutes: z.number().int().min(1).max(240).optional(),
});
export const lessonSettingsSchema = z.object({ focus_topics: focusTopics });
export const podcastSettingsSchema = z.object({
  length_minutes: z.union([z.literal(5), z.literal(10), z.literal(20)]),
  style: podcastStyleSchema,
  focus_topics: focusTopics,
  host1_voice: voiceKey.optional(),
  host2_voice: voiceKey.optional(),
});

export type QuizSettings = z.infer<typeof quizSettingsSchema>;
export type PodcastSettings = z.infer<typeof podcastSettingsSchema>;

const outputBase = { title: z.string().trim().min(1).max(120).optional(), difficulty: difficultySchema.optional() };

export const generationOutputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('notes'), ...outputBase, settings: notesSettingsSchema.default({}) }),
  z.object({ kind: z.literal('flashcards'), ...outputBase, settings: flashcardSettingsSchema }),
  z.object({ kind: z.literal('quiz'), ...outputBase, settings: quizSettingsSchema }),
  z.object({ kind: z.literal('written_test'), ...outputBase, settings: writtenTestSettingsSchema }),
  z.object({ kind: z.literal('lesson'), ...outputBase, settings: lessonSettingsSchema.default({}) }),
  z.object({ kind: z.literal('podcast'), ...outputBase, settings: podcastSettingsSchema }),
]);
export type GenerationOutput = z.infer<typeof generationOutputSchema>;
export type GenerationOutputInput = z.input<typeof generationOutputSchema>;

export const generationRequestSchema = z.object({
  course_id: z.uuid(),
  material_ids: z.array(z.uuid()).min(1).max(20),
  outputs: z.array(generationOutputSchema).min(1).max(6),
});
export type GenerationRequest = z.infer<typeof generationRequestSchema>;
export type GenerationRequestInput = z.input<typeof generationRequestSchema>;

/* ---------- study content edits ---------- */
export const flashcardFormSchema = z.object({
  front: z.string().trim().min(1).max(1000),
  back: z.string().trim().min(1).max(2000),
  explanation: z.string().trim().max(2000).nullish(),
  memory_tip: z.string().trim().max(500).nullish(),
});
export type FlashcardFormInput = z.infer<typeof flashcardFormSchema>;

export const studySetTitleSchema = z.string().trim().min(1).max(120);

export const quizStartSchema = z.object({
  timed: z.boolean().default(false),
  time_limit_seconds: z.number().int().min(1).optional(),
});
export type QuizStartInput = z.input<typeof quizStartSchema>;

export const testAnswerTextSchema = z.string().max(10000);

/* ---------- tutor ---------- */
export const tutorMessageSchema = z.object({
  course_id: z.uuid(),
  content: z.string().trim().min(1).max(4000),
  thread_id: z.uuid().optional(),
});
export type TutorMessageInput = z.infer<typeof tutorMessageSchema>;

/* ---------- planner ---------- */
export const plannerSessionSchema = z.object({
  course_id: z.uuid(),
  day: isoDate,
  kind: studySetKindSchema,
  title: z.string().trim().min(1).max(120),
  duration_minutes: z.number().int().min(1).max(480),
  start_time: timeOfDay.nullish(),
  study_set_id: z.uuid().nullish(),
  exam_id: z.uuid().nullish(),
});
export type PlannerSessionInput = z.infer<typeof plannerSessionSchema>;
export const plannerSessionPatchSchema = plannerSessionSchema.omit({ exam_id: true }).partial();
export type PlannerSessionPatch = z.infer<typeof plannerSessionPatchSchema>;

/* ---------- settings ---------- */
export const settingsPatchSchema = z
  .object({
    full_name: z.string().trim().max(120).nullable(),
    /** 1..120 characters after trimming; '' or null clears it. */
    school: z
      .string()
      .trim()
      .max(120)
      .transform((s) => (s === '' ? null : s))
      .nullable(),
    study_level: studyLevelSchema.nullable(),
    subjects: z.array(z.string().trim().min(1).max(60)).max(30),
    goals: z.array(goalSchema).max(4),
    daily_goal_minutes: z.number().int().min(5).max(240),
    timezone: z.string().min(1).max(64),
    notify_daily_reminder: z.boolean(),
    daily_reminder_time: timeOfDay,
    notify_exam_countdown: z.boolean(),
    notify_streak_at_risk: z.boolean(),
    notify_study_set_ready: z.boolean(),
    theme: themeSchema,
    podcast_host1_voice: voiceKey,
    podcast_host2_voice: voiceKey,
    podcast_default_speed: z.number().min(0.5).max(2.5),
    default_difficulty: difficultySchema,
  })
  .partial();
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export const pushRegistrationSchema = z.object({
  token: z.string().min(10).max(4096),
  platform: pushPlatformSchema,
  device_name: z.string().max(100).optional(),
});
export type PushRegistration = z.infer<typeof pushRegistrationSchema>;
