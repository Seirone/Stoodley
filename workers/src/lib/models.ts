/**
 * ONE place for model + effort + output budget per AI route. Change a model or effort here only.
 *
 * Rules that shape these values (see docs/ai-pipeline.md, "Model and effort per route"):
 * - Claude Opus 5.5 always thinks (adaptive); effort is the only depth control and its API default is
 *   `medium`, so every route sets it explicitly.
 * - Every study-set generator (notes, flashcards, quiz, written_test, lesson, podcast script) MUST share
 *   the same model, effort and output format: a change to any of them invalidates the prompt cache that
 *   lets a batch reuse the same course material. That is why they share the single `generate` route.
 * - max_tokens counts thinking too; generous budgets + streaming avoid truncation and HTTP timeouts.
 */
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface RouteConfig {
  model: string;
  effort: Effort;
  /** Output budget (thinking + answer). The wrapper doubles it once on stop_reason "max_tokens". */
  maxTokens: number;
  /** Hard ceiling for that one automatic retry. */
  maxTokensCeiling: number;
}

export const DEFAULT_MODEL = 'claude-opus-5-5';

export const AI_ROUTES = {
  /** All study-set generators + the podcast script. Shared so the material cache is reused across a batch. */
  generate: { model: DEFAULT_MODEL, effort: 'medium', maxTokens: 32_000, maxTokensCeiling: 64_000 },
  /** Written-test answer grading. */
  grade: { model: DEFAULT_MODEL, effort: 'medium', maxTokens: 8_000, maxTokensCeiling: 16_000 },
  /** Tutor chat (streaming to a person: latency matters most). */
  tutor: { model: DEFAULT_MODEL, effort: 'low', maxTokens: 8_000, maxTokensCeiling: 16_000 },
  /** Photo scans / scanned PDF pages -> text (vision). */
  ingestVision: { model: DEFAULT_MODEL, effort: 'low', maxTokens: 32_000, maxTokensCeiling: 64_000 },
  /** Topic chips extracted from a processed material. */
  ingestTopics: { model: DEFAULT_MODEL, effort: 'low', maxTokens: 4_000, maxTokensCeiling: 8_000 },
} as const satisfies Record<string, RouteConfig>;

export type AiRoute = keyof typeof AI_ROUTES;

/** Per-kind output budgets inside the shared `generate` route (max_tokens is not part of the cache key). */
export const GENERATE_MAX_TOKENS = {
  notes: 32_000,
  flashcards: 32_000,
  quiz: 32_000,
  written_test: 24_000,
  lesson: 48_000,
  podcast: 48_000,
} as const;

/**
 * Server-side refusal fallback (beta). `"default"` lets Anthropic route a declined request to the model
 * it recommends for that refusal category, so no model list is maintained here. Not allowed on Batches.
 */
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01' as const;
export const FALLBACKS = 'default' as const;

/** Claude Opus 5.5 list prices, USD per million tokens (for usage logs and cost estimates only). */
export const PRICING_PER_MTOK: Record<string, { input: number; output: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number }> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite5m: 5, cacheWrite1h: 8 },
};
