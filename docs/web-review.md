# Web review: speed and consistency (Phase 5)

Reviewed on 2026-12-02. Scope: `apps/web/src` after the six screen builders finished (about 6,300 lines across 10 feature folders, 18 routes). A backup of the web app from before Phase 5 is at `../backups/web-pre-phase5-2026-12-02.tgz`.

## Fixed in this pass

| Issue | Change |
|---|---|
| The lecture page re-rendered everything (up to 200 transcript rows, each re-filtering bookmarks) about 4 times a second during playback | Turned on the React Compiler (`reactCompiler: true` in `next.config.ts`; the mobile app already uses it), so only the player re-renders. |
| Course colours and study-set kinds were styled in 7 separate local maps. Dashboard and Library disagreed: quiz showed a document icon on one and a question mark on the other, notes had different icons, and the lesson progress fill was amber on one and gold on the other | Added one source of truth, `src/lib/styles.ts` (`accent()`, `courseSwatch`, `KINDS`, `KIND_LABEL`, `studySetHref`). Planner, library, dashboard, lectures and tutor now use it. |
| A `className` passed to a shared component couldn't override that component's defaults, so builders used `!important` (`size-9!`, `bg-ink-violet!`, `bg-danger!`) | `cx` now runs tailwind-merge, configured with the custom type, radius and shadow scales. All `!` workarounds are removed. |
| 10 hex colours in screens (dashed drop zone, PDF page, waveform, reading text, tutor tip box) | Added theme tokens (`dashed-border`, `page-soft`, `check-border`, `reading`, `reading-soft`, `tip-bg`, `tip-icon`, `tip-text`). The screens now contain no hex colours. |
| `@stoodley/core` was not marked side-effect free, so every page shipped all of its schemas and the flashcard scheduler | Added `"sideEffects": false` to `packages/core/package.json`. The main shared chunk shrank from 411 KB to 368 KB. |

After these fixes, typecheck, lint (0 problems) and the production build (Cache Components, 26 pages) all pass.

## Checked and fine

- No server-only packages (Stripe, Anthropic, Voyage, Deepgram, workers) appear in any client file or chunk.
- Long lists are paged: Library shows 24 cards at a time, course materials 6 rows, and the transcript 200 lines with "Show more".
- Every page follows the server `page.tsx` + Suspense + client screen pattern. Routes with dynamic parameters are partially prerendered, and the rest are static.
- The Tutor screen streams answers over SSE through `apiFetch` with a bearer token. Billing goes through the existing API routes.

## Open items (not changed)

1. **Features missing on the backend**
   - There is no URL or YouTube import, and no study-set kind for videos or lectures, so Library can't show the design's "Videos" cards.
   - Nothing reports the number of unread notifications, so the bell on the dashboard has no badge.
   - There is no search query, so the dashboard search jumps to Library and filters titles there.
   - There is no exam room field and no average score per study-set kind for a course.
2. **Missing web flows**
   - Editing or adding a course on web: the "Edit course" and "Add course" buttons are placeholders.
   - A quiz results page: results show inline on the quiz screen.
   - The "More actions" button on course material rows does nothing.
3. **Data with no field to store it**
   - The sidebar's school line shows the study level ("College"), because profiles have no school field.
4. **Small shared-component gaps** that builders worked around locally:
   - a Tabs component
   - a Select
   - a Dropdown chip
   - a white or translucent "hero" button variant
   - a 36px `IconButton` size
5. **Button heights.** The designs use five different heights (44 to 60px). The shared Button has 46px and 40px, and screens size up locally where the design is larger.

## Product gaps closed (2026-12-03)

The backend gained link import (YouTube captions and direct media links), a cross-course media list, `profiles.school`, a notification inbox with an unread count, and `search_library`. Migrations are `supabase/migrations/20261204000100` to `20261204000500`, and the details are in `docs/database.md` section 13. On web:

| Was open | Now |
|---|---|
| No URL/YouTube import, no Videos in Library | Create has a "YouTube or link" source (live `classifyLink` check, `addLinkMaterial`). Library has a Videos chip with YouTube thumbnails. The lecture page embeds YouTube (youtube-nocookie) or plays direct links, and shows a message for each failure reason. |
| No unread badge | New `/notifications` inbox (mark read, mark all, paging). The badge shows on the dashboard bell and on a new sidebar item, and refreshes on focus and after marking read. |
| Dashboard search jumped to Library | New `/search?q=` page (debounced, grouped by courses, study sets, materials and topics). The dashboard search goes there. |
| Edit/Add course were placeholders | `/courses/new` and `/courses/[id]/edit`: fields, colour, exams, archive and delete with in-page confirmation. |
| Quiz results inline | `/quiz/[id]/results`: loads the named or latest finished attempt. |
| Sidebar showed level instead of school | Settings has a School field. The sidebar shows the school, or the level when none is set. |

Notification links: the core `url` for a study set is `/study-sets/{id}`, which web maps to the set's own route (`features/notifications/format.ts`).

Checks: typecheck and lint pass across `src`, and demo screenshots of each new flow were reviewed by the builders. The production build was not re-run after these changes, because the machine ran out of memory.

Still open:
- No realtime badge updates.
- The "More actions" button on material rows.
- The exam room field and per-kind average scores.
- The shared-component gaps (item 4) and button heights (item 5).
- The quiz quit link still uses `window.confirm`.

## Screenshot comparison (Phase 5, final step)

On 2026-12-03, three Sonnet agents compared every web design with the demo build. They took full-page shots at 1440 and 390 wide and clicked through the main interactions. No page or console errors appeared on any route, and no page scrolls horizontally at 390.

- **Matches:** Dashboard, Create, Library, Notes, Flashcards, Quiz, Tutor, Lecture and the Sidebar. The remaining differences are demo data, items already listed under "Open items" above, or the design's own rendering bugs.
- **Fixed:** the Planner session title overlapped the done check. The Course hub scrolled sideways at 390, because a hidden table header escaped its scroll box.
- **Shared fixes:**
  - The flashcards kind icon is now the stacked-cards glyph from the design, everywhere (`src/lib/styles.ts`).
  - The sidebar Pro card reads "Active until …", as in the design.
- **Interactions not clicked through by the agents:** flashcard grading buttons and undo, and the lecture tabs. These are covered only by typecheck and lint.
