/**
 * Every prompt Stoodley sends to Claude. Builders import from here; they do not edit these files.
 * Bump PROMPT_VERSION on any wording change; workers store it in jobs.output for traceability.
 */
export const PROMPT_VERSION = '2026-12-02.1';

export * from './generator-system';
export * from './instructions';
export * from './grading';
export * from './tutor';
export * from './ingest';
