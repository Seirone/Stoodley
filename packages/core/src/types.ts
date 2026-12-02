import type { Database, Json, Tables, TablesInsert, TablesUpdate } from './database.types';

/** Row aliases */
export type Profile = Tables<'profiles'>;
export type Entitlement = Tables<'entitlements'>;
export type PlanLimit = Tables<'plan_limits'>;
export type UsageCounter = Tables<'usage_counters'>;
export type PushToken = Tables<'push_tokens'>;
export type Course = Tables<'courses'>;
export type Exam = Tables<'exams'>;
export type Topic = Tables<'topics'>;
export type Material = Tables<'materials'>;
export type MaterialBookmark = Tables<'material_bookmarks'>;
export type StudySet = Tables<'study_sets'>;
export type Flashcard = Tables<'flashcards'>;
export type CardReview = Tables<'card_reviews'>;
export type QuizAttempt = Tables<'quiz_attempts'>;
export type QuizAnswer = Tables<'quiz_answers'>;
export type TestAttempt = Tables<'test_attempts'>;
export type TutorThread = Tables<'tutor_threads'>;
export type StudySession = Tables<'study_sessions'>;
export type StudyActivity = Tables<'study_activity'>;
export type UserBadge = Tables<'user_badges'>;
export type Job = Tables<'jobs'>;
/** Phase 3 */
export type BillingSubscription = Tables<'billing_subscriptions'>;
export type StudyPlanRow = Tables<'study_plans'>;

export type ExamInsert = TablesInsert<'exams'>;
export type ProfileUpdate = TablesUpdate<'profiles'>;

type Enum<K extends keyof Database['public']['Enums']> = Database['public']['Enums'][K];
export type Difficulty = Enum<'difficulty'>;
export type StudyLevel = Enum<'study_level'>;
export type ThemePreference = Enum<'theme_preference'>;
export type Plan = Enum<'plan'>;
export type BillingPeriod = Enum<'billing_period'>;
export type UsageMetric = Enum<'usage_metric'>;
/** The database enum (includes 'recording'). */
export type DbMaterialKind = Enum<'material_kind'>;
export type MaterialStatus = Enum<'material_status'>;
/** The database enum (uses 'written_test'). */
export type DbStudySetKind = Enum<'study_set_kind'>;
export type StudySetStatus = Enum<'study_set_status'>;
export type PodcastStyle = Enum<'podcast_style'>;
export type JobKind = Enum<'job_kind'>;
export type JobStatus = Enum<'job_status'>;
export type PushPlatform = Enum<'push_platform'>;

/** Views: generated view rows are all-nullable; these are the real shapes. */
type NN<T> = { [K in keyof T]: NonNullable<T[K]> };
type CourseOverviewRow = Tables<'course_overview'>;
type CourseNullable = 'code' | 'instructor' | 'term' | 'next_exam_id' | 'next_exam_name' | 'next_exam_at' | 'next_exam_has_time';
export type CourseOverview = Omit<NN<CourseOverviewRow>, CourseNullable> & Pick<CourseOverviewRow, CourseNullable>;

type StudySetOverviewRow = Tables<'study_set_overview'>;
type SetNullable =
  | 'course_code'
  | 'difficulty'
  | 'last_studied_at'
  | 'progress_count'
  | 'best_score_percent'
  | 'key_term_count'
  | 'duration_seconds';
export type StudySetOverview = Omit<NN<StudySetOverviewRow>, SetNullable> & Pick<StudySetOverviewRow, SetNullable>;

type MaterialOverviewRow = Tables<'material_overview'>;
type MaterialOverviewNullable =
  | 'course_code'
  | 'source_url'
  | 'storage_path'
  | 'mime_type'
  | 'size_bytes'
  | 'page_count'
  | 'duration_seconds'
  | 'recorded_at'
  | 'error'
  | 'processed_at';
/** A material row with its course (view material_overview; no transcript / text_content). */
export type MaterialOverview = Omit<NN<MaterialOverviewRow>, MaterialOverviewNullable> & Pick<MaterialOverviewRow, MaterialOverviewNullable>;
/** listMediaMaterials row. `source_url` set = a link (YouTube or direct file); else a file in Storage. */
export type MediaMaterial = MaterialOverview & { kind: 'audio' | 'video' | 'recording' };

/* ---------- search (search_library RPC) ---------- */

export type SearchResultType = 'course' | 'material' | 'study_set' | 'topic';
export interface SearchResult {
  type: SearchResultType;
  id: string;
  /** Course name / material title / study set title / topic name. */
  title: string;
  /** Courses: "code · term" (null when both are empty). Others: the course name. */
  subtitle: string | null;
  /** The course itself for type 'course'. */
  course_id: string;
  course_name: string;
  course_color: string;
  /** material_kind for materials, study_set_kind for study sets, null for courses and topics. */
  kind: DbMaterialKind | DbStudySetKind | null;
}

/* ---------- typed jsonb columns ---------- */

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}
export type MaterialWithTranscript = Omit<Material, 'transcript'> & { transcript: TranscriptSegment[] | null };

export interface NotesContent {
  summary: string;
  key_points: string[];
  sections: { title: string; body: string; page?: number; start_seconds?: number; exam_hint?: string }[];
  key_terms: { term: string; definition: string }[];
}

export type QuizQuestion = Omit<Tables<'quiz_questions'>, 'choices'> & { choices: string[] };

export type TestQuestion = Tables<'test_questions'>;
export interface TestFeedback {
  summary: string;
  detail?: string;
  got_right: string[];
  missed: string[];
  model_answer: string;
}
export type TestAnswer = Omit<Tables<'test_answers'>, 'feedback'> & { feedback: TestFeedback | null };

export interface LessonQuickCheck {
  question: string;
  options: string[];
  answer_index: number;
}
export interface LessonContent {
  blocks: ({ type: string } & { [key: string]: Json | undefined })[];
  exam_tip?: string;
  quick_check?: LessonQuickCheck;
}
export type LessonPart = Omit<Tables<'lesson_parts'>, 'content'> & { content: LessonContent };

export interface PodcastScriptLine {
  speaker: 1 | 2;
  text: string;
  start_seconds: number;
}
export type Podcast = Omit<Tables<'podcasts'>, 'script'> & { script: PodcastScriptLine[] | null };

export interface TutorCitation {
  chunk_id: number;
  material_id: string;
  label: string;
  page?: number;
  start_seconds?: number;
}
export type TutorMessage = Omit<Tables<'tutor_messages'>, 'citations'> & { citations: TutorCitation[] };

/* ---------- RPC results ---------- */

export interface GenerationResult {
  batch_id: string;
  items: { study_set_id: string; job_id: string; kind: DbStudySetKind }[];
}

export interface SendTutorMessageResult {
  thread_id: string;
  user_message_id: string;
  assistant_message_id: string;
  job_id: string;
}

export interface Dashboard {
  today: string;
  full_name: string | null;
  daily_goal_minutes: number;
  minutes_today: number;
  current_streak: number;
  best_streak: number;
  upcoming_exams: {
    id: string;
    name: string;
    starts_at: string;
    has_time: boolean;
    course_id: string;
    course_name: string;
    course_code: string | null;
    course_color: string;
    readiness: number;
  }[];
  today_sessions: {
    id: string;
    kind: DbStudySetKind;
    title: string;
    duration_minutes: number;
    done: boolean;
    start_time: string | null;
    created_at: string;
    study_set_id: string | null;
    course_id: string;
    course_name: string;
    course_color: string;
  }[];
  continue: StudySetOverview[];
}

export interface Progress {
  current_streak: number;
  best_streak: number;
  daily: { day: string; minutes: number; cards: number }[];
  total_minutes: number;
  cards_reviewed: number;
  cards_mastered: number;
  quiz_avg: number | null;
  test_avg: number | null;
  score_history: { kind: 'quiz' | 'written_test'; study_set_id: string; finished_at: string; score_percent: number }[];
  topic_mastery: { topic_id: string; name: string; mastery: number }[];
  badges: { badge: string; earned_at: string }[];
}

export interface UsageMetricStatus {
  /** Used in the CURRENT quota period (day for tutor_messages / generations, month for uploads..., active courses). */
  used: number;
  /** null = unlimited, 0 = not included in the plan */
  limit: number | null;
  period: 'day' | 'month' | 'total';
  /** Phase 3 (get_usage v2, migration 20261203000400): null = unlimited. */
  remaining?: number | null;
  /** Phase 3: when the current period resets (UTC); null for 'total'. */
  resets_at?: string | null;
  /** Phase 3: total used this calendar month (UTC), for "Usage this month" on the subscription screen. */
  month_used?: number;
}
export interface Usage {
  /** Effective plan (private.effective_plan): 'pro' only while an entitlement is active and unexpired. */
  plan: Plan;
  billing_period: BillingPeriod | null;
  store: string | null;
  status: string | null;
  current_period_end: string | null;
  will_renew: boolean | null;
  /** Phase 3: the winning subscription is a free trial. */
  is_trial?: boolean;
  metrics: Record<UsageMetric, UsageMetricStatus>;
}

export interface ChunkMatch {
  chunk_id: number;
  material_id: string;
  material_title: string;
  content: string;
  page: number | null;
  start_seconds: number | null;
  similarity: number;
}

/* ---------- FSRS (ts-fsrs JSON shapes; scheduling itself is computed by the caller) ---------- */

/** ts-fsrs `Card` as sent to record_card_review (dates are ISO strings after JSON serialisation). */
export interface FsrsCardJson {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  /** 0 New, 1 Learning, 2 Review, 3 Relearning */
  state: 0 | 1 | 2 | 3;
  last_review?: string | null;
}
/** ts-fsrs `ReviewLog` after JSON serialisation. `rating`: 1 Again, 2 Hard, 3 Good, 4 Easy. */
export interface FsrsReviewLogJson {
  rating: 1 | 2 | 3 | 4;
  state: 0 | 1 | 2 | 3;
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  last_elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  review: string;
}
