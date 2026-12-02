import type { z } from 'zod';
import type {
  flashcardSettingsSchema,
  lessonSettingsSchema,
  notesSettingsSchema,
  podcastSettingsSchema,
  quizSettingsSchema,
  writtenTestSettingsSchema,
} from '@stoodley/core';
import { WORDS_PER_MINUTE } from '../schemas/podcast';

/**
 * Per-kind task text. Sent as the LAST user text block, after the cached materials, so it may vary
 * freely per request without breaking the batch's shared cache.
 */

export type Difficulty = 'easy' | 'medium' | 'hard';
export type StudyLevel = 'high_school' | 'college' | 'grad_school' | 'professional_cert' | 'other';

export interface TaskContext {
  /** study_sets.title (the learner's or the default from the first material). */
  title: string;
  difficulty: Difficulty;
  courseName: string;
  studyLevel: StudyLevel | null;
  /** Existing topic names of the course (topics table), to reuse in `topic` fields. */
  existingTopics: string[];
}

export type NotesSettings = z.infer<typeof notesSettingsSchema>;
export type FlashcardSettings = z.infer<typeof flashcardSettingsSchema>;
export type QuizSettings = z.infer<typeof quizSettingsSchema>;
export type WrittenTestSettings = z.infer<typeof writtenTestSettingsSchema>;
export type LessonSettings = z.infer<typeof lessonSettingsSchema>;
export type PodcastSettings = z.infer<typeof podcastSettingsSchema>;

export interface PodcastHosts {
  host1: { name: string; persona: string };
  host2: { name: string; persona: string };
}

const LEVEL: Record<StudyLevel, string> = {
  high_school: 'a high-school student',
  college: 'a college student',
  grad_school: 'a graduate student',
  professional_cert: 'an adult studying for a professional certification',
  other: 'a self-directed learner',
};

const DIFFICULTY: Record<Difficulty, string> = {
  easy: 'easy - recall of key terms, definitions and core facts',
  medium: 'medium - understanding and applying ideas: explain why, compare, use in a simple case',
  hard: 'hard - multi-step reasoning, edge cases, connecting ideas across the materials',
};

function header(kind: string, ctx: TaskContext, focus: string[] | undefined): string {
  const lines = [
    `Task: ${kind}. Set result.kind to "${kind}".`,
    `Course: ${ctx.courseName}. Study set title: ${ctx.title}.`,
    `Learner: ${ctx.studyLevel ? LEVEL[ctx.studyLevel] : 'a student'}. Difficulty: ${DIFFICULTY[ctx.difficulty]}.`,
  ];
  if (focus && focus.length > 0) {
    lines.push(`Focus topics: ${focus.join('; ')}. Spend most of the set on these; touch other material only where it is needed to understand them.`);
  } else {
    lines.push('Focus: cover the main ideas of all the materials in proportion to their weight.');
  }
  if (ctx.existingTopics.length > 0) {
    lines.push(`Existing course topics (use these exact names in topic fields when they fit; otherwise a new short name): ${ctx.existingTopics.join('; ')}.`);
  }
  return lines.join('\n');
}

export function notesInstructions(ctx: TaskContext, settings: NotesSettings): string {
  return `${header('notes', ctx, settings.focus_topics)}

Write structured study notes:
- summary: a 3-5 sentence overview a learner could read the night before the exam.
- key_points: the 5-10 most important takeaways, one sentence each.
- sections: follow the order of the material (for recordings, the order of the lecture). Each body uses short paragraphs and "- " bullets, keeps worked examples and formulas from the material, and stays under about 1200 characters. Set source to where the section starts. Use exam_hint for anything the instructor flagged (bookmarks, "on the exam"), otherwise "".
- key_terms: the terms a learner must know, defined in the material's own sense.`;
}

export function flashcardsInstructions(ctx: TaskContext, settings: FlashcardSettings): string {
  return `${header('flashcards', ctx, settings.focus_topics)}

Write exactly ${settings.count} flashcards.
- One idea per card. The front is a specific question or cue, not a topic name; the back answers it in as few words as clear allows.
- Vary the card types: definitions, why/how questions, cause and effect, steps in a process, and worked-number cards when the material has them.
- No two cards test the same fact. Do not reveal the answer on the front.
- explanation: one or two sentences on why the answer is right, from the material ("" if it adds nothing).
- memory_tip: a short hook only when a good one exists (e.g. "Spend 2, earn 4."), otherwise "".`;
}

export function quizInstructions(ctx: TaskContext, settings: QuizSettings): string {
  return `${header('quiz', ctx, settings.topics)}

Write exactly ${settings.question_count} multiple-choice questions${settings.timed ? `, each answerable in about ${settings.seconds_per_question ?? 60} seconds` : ''}.
- Four choices each, exactly one correct. Distractors are plausible: common misconceptions or near-misses from the material, similar in length and style to the answer. Avoid "all/none of the above".
- Spread the correct answer's position across the quiz.
- Test understanding at the requested difficulty, not trivia about the documents themselves (no "on which slide...").
- explanation: why the answer is right and why the most tempting wrong choice is wrong.
- source: the exact place that supports the answer.`;
}

export function writtenTestInstructions(ctx: TaskContext, settings: WrittenTestSettings): string {
  return `${header('written_test', ctx, settings.topics)}

Write exactly ${settings.question_count} free-response questions${settings.time_limit_minutes ? ` for a ${settings.time_limit_minutes}-minute test` : ''}.
- Each needs a few sentences of explanation (explain why, describe a process, compare, apply to a case), answerable from the materials alone.
- points: usually 10; use 5 for short questions and up to 20 for multi-part ones.
- model_answer: a full-marks answer in 2-6 sentences using only the materials.
- rubric: 2-5 key points a grader checks; their points add up to the question's points.
- hint: a nudge toward the right idea that does not give the answer away, or "".`;
}

export function lessonInstructions(ctx: TaskContext, settings: LessonSettings): string {
  return `${header('lesson', ctx, settings.focus_topics)}

Write a guided lesson in 3-7 parts that build on each other, like a good tutor teaching from these materials.
- Each part: a clear title, an optional subtitle (e.g. the researchers or the formula name), an estimated study time, and 3-8 blocks.
- Blocks: paragraph (use **bold** for the one key idea), bullets, flow (a left-to-right diagram of 2-5 boxes for a process or model, with arrow labels), definition, example (a worked example or everyday analogy grounded in the material).
- exam_tip: what the instructor stressed for this part, only if the materials show it; otherwise "".
- quick_check: one multiple-choice question (2-4 options) that checks the part's key idea.`;
}

export function podcastInstructions(ctx: TaskContext, settings: PodcastSettings, hosts: PodcastHosts): string {
  const words = settings.length_minutes * WORDS_PER_MINUTE;
  const style = {
    casual_chat: 'casual chat: friendly and relaxed, everyday analogies, light humour that never gets in the way of the facts',
    deep_dive: 'deep dive: thorough and curious, mechanisms and the reasons behind them, connections between ideas',
    exam_review: 'exam review: brisk recap of what is most likely to be examined, common mistakes, and a quick-fire round of questions near the end',
  }[settings.style];
  return `${header('podcast', ctx, settings.focus_topics)}

Write a two-host audio episode script of about ${words} spoken words (${settings.length_minutes} minutes; stay within 10%).
- Style: ${style}.
- Host 1 is ${hosts.host1.name} (${hosts.host1.persona}). Host 2 is ${hosts.host2.name} (${hosts.host2.persona}). Use names sparingly.
- Open with a one-line hook and what the episode covers; end with a short recap of the key points.
- Write for the ear: short sentences, no markdown, no lists, no stage directions or sound effects, symbols and formulas said in words.
- Every fact comes from the materials. When the instructor flagged something for the exam, say so.
- title: a short episode title.`;
}
