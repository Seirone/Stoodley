<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Stoodley web conventions (Phase 5)

Read this before building a screen. Specs: `docs/web-specs/<Design>.md`. Designs: `design/<Design>.dc.html`.

**Architecture**
- Auth is a browser Supabase session (localStorage). All user data is fetched in **client components** after mount, with
  `useQuery(key, (c) => coreQuery(c, ...), { demo: fixture })` from `@/hooks/use-query` and the queries in `@stoodley/core`.
  Writes use `useMutation` (`@/hooks/use-mutation`) and then `invalidateQueries('<key prefix>')`.
  Our own `/api/*` routes are called with `apiFetch` from `@/lib/client` (adds the bearer token).
- Demo mode (`NEXT_PUBLIC_DEMO=1`, or no Supabase env) serves fixtures and starts signed in. Put fixtures in
  `src/features/<group>/demo.ts` typed with `@stoodley/core` types. Use `DEMO_NOW` from `@/lib/demo` as "today" in demo mode
  (`isDemo ? DEMO_NOW : new Date()`). Mobile fixtures in `apps/mobile/src/features/*/demo.ts` can be copied.
  Never branch on `isDemo` inside components except for "now".
- `cacheComponents` is on. Every `page.tsx` stays a **server component** that exports `metadata` and renders the screen
  inside `<Suspense fallback={<LoadingState />}>`. The screen lives in `src/features/<group>/<Name>Screen.tsx` with
  `'use client'` and reads route params with `useParams()` (that is why the Suspense boundary is required).
- Route groups: `(app)` = sidebar shell (the layout already renders the sidebar and the main column padding, gradient and 24px gap;
  screens render only their content), `(focus)` = no sidebar (flashcard study, quiz), `(auth)` = sign in / up.

**Styling**
- Tailwind v4 with the theme in `src/app/globals.css`. Use its tokens (`bg-ink-violet`, `text-heading`, `text-body`,
  `border-card-border`, `bg-blue-bg text-blue-fg`, `rounded-card`, `shadow-card`, `text-h1/h2/p/sm/lbl`). No hex in screens.
  Note `text-sm` is 13px here (design .sm). Off-scale design px values are fine as Tailwind numbers or `[46px]`.
- Shared components in `@/components` (Button/ButtonLink, IconButton/IconLink, Card/CardHeader, Chip/Pill, TextField,
  SearchField, SegmentedControl (variant solid | tabs), Toggle, RoundCheck, ProgressBar/ProgressRing, PageHeader,
  Loading/Error/EmptyState, Skeleton, Mascot, Wordmark, courseSwatch). Use them; don't fork them. Course colour keys map to
  accent families: `bg-${key}-bg`, `text-${key}-fg` must be written out in full (Tailwind can't see built class names), so use
  a lookup object like `courseSwatch`.
- Course colours and study-set kinds: always use `@/lib/styles` (`accent(key).tint|solid|tile`, `courseSwatch`, `KINDS[kind]`,
  `KIND_LABEL`, `studySetHref`) so every screen shows them the same way. Don't define local colour maps.
- `cx` (from `@/components`) runs tailwind-merge, so a `className` passed to a shared component overrides its defaults
  (e.g. `<Card className="bg-ink-violet p-0">`). Never use `!` important modifiers.
- React Compiler is on: no manual `useMemo`/`useCallback` needed for render performance.
- Icons: `lucide-react`, `size={20}`, decorative ones get `aria-hidden`.
- Every interactive element is a real `<button>`/`<Link>` with an accessible name, hover state and the global focus ring.
  Layout must reflow down to 360px wide (the designs use flex-wrap / auto-fit grids; copy that approach).
- Long lists (library, materials, transcripts) render a page at a time or virtualise past ~100 rows.
