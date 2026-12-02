# Mobile spec: PlannerProfile (design section 9 · Planner, progress & profile)

Source: `design/PlannerProfile.dc.html`. Canvas note: `design/canvas.json` has no notes for this artboard (title "9 · Planner, progress & profile", frame 2868 x 1110 at y 9840). The frame is wider than the 2402 used by other sections. This is layout metadata and not a screen difference.

Six phone screens, labelled 40 to 45 on the canvas:

| # | Canvas label | Screen name for the app | Route suggestion | Tab Bar active |
|---|---|---|---|---|
| 40 | Study plan calendar | Study plan (planner) | `/planner` | home |
| 41 | Progress dashboard | Progress | `/progress` | profile |
| 42 | Profile | Profile | `/profile` | profile |
| 43 | Settings | Settings | `/profile/settings` | none (pushed) |
| 44 | Subscription management | Subscription | `/profile/subscription` | none (pushed) |
| 45 | Help, privacy & terms | Help & legal | `/profile/help` | none (pushed) |

Frame notes: the phone frame (410 x 864) and island are presentation only.

Tab Bar: screens 40, 41 and 42 show the Tab Bar component at the bottom (absolute, left 0, bottom 0, z-index 4). Content has bottom padding 104 to clear it. Screens 43, 44 and 45 have no tab bar and use padding-bottom 34.

## Shared tokens

Same palette as TutorPodcast (see `docs/mobile-specs/TutorPodcast.md`). Extra values on this file:

| Role | Hex | Where |
|---|---|---|
| Calendar: Calculus | #2560CC (text on day #FFFFFF) | calendar day, legend, session bg #E1EBFD (text #163E86, sub #2B4A80) |
| Calendar: Biology | #157A53 | calendar day, legend, session bg #DDF3EA (text #0F4F36, sub #24604A) |
| Calendar: Psychology | #B0306F | calendar day, legend, session bg #F9E1EE (text #6E1D45, sub #7A3A5A) |
| Calendar: History | #B8452B | calendar day, legend |
| Outside-month day | #B5ADCF | previous month days |
| Streak gold | #F5B81C; streak text dark #2A0F5C | hero streak icon, done-day circle, Pro badge |
| Streak number accent | #B86A00 | "12 days" on profile |
| Chart series 2 | #F5A524 | written tests line |
| Mastery bars | #157A53, #7A4DF0, #F5A524 | progress bars |
| Mastery track | #EDE6FF | bar track |
| Toggle on | #3D1A9E; off #D6CDEE; knob #FFFFFF | settings |
| Destructive text | #B42318; border #F6D2CF | cancel subscription |
| Link text | #4A1FB8 | "All 14", settings values |
| Locked badge | bg #F1EBFF, text #A89FC8, dashed border #D2C5F5 | night owl badge |
| Avatar bg | #F1EBFF; initials #3D1A9E | profile avatar |

Card style: bg #FFFFFF, 1px border #EEE7FF, radius 24 (or 20 for stat tiles), padding 16 (or 12 / 14 for dense cards).

The Tab Bar on these screens is the `TabBar` component. See `docs/mobile-specs/TabBar.md`.

Type: H1 at 28px (Plus Jakarta Sans 800, #2B1270). Big stat numbers 22px / 1.15 (800, #2B1270). Hero streak number 26px / 1 (800). Profile name 20px bold. Section label 12px uppercase 800 #5F5880.

---

## 40 · Study plan (planner calendar)

Purpose: see the month, which days have exams (coloured by course), and today's sessions with times.

Layout, top to bottom (gap 14, padding 62 / 20 / 104):
1. Header row (space-between): H1 "Study plan" | add session `ib` (plus icon).
2. Calendar card (padding 14):
   - Month row (space-between, margin-bottom 8): prev `ib` 34 x 34 (chevron-left 16px), "December 2026" (bold 15px), next `ib` 34 x 34 (chevron-right 16px).
   - Weekday row: 7 columns, gap 4, 11px 800 #6E6790, height 20. Labels: M T W T F S S.
   - Day grid: 7 columns, gap 4. Cells 34 px tall, radius 12, 13px 700 #1F1147.
     - Days (rows of 7, Mon first): 30 (outside, #B5ADCF), 1 to 6 (row 1 starting Tuesday 1). Row 2: 7 to 13. Row 3: 14 to 20. Row 4: 21 to 27.
     - Today: "1" bg #3D1A9E, text #FFFFFF.
     - Colour-coded days: 10 bg #2560CC (Calculus), 14 bg #157A53 (Biology), 17 bg #B0306F (Psychology), 19 bg #B8452B (History). Text #FFFFFF.
   - Legend row (wrap, gap 12, 11px 700 #5F5880): dot 8px + "Calc" (#2560CC), "Bio" (#157A53), "Psych" (#B0306F), "History" (#B8452B), then "· exam days" (no swatch).
3. Day header row (space-between): "Today · Tue, Dec 1" (H2) | "1 h 30 m" (small 700, total study time).
4. Session rows (3). Each row: time label (46 wide, 12px 800 #5F5880, padding-top 12, flex none) then a block (flex 1, radius 18, padding 12 / 14, column gap 2):

| Time | Block bg | Title (bold 14px) | Sub (12px) |
|---|---|---|---|
| 4:00 PM | #E1EBFD (text #163E86) | Quiz · Derivative rules | Calculus I · 25 min · 9 days to final |
| 5:00 PM | #DDF3EA (text #0F4F36) | Flashcards · Krebs cycle | Biology 101 · 20 min · 22 cards due |
| 7:30 PM | #F9E1EE (text #6E1D45) | Lesson · Working memory | Intro to Psychology · 25 min |

5. Tab Bar at bottom, active "home".

States shown: populated month, today with sessions. Not shown: empty day, session done (checked), overdue, or loading.

Interactions:
- Add session `ib`: create a study session (form not designed). Use `addSession`.
- Prev / next: change month (`getPlannerMonth`).
- Tap a day: not designed. Assumed to show that day's sessions (`getPlannerDay`).
- Tap a session block: not designed. Assumed to open the item (quiz, flashcards, lesson). Done toggle not drawn (`toggleSessionDone` exists in core).
- Tab Bar: standard navigation.

Data:
- `getPlannerMonth(client, year, month)` and `getPlannerDay(client, day)` in `packages/core/src/queries/planner.ts` return `PlannerRange`.
- `StudySession` type. Fields used: time, title, course, minutes, due counts, kind (quiz, flashcards, lesson).
- `addSession`, `updateSession`, `removeSession`, `toggleSessionDone`.
- `getStudyPlan` and `requestReplan` for plan-level data (not shown in design).
- Exam dates: exam days come from course or test records. Calendar dot colour is by course.

Subject colour: each day's colour equals its course colour. The "exam days" legend has no swatch.

---

## 41 · Progress dashboard

Purpose: streak, study time, cards reviewed, quiz and test score trend, and mastery by topic for one course.

Layout, top to bottom (gap 14, padding 62 / 20 / 104):
1. Header row (space-between): H1 "Progress" | chip "This week" (height 36, standard chip).
2. Hero card (bg #3D1A9E, border #3D1A9E, text #FFFFFF, column, gap 12):
   - Top row (space-between):
     - Left group (gap 10): flame icon 34 x 34, fill and stroke #F5B81C. Then "12 days" (800 26px / 1, Plus Jakarta Sans) and "Current streak · best 19" (12px, #D9CCFF).
     - Mascot size 54, right side.
   - Week row (space-between). Seven columns, each: day letter, then a circle 32 x 32 (`fl`):
     - M: letter #D9CCFF, circle bg #F5B81C with dark check (#2A0F5C, 14px, stroke 3). Done.
     - T: letter #FFFFFF, circle bg #FFFFFF, text "1" 12px #3D1A9E. Today.
     - W, T, F, S, S: letter #D9CCFF, circle with 2px dashed border rgba(255,255,255,.35). Future, empty.
3. Stat row (gap 10), two tiles (flex 1, bg #FFFFFF, border #EEE7FF, radius 20, padding 12, column):
   - "6h 40m" (800 22px) and "Studied · +1h 10m" (small).
   - "312" and "Cards reviewed" (small).
4. Chart card (padding 14, gap 10):
   - Header row: "Quiz & test scores" (bold 15px) | "avg 81%" (small 700).
   - Line chart (SVG 320 x 110, width 100%). Aria label: "Scores rising from 62% to 86% over 6 weeks".
     - Gridlines at y 25, 60, 95 (#F0EAFF, 1px).
     - Series 1 "Quizzes 86%": solid #3D1A9E, 3px, round caps and joins. End dot r 5 at (310, 30).
     - Series 2 "Written tests 74%": #F5A524, 3px, dotted (dash "1 7", round caps).
   - Legend row (11px 700, gap 14): swatch 14 x 3 #3D1A9E + "Quizzes 86%"; swatch 14 x 3 #F5A524 + "Written tests 74%"; right "Oct → Dec".
5. Mastery card (padding 14, gap 12):
   - Title "Mastery by topic · Biology 101" (bold 15px).
   - Three rows, each: label row (small 700 #1F1147; topic left, percent right) and bar (height 8, track #EDE6FF, radius 8, fill width and colour):
     - Glycolysis 92%: #157A53.
     - Krebs cycle 64%: #7A4DF0.
     - Electron transport chain 41%: #F5A524.
6. Tab Bar at bottom, active "profile".

Chart points (SVG units, for implementation): series 1 (10,88) (70,74) (130,78) (190,52) (250,40) (310,30). Series 2 (10,96) (70,90) (130,70) (190,72) (250,58) (310,46). Y values are not labelled. Percent scale is not drawn.

States shown: populated data for "This week" and one course (Biology 101). Not shown: empty (no sessions), loading, error, or other periods.

Interactions:
- "This week" chip: change period (options not designed).
- Mastery rows: tap to open the topic (not designed).
- Chart: tap for a value tooltip (not designed).
- Hero card: not tappable in the design.
- Tab Bar: standard navigation.

Data:
- `getDashboard(client)` and `getProgress(client, { days, course_id })` in `packages/core/src/queries/progress.ts`.
- `logStudyTime` writes study minutes (used for "Studied").
- Streak and badges: `packages/core/src/badges.ts` and profile stats. Confirm where "streak" and "best" come from.
- Card reviews: `flashcards` reviews (FSRS in `packages/core/src/fsrs.ts`).
- Quiz and test score series: `quizzes.ts` and `tests.ts`.
- Mastery: topic-level progress from `progress.ts`. Confirm the field for topics.

Note: the Tab Bar marks "profile" as active on the progress screen. There is no Progress tab (see open questions).

---

## 42 · Profile

Purpose: identity, quick stats, badges, and links to subscription and help.

Layout, top to bottom (gap 14, padding 62 / 20 / 104):
1. Header row (space-between): spacer 44 | H2 "Profile" | settings `ib` (gear icon, aria "Settings").
2. Identity block (centred, column, gap 8):
   - Avatar circle 104 x 104, radius 999, bg #F1EBFF, 4px border #FFFFFF, shadow `0 10px 24px rgba(74,31,184,.18)`. Initials "MR" (800 36px, #3D1A9E). This is the fallback when there is no avatar image.
   - Name "Maya Reyes" (bold 20px), centred. Sub "University · Sophomore · Pre-med" (small).
   - Pro badge: inline row, gap 6, bg #F5B81C, text #2A0F5C, 12px 800 "STOODLEY PRO", padding 5 / 12, radius 999.
3. Stat grid: 2 columns, gap 10. Four tiles (`stat`: bg #FFFFFF, 1px border #EEE7FF, radius 20, padding 12, column gap 2):
   - "12 days" (22px 800, colour #B86A00) / "Study streak".
   - "48 h" / "Total study time".
   - "1,240" / "Cards mastered".
   - "86%" / "Avg quiz score".
4. Badges card (padding 14, gap 10):
   - Header row: "Badges" (bold 15px) | "All 14" (13px, link colour #4A1FB8, bold).
   - Four badges in a row (flex 1 each, centred, gap 6, 11px 700 #5F5880). Each icon tile 52 x 52, radius 18:

| Badge | Tile bg | Icon colour | Icon | State |
|---|---|---|---|---|
| 7-day streak | #FFF0C7 | #9A5B00 | flame | earned |
| Perfect quiz | #DDF3EA | #157A53 | target (concentric circles) | earned |
| 1K cards | #F1EBFF | #3D1A9E | stacked cards | earned |
| Night owl | #F1EBFF, dashed 2px border #D2C5F5, border-box | #A89FC8 | lock | locked |

5. Menu card (padding 0 / 16). Rows (`mi`: row, gap 14, padding 13 / 0, font 700 15px #1F1147, top border #F0EAFF except first). Icon tile 38 x 38, radius 12, bg #F1EBFF, icon #3D1A9E:
   - Star icon: "Subscription", chevron-right (#A89FC8).
   - Help icon: "Help & legal", chevron-right.
6. Tab Bar at bottom, active "profile".

States shown: earned and locked badge. Not shown: edit mode, no avatar image (initials shown, which is the fallback), free (non-Pro) user (no Pro badge), loading.

Interactions:
- Settings gear: open Settings (43).
- "All 14": open full badge list (not designed).
- Badge tile: open badge detail (not designed).
- Subscription row: open Subscription (44).
- Help & legal row: open Help & legal (45).
- Avatar and name: no edit affordance in the design (open question).

Data:
- `getProfile(client)` in `packages/core/src/queries/profile.ts` returns the profile (name, school, year, major, avatar path).
- `avatarSignedUrl(client, avatarPath)` for the avatar image. `uploadAvatar` for changes.
- Stats: streak (`progress.ts`), total study time, cards mastered (flashcards), average quiz score (`quizzes.ts`).
- Badges: `packages/core/src/badges.ts`. Confirm the badge list has 14 entries and what locked means.
- Pro badge: `getEntitlement(client)` in `billing.ts`.
- Field "University · Sophomore · Pre-med" comes from onboarding answers (`completeOnboarding`). Confirm field names in `Profile`.

---

## 43 · Settings

Purpose: notification preferences, appearance, podcast voices and speed, and study defaults.

Layout, top to bottom (gap 12, padding 62 / 20 / 34):
1. Header row: back `ib` | H2 "Settings" | spacer 44.
2. Label "Notifications" (Label style).
3. Card (padding 0 / 16). Rows (`srow`: row, space-between, padding 12 / 0, font 600 14px, top border #F0EAFF except first):
   - "Daily study reminder": toggle ON. Aria "Daily study reminder, on".
   - "Reminder time": chip "6:00 PM" (height 32).
   - "Exam countdown alerts": toggle ON.
   - "Streak at risk": toggle ON.
   - "New study set ready": toggle OFF (aria "New study set ready, off").
4. Label "Appearance". Segmented control: "Light" (selected), "Dark", "System".
5. Label "Podcast voices". Card with rows:
   - "Host 1": value "Sam · warm" (text #4A1FB8, bold) and chevron-right 16px.
   - "Host 2": value "Jo · bright" and chevron-right.
   - "Default speed": chip "1.25×" (height 32).
6. Label "Study". Card with rows:
   - "Daily goal": value "30 min" (#4A1FB8 bold), no chevron.
   - "Default difficulty": value "Medium" (#4A1FB8 bold), no chevron.

Toggle style (`tg`): 50 x 30, radius 999, ON bg #3D1A9E, OFF bg #D6CDEE. Knob 24 x 24 circle #FFFFFF, 3px inset. ON knob at right, OFF knob at left.

States shown: mixed toggles (4 on, 1 off), Light selected. Not shown: Dark or System rendering, permissions denied for notifications.

Interactions:
- Back: previous screen.
- Toggles: update the setting immediately (assumed).
- Reminder time: time picker (not designed).
- Appearance segments: set theme (Light, Dark, System).
- Host 1 and Host 2 rows: voice picker (not designed).
- Default speed: speed picker (options not designed; the value 1.25× is shown).
- Daily goal and Default difficulty: pickers (not designed).

Data:
- `updateSettings(client, patch)` in `profile.ts` with `SettingsPatch` type. Confirm which keys exist for each row.
- Notifications: `packages/core/src/queries/notifications.ts` and `registerPushToken` / `unregisterPushToken` in `profile.ts`. Confirm whether the toggles map to notification preferences.
- Podcast voice names (Sam, Jo) and styles ("warm", "bright") match the hosts on the podcast generator (TutorPodcast file, 33).

---

## 44 · Subscription

Purpose: show current Pro plan, renewal, usage this month, and billing actions, including cancel.

Layout, top to bottom (gap 14, padding 62 / 20 / 34):
1. Header row: back `ib` | H2 "Subscription" | spacer 44.
2. Plan card (bg #3D1A9E, white text, column, gap 12, padding 16):
   - Row (space-between): left column: "CURRENT PLAN" (12px 800, #F5B81C), "Stoodley Pro · Yearly" (800 24px / 1.2). Right: Mascot size 64.
   - Line (13px, #D9CCFF): "Renews Jan 12, 2027 · [YOUR PRICE] / year".
   - Note: "[YOUR PRICE]" is an unresolved placeholder in the design. It must come from the store product price.
3. Label "Usage this month".
4. Usage card (padding 16, column gap 12). Rows (space-between, 14px 600, value bold on right):
   - "Uploads": "38 · unlimited"
   - "Tutor messages": "214 · unlimited"
   - "Lecture recording": "6 h 12 m"
   - "Podcasts generated": "9"
5. Action card (padding 0 / 16). Rows (`mi`, top border #F0EAFF except first; icon tile 38 x 38 bg #F1EBFF, icon #3D1A9E):
   - Change plan (arrows icon), chevron-right.
   - Payment method (card icon), value "App Store" (small), no chevron.
   - Restore purchases (rotate icon), chevron-right.
   - Billing history (receipt icon), chevron-right.
6. Spacer.
7. Secondary button `btn2` with text #B42318 and border #F6D2CF: "Cancel subscription".
8. Caption (small, centred): "You'll keep Pro until Jan 12, 2027."

States shown: Pro, yearly, active. Not shown: free user, cancelled (access ends), payment failed, trial, loading.

Interactions:
- Back: previous screen.
- Change plan: plan picker (not designed).
- Payment method: opens the store's payment management (not designed beyond the label).
- Restore purchases: restores store purchases (not designed).
- Billing history: list of invoices or receipts (not designed).
- Cancel subscription: cancel flow (not designed). Confirm the store policy (see open questions).

Data:
- `getEntitlement(client)` in `packages/core/src/queries/billing.ts`. `summarizeSubscription(entitlement, now)` returns the renewal date and status used for "Renews" and "until".
- `listBillingSubscriptions(client)`.
- `openBillingPortal(client, opts)` for the portal link. `startCheckout` is for purchase (paywall, not on this screen).
- `getUsage(client)` and `listPlanLimits(client)` in `usage.ts`. "unlimited" is a plan limit value. Lecture hours and podcast count show no limit on this screen.
- Price: not in `packages/core`. Must come from the store product.

---

## 45 · Help & legal

Purpose: quick answers, contact support, and legal pages.

Layout, top to bottom (gap 14, padding 62 / 20 / 34):
1. Header row: back `ib` | H2 "Help & legal" | spacer 44.
2. Greeting row (align flex-end, gap 12): Mascot size 70, then a bubble card (padding 12 / 14, radius 18 18 18 4, bold 14px): "How can I help you today?"
3. Search field (height 48, radius 999, bg #FFFFFF, 1.5px border #E2D8FB, padding 0 / 16, row gap 10): search icon, placeholder "Search help articles" (14px, #6E6790).
4. FAQ card (padding 0 / 16). Rows (`faq`, padding 14 / 0, top border #F0EAFF except first, column gap 6):

| Question (bold 14px) | Chevron | Answer (small, line 1.55) |
|---|---|---|
| What files can I upload? | up (expanded, 18px) | "PDFs, PowerPoint, Word docs, photos, audio (m4a, mp3, wav), video (mp4, mov) and YouTube links, up to 500 MB each." |
| Is my material private? | down (collapsed) | not written |
| How is my written test graded? | down (collapsed) | not written |
| Can I record lectures offline? | down (collapsed) | not written |

5. Primary button `btn` with message icon: "Contact support".
6. Legal card (padding 0 / 16):
   - Privacy policy (shield icon), chevron-right. First row, no top border.
   - Terms of service (document icon), chevron-right.
7. Version text (small, centred): "Stoodley 1.0.0".

States shown: first FAQ expanded, others collapsed. Not shown: search results, no results, offline.

Interactions:
- Back: previous screen.
- Search field: search help articles (not designed).
- FAQ rows: expand and collapse (one open at a time is assumed; not confirmed).
- Contact support: opens support form or chat (not designed).
- Privacy policy and Terms of service: open web pages (not designed).

Data:
- Help content is static or CMS content (not in `packages/core`).
- Version "1.0.0": read from app config (not hard-code in the design sense).
- The "500 MB" answer must match the real upload limit (`MAX_UPLOAD_BYTES`).

---

## Open questions (PlannerProfile)

1. Tab Bar has no Planner or Progress tab. Screen 40 (planner) shows the Home tab active. Screen 41 (progress) shows the Profile tab active. Decide the information architecture and which tab owns planner and progress.
2. Calendar legend "· exam days" has no swatch. Exam days appear as coloured day cells (10, 14, 17, 19). Confirm the rule: is the coloured cell an exam, a course study day, or both?
3. Subject colours (#2560CC, #157A53, #B0306F, #B8452B) are not in `packages/tokens` by name. Confirm they are added to tokens, or choose tokens for course colours.
4. Calendar: empty day, done state, overdue state and the day tap behaviour are not designed.
5. Session block tap behaviour (open quiz, flashcards or lesson) is not designed. Done toggle is not drawn.
6. Progress "This week" chip: the options and the picker are not designed.
7. Mastery bar colours (green, violet, amber) have no stated meaning. Confirm the thresholds, or use one colour.
8. Chart: no axis labels or value scale. Confirm whether to add a scale and a tooltip.
9. Profile: no edit name, avatar change or school field UI. Confirm where editing happens.
10. Badges: "All 14" is shown but only 4 badges are drawn. Confirm the badge list screen and what "locked" means.
11. Settings: time picker, voice picker, speed options, and daily goal and difficulty pickers are not designed. Settings toggle to preference mapping needs confirmation.
12. Settings: Appearance has Dark and System. No dark-mode artwork exists for these screens.
13. Subscription: "[YOUR PRICE] / year" is an unresolved placeholder. The price must come from the store.
14. Subscription: "Cancel subscription" is in-app, but the payment method is "App Store". Confirm the cancel path, and whether it links to store subscription management, before building.
15. Subscription: free user view, cancelled state, payment failure, and trial state are not designed.
16. Help: three of four FAQ answers are not written. The search has no results state.
17. Sub-screens 43, 44 and 45 have no Tab Bar, so they are pushed screens. Confirm this matches the navigator.
