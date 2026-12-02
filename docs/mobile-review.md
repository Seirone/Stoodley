# Mobile review: speed and consistency (Phase 4)

Reviewed 2026-12-02. Scope is `apps/mobile/src`: 149 files, 51 routes. Backup taken first:
`../backups/mobile-pre-review-2026-12-02.tgz`.

## Fixed in this pass

| Issue | Change |
|---|---|
| The Ionicons font was loaded at startup, and only for the Apple and Google logos | Both logos are now SVG paths in `components/Icon.tsx`, and Ionicons is no longer loaded in `lib/fonts.ts`. This removes one icon font from the native app and from splash-time loading. |
| Native packages that no code used | Removed `@expo/ui`, `expo-clipboard`, `expo-glass-effect` and `expo-symbols`. |

Typecheck, lint and the web export all pass after these changes.

## Checked and fine

- **Long lists.** Every list that can grow uses FlashList or FlatList: courses, materials, library, quiz results, lecture notes, video chapters, tutor chat and the podcast transcript. The remaining `.map()` calls render small fixed sets (chips, the week grid, preview cards capped by `PREVIEW_CARDS`, one day's sessions).
- **Re-renders.** The React Compiler is on (`app.json` `experiments.reactCompiler`). The shared primitives (`Text`, `Icon`) are memoised. `useQuery` serves cached data first and ignores stale responses. Lists pass `extraData` only for their active row.
- **Colours.** No hex values appear outside `theme.ts`, apart from three code comments. Every colour comes from `@stoodley/tokens` or `theme.ts`.
- **Images.** No screen uses React Native's `Image`.

## Open items (not changed)

1. **Push token registration. Done (2026-12-03).** `src/lib/push.ts` asks for permission (no re-prompt after a denial), gets the Expo push token and calls `registerPushToken` on every launch while signed in and onboarded (`hooks/use-push.ts`, mounted as `PushBridge` in the root layout). `unregisterPushToken` runs before sign-out. Notification taps open the mapped mobile route. It is skipped in demo mode, on web, on simulators and when no EAS projectId is set. **The developer must set `extra.eas.projectId` in `app.json` (run `eas init`) before a physical device can get a token.**
2. **Font sizes outside the type scale.** About 80 inline `fontSize` overrides. The common ones are 13 (17×), 14 (11×) and 11 (11×), and they should become type variants: `pSmall` 13/18, `rowTitle` 14/19 semibold and `caption` 11/14 bold. One-off display sizes (22–30) follow the designs and can stay. This was left for the screenshot comparison so that line-height changes are checked against the designs.
3. **Spacing outside the token scale. Done.** Added `xxs: 2, s6: 6, s10: 10, s14: 14` to the shared `@stoodley/tokens` spacing scale (so web and mobile share one scale) and converted 437 numeric padding, margin and gap values in 59 files under `apps/mobile/src` to `spacing.*` tokens (20 maps to `spacing.gutter`, 48 to `spacing.xxxl`, negatives to `-spacing.x`). Left as literals: off-scale values (3, 5, 7, 13, 18, 22, 26), zeros, and `top/left/right/bottom` offsets, which are absolute-positioned decoration rather than layout spacing. A before/after export screenshot comparison of 45 screens was pixel-identical apart from three animated or random-data spots (a timer tick, a spinner phase, a random demo card number).
4. **Podcast player re-renders.** The player re-renders on every audio status tick. The cost is small today. If it shows jank on low-end Android, move the progress bar and time labels into their own child component.
5. **Demo fixtures in the production bundle.** About 56 KB of fixtures from `features/*/demo.ts` ship in the production bundle. This is minor. They could be loaded only when `isDemo` is true.
6. **Web bundle size.** The web bundle's shared chunk is 2.5 MB (Supabase, Reanimated, vector-icon glyph maps). This only matters if the mobile web build is shipped, since Phase 5 has its own Next.js app.

## Screenshot comparison (Phase 4, final step)

On 2026-12-02 all 45 design screens were captured at 390×844 and compared with a demo-mode web build. Three Sonnet agents did the work, each covering three design files. After the fixes, all 45 routes render with no page errors.

**Shared fixes, made after the per-group passes**
- `SegmentedControl` has a new `variant="tabs"`: the selected pill is white with dark text. The Notes, Lecture notes and Settings tabs use it. The duplicate `SegmentedTabs` in `tutor-lecture/ui.tsx` is removed.
- `Card` now sets padding per side. A caller's `paddingHorizontal` used to lose to the card padding on react-native-web.
- The tab layout no longer uses `href: null`. `/planner` and `/progress` would not open directly on web; they now do. The TabBar still shows only the four tabs.
- `Icon` has two new icons: `youtube` (used on Home quick create and the Welcome 1 tag) and `play-solid` (the Home resume button).
- Theme tokens `successSoft`, `warnSoft`, `warnText` and `warnIcon` replace the hex values that were in the quiz code.
- The quiz progress track uses `colors.border`, so it shows on the lavender background.

**Left on purpose**
- The Apple and Google marks are the real brand marks. The design has placeholder glyphs (Google is drawn as a circle and a line), and the platforms' sign-in guidelines require the official marks.
- The course tile icons are Feather icons. The design's function, DNA and brain glyphs would have to be drawn.
- The design's exam-card carousel on Home is squashed to about 52px. The app keeps full-height cards.

**Feature gaps found (they need product decisions, not visual fixes)**
- **Video summarizer: done (2026-12-03).** A link field with live `classifyLink` feedback and `addLinkMaterial` is on the Summarize a video screen; the player shows the YouTube thumbnail with a Watch on YouTube button (chapter times open `&t=`), and direct links play in the app. Failed links show the `LINK_ERROR_MESSAGES` copy.
- **Lecture import: done (2026-12-03).** The Add a lecture screen has the same link field (YouTube or direct audio/video links).
- **Planner:** the legend uses full course names where the design uses short ones. The calendar shows 6 rows where the design shows 5. The app adds a done checkbox on each session.
- **Progress:** the "Studied" tile has no change against the previous period, because there is no previous-period data.

**Shot artefacts (not bugs)**
- In demo mode, routes opened directly are signed out. Because of that:
  - Profile shows "Stoodley learner".
  - The Level bubble says "Hi there!".
  - Settings shows its defaults.
- The web build has no top safe-area inset, so the green band on the Course hub looks shorter than on a phone.

## Product gaps (2026-12-03)

- **Notifications inbox: done.** `/notifications` lists `listNotifications` (paged, `notificationText` copy), marks rows read on tap and with Mark all read, and the Home bell shows the unread count (refreshed on focus and after marking). The old preferences screen moved to `/notifications/preferences` (gear in the inbox header).
- **School: done.** Settings has a School field (`updateSettings({ school })`, 120 characters); the Profile shows it under the level line.
- **Not done:** Home and Library have no video cards in the app (the designs' video cards are not built), so `listMediaMaterials` is not used yet. The inbox badge refreshes on focus only (no realtime subscription).
