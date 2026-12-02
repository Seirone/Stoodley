/**
 * Shared code for the Stoodley mobile and web apps.
 *
 * - database.types.ts: Supabase schema types (regenerate with `supabase gen types typescript`)
 * - client.ts: StoodleyClient type (each app creates its own client and passes it in)
 * - queries/: typed query + RPC + realtime helpers (no React, no platform APIs)
 * - schemas.ts: zod schemas for user input
 */

export const STUDY_SET_KINDS = ['notes', 'flashcards', 'quiz', 'test', 'podcast', 'lesson'] as const;
export type StudySetKind = (typeof STUDY_SET_KINDS)[number];

/** File upload types (links are added with addLinkMaterial / classifyLink and become audio or video). */
export const MATERIAL_KINDS = ['pdf', 'slides', 'doc', 'audio', 'video', 'image', 'text'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export { MAX_UPLOAD_BYTES } from './constants';

export * from './database.types';
export * from './client';
export * from './errors';
export * from './types';
export * from './badges';
export * from './schemas';
export * from './queries';
// Phase 3 (docs/product-logic.md). Barrel owned by the architect: builders fill these files, never this list.
export * from './billing'; //        contract (architect)
export * from './notifications'; //  contract (architect)
export * from './plan'; //           contract (architect)
export * from './usage'; //          usage builder (D)
export * from './fsrs'; //           planner builder (B)
// Product gaps (migrations 20261204000100..0500)
export * from './links'; //          classifyLink, LINK_ERROR_MESSAGES
export * from './notification-text'; // notificationContent, notificationText, NotificationItem
