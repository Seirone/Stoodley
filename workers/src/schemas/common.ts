import { z } from 'zod';

/**
 * Shared building blocks for Claude's structured outputs.
 *
 * Grammar rules (structured outputs compile the schema; see docs/ai-pipeline.md):
 * - every field is required (optional/nullable fields multiply grammar size and count toward the
 *   24-optional / 16-union limits), so "absent" is a sentinel: "" for text, 0 for page, -1 for seconds;
 * - no length/count constraints in zod (the API cannot enforce them and a violation would fail the
 *   whole parse); limits are stated in `.describe()` and enforced by the normalizers instead.
 */

/** Where in the course material something comes from. Resolved by lib/sources.resolveSourceRef. */
export const sourceRefSchema = z
  .object({
    material: z.string().describe('The material ref attribute, e.g. "M1". Use only refs that appear in the materials.'),
    page: z
      .number()
      .int()
      .describe('Page, slide or photo number from the [p. N] / [slide N] / [photo N] marker; 0 when unknown or for audio/video.'),
    seconds: z.number().describe('Start time in seconds from the [m:ss] marker for audio/video; -1 for documents.'),
  })
  .describe('The single best source location for this item.');

export type SourceRefOutput = z.infer<typeof sourceRefSchema>;

export const topicField = z
  .string()
  .describe('Short topic name (max 80 chars). Reuse an existing course topic name exactly when one fits.');

/** Trim and clamp a model string; returns null for empty. */
export function clean(value: string | null | undefined, max: number): string | null {
  if (value === null || value === undefined) return null;
  const v = value.trim();
  if (!v) return null;
  return v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v;
}

/** Like clean() but never null (falls back to `fallback`). */
export function cleanRequired(value: string | null | undefined, max: number, fallback = ''): string {
  return clean(value, max) ?? fallback;
}
