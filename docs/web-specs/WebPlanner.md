# Web spec: Planner and progress (design file WebPlanner)

Source: `design/WebPlanner.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Planner & progress" at x 1560, y 4480, 1440x1000, `expand: fill`, interactive). No design note in `canvas.json` for this artboard.

Components referenced: `WebSidebar` (`docs/web-specs/WebSidebar.md`, `active="planner"`, hint 100% x 1000px), `Mascot` (size 44, see `docs/mobile-specs/Mascot.md`). The mobile counterpart is `docs/mobile-specs/PlannerProfile.md`.

## Page frame and grid

| Item | Value |
|---|---|
| Reference frame | 1440 x 1000. Page is fluid: `.app` has `min-height: 100vh` |
| Root (`.app`) | flex, wrap, min-height 100vh, font `'Plus Jakarta Sans', system-ui, sans-serif`, colour #1F1147, bg #F8F5FF |
| Sidebar wrapper (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, `border-right: 1px solid #E4DAFF`. Holds `WebSidebar` |
| Main (`.main`) | `flex: 999 1 560px`, min-width 0, padding `24px clamp(16px, 3vw, 32px) 40px`, box-sizing border-box, column, gap 22 |
| Week card (`.card.wk`) | padding 16, `overflow-x: auto` (horizontal scroll on the card, not the page) |
| Week grid (`.wg`) | grid, `repeat(7, minmax(110px, 1fr))`, gap 10, `min-width: 820px` |
| Stats grid (`.stats`) | grid, `repeat(auto-fit, minmax(200px, 1fr))`, gap 16 |
| Chart row (`.cols`) | flex, wrap, gap 20, align stretch |
| Chart card | `flex: 1.4 1 420px`, min-width 0 |
| Mastery card | `flex: 1 1 300px`, min-width 0 |
| Max content width | None |

Derived at 1440 (verify in browser): main about 1200px, content about 1136px after 32px side padding. The week card content is about 1104px, so seven columns are about 149px each (above the 110px minimum), and the grid does not scroll. The 820px `min-width` makes the week grid scroll inside its card at content widths below about 820px. The four stat cards sit in one row at this width. The chart card and mastery card sit side by side (420 and 300 basis, 20 gap).

Sidebar width conflict: the wrapper's basis is 240px. `WebSidebar.dc.html` is authored at 260px (canvas artboard w 260). Confirm with the sidebar spec.

## Design tokens (as used on this screen)

| Role | Value |
|---|---|
| Ink (body) | #1F1147 |
| Heading ink | #2B1270 |
| Secondary text | #5F5880 |
| Ink Violet (today column, streak card, Re-plan button, quiz line) | #3D1A9E |
| Today header text | #D9CCFF (label), #fff (date) |
| Lavender (rest day, month button border) | #F1EBFF / #E2D8FB |
| Chart grid | #F0EAFF |
| Bar track | #EDE6FF |
| Streak icon | #F5B81C (fill and stroke, Tassel Gold) |
| Session block palettes (bg / text) | Calculus #E1EBFD / #163E86; Biology #DDF3EA / #0F4F36; Psychology #F9E1EE / #6E1D45; History #FFE9DC / #7A2E1B; Rest day #F1EBFF / #3D1A9E |
| Course legend dots | Calculus #2560CC, Biology #157A53, Psychology #B0306F, History #B8452B |
| Quiz line | #3D1A9E |
| Written test line | #F5A524 (dashed) |
| Bar fills | Calculus #2560CC, Biology #157A53, Psychology #B0306F, History #B8452B |
| Written test highlight ring | box-shadow `0 0 0 2px #3D1A9E` |
| Card border | #EEE7FF; shadow `0 8px 24px rgba(74,31,184,.05)` |
| Link | #4A1FB8, hover #2B1270 |

Typography: Plus Jakarta Sans. Baloo 2 loaded, unused here.

| Class / role | Spec |
|---|---|
| Page title (h1) | "Study plan", 800 30px / 1.15, letter-spacing -0.025em, #2B1270, margin 0 |
| Subtitle | `.sm` at 15px, margin 4px 0 0 |
| Section heading (h2) | "Progress", 800 22px / 1.2, #2B1270, margin 4px 0 0 |
| Day header | 12px 800 #5F5880; the number is `b` 20px #1F1147 |
| Session block title | `b` 13px; meta 12px |
| Big stat | 800 28px / 1.15, #2B1270 |
| Streak number | 800 28px / 1.1, #fff |
| Panel titles (b) | 16px |
| Legend | 12px 700 #5F5880 |

Shared primitives (defined in this file's `<style>`):

| Class | Spec |
|---|---|
| `.btn` | inline-flex, centred, gap 8, height 44, padding 0 18px, radius 999, no border, 700 14px, bg #3D1A9E, #fff, nowrap |
| `.btn2` | as `.btn`, border 1.5px #E2D8FB, bg #fff, text #2B1270 |
| `.ib` | 40x40, radius 999, border 1px #EEE7FF, bg #fff, colour #2B1270, padding 0 |
| `.card` | bg #fff, border 1px #EEE7FF, radius 24, padding 20, shadow as above |
| `.dh` | day header: flex column, centred, gap 2, padding 8px 0, radius 16 |
| `.dh.t` | today: bg #3D1A9E, colour #D9CCFF; `b` #fff |
| `.day` | column, gap 8, min-height 250 |
| `.s` | session block: radius 14, padding 10, column, gap 2, 12px |
| `.dn` | done: opacity .6, text-decoration line-through |
| `.bar` / fill | height 8, radius 8, bg #EDE6FF, overflow hidden |
| `.i` icon | 20x20, stroke currentColor, stroke-width 2, round caps and joins |

Hover, focus and active: the only hover rule is `a:hover { color: #2B1270 }`. No hover or focus styles for `.btn`, `.btn2`, `.ib`, session blocks, or the week grid. The `.ex` (dashed, exam) class is defined in the CSS but not used in the markup. See open questions.

## Screen: Planner and progress (week of Nov 30 to Dec 6)

### Header (`.sb`)

| Order | Element | Spec |
|---|---|---|
| 1 | Title block | h1 "Study plan" (see tokens). Subtitle `.sm` 15px, margin 4px 0 0: "Auto-built around 4 exams · 30 min daily goal" |
| 2 | Controls (`.r`, gap 8, wrap) | `.ib` 40x40 aria "Previous week" (chevron-left). Date range "Nov 30 – Dec 6", b 15px. `.ib` 40x40 aria "Next week" (chevron-right). `.btn2` "Month" (44px). `.btn` "Re-plan" with sparkle icon (M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z) |

### Week card (`.card.wk`)

Header row: day columns, 7 across. Day header `.dh` (column, centred, gap 2, padding 8px 0, radius 16): weekday in 12px 800 (MON, TUE, WED, THU, FRI, SAT, SUN), date in `b` 20px #1F1147. Today (TUE, 1) uses `.dh.t`.

| Day | Blocks (in order, `.s` class unless noted) |
|---|---|
| MON 30 | "Glycolysis cards" · "Bio · 15m" (done, `.dn`, bg #DDF3EA / #0F4F36). "Lesson part 1" · "Psych · 20m" (done, bg #F9E1EE / #6E1D45) |
| TUE 1 (today) | "Krebs flashcards" · "Bio · 15m" (done, green). "Derivatives quiz" · "Calc · 10m" (done, blue). "Written test · Limits" · "Calc · 20m · 5 PM" (blue, not done, ring `0 0 0 2px #3D1A9E`). "Working memory" · "Psych · 20m" (pink) |
| WED 2 | "Chain rule drill" · "Calc · 25m" (blue). "ETC podcast" · "Bio · 10m" (green) |
| THU 3 | "Related rates quiz" · "Calc · 20m" (blue). "WWI notes review" · "History · 15m" (orange, #FFE9DC / #7A2E1B) |
| FRI 4 | "Written test · ETC" · "Bio · 20m" (green). "Memory flashcards" · "Psych · 15m" (pink) |
| SAT 5 | "Full mock exam" · "Calc · 60m" (blue) |
| SUN 6 | "Rest day" · "Light review only" (bg #F1EBFF, text #3D1A9E) |

Each block: title `b` 13px, meta line 12px ("course · duration" with optional time). Done blocks: opacity .6, line-through (the Mon and Tue done blocks are four in total).

Legend (`.r`, gap 16, wrap, margin-top 14, 12px 700 #5F5880). Each item has a 10x10 square swatch (radius 4):
- "Calculus I · final Dec 10" (#2560CC)
- "Biology 101 · Dec 14" (#157A53)
- "Psychology · Dec 17" (#B0306F)
- "History · Dec 19" (#B8452B)

### Progress section

| Order | Element | Spec |
|---|---|---|
| 3 | Heading (h2) | "Progress", 800 22px / 1.2, #2B1270, margin 4px 0 0 |
| 4 | Stats grid (`.stats`) | Four cards (`.card`). See rows 4a to 4d |
| 4a | Streak card (`.card`, bg #3D1A9E, border #3D1A9E, colour #fff, row, centred, gap 14) | Icon 40x40, colour and fill #F5B81C (flame path). Text: "12 days" (800 28px / 1.1), "Study streak · best 19" (13px #D9CCFF) |
| 4b | Hours card | Big "6h 40m" (`.big`). `.sm` "Studied this week · +1h 10m" |
| 4c | Quiz score card | Big "86%". `.sm` "Avg quiz score · last 10" |
| 4d | Cards card | Big "312". `.sm` "Cards reviewed this week" |
| 5 | Chart row (`.cols`) | Two cards side by side (see rows 5a and 5b) |
| 5a | Score chart card (`.card`, column, gap 12, flex 1.4 1 420px) | Header (`.sb`): b 16px "Quiz & test scores over time", `.sm` 700 "Oct – Dec" |
| 5a-i | Chart (`svg`, viewBox 0 0 600 170, width 100%, height 170, role img) | Aria: "Quiz scores rose from 62% to 86% and written test scores from 55% to 74% over eight weeks". Gridlines (#F0EAFF, 1px) at y 20, 75, 130. Axis labels 11px #5F5880 at "100" (y 24), "75" (y 79), "50" (y 134). Quiz line: #3D1A9E, 3.5px, round caps, through (40,103) … (590,46). Written test line: #F5A524, 3.5px, dashed (dasharray "2 8"), through (40,119) … (590,77). End dots: r 6 at (590,46) #3D1A9E and (590,77) #F5A524 |
| 5a-ii | Legend (`.r`, gap 18, 12px 700 #5F5880) | Swatch 16x3 #3D1A9E "Quizzes 86%". Swatch 16x3 #F5A524 "Written tests 74%" (solid swatch, dashed line) |
| 5b | Mastery card (`.card`, column, gap 12, flex 1 1 300px) | Title b 16px "Mastery by course". Four rows, each a column (gap 6): label row (`.sb sm`, 700, #1F1147): name left, percent right. Bar (`.bar`, 8px, #EDE6FF) with fill: "Calculus I" 72% #2560CC; "Biology 101" 64% #157A53; "Intro to Psychology" 48% #B0306F; "World History" 35% #B8452B |
| 5b-i | Footer (`.r`, gap 10, margin-top 4) | Mascot 44 (hint 44px,44px). `.sm` line-height 1.5: "Weakest topic: " + b (#1F1147) "Electron transport chain" + ". Added to Friday." |

### Interactions

| From | Control | Result |
|---|---|---|
| Previous / next week | Click | Move the week range by 7 days. The week label updates |
| Month | Click | Switch to month view (`getPlannerMonth`). Not drawn |
| Re-plan | Click | Request a replan job (`requestReplan`). Async. No pending state drawn |
| Session block | Click (not drawn) | Open the session, or toggle done (`toggleSessionDone`). The `dn` class shows done state |
| Legend | Click | Not interactive in markup |
| Stats, charts | Hover | No tooltip or hover states drawn. SVG points have no handlers |
| Week card | Horizontal scroll | Scrolls inside the card when narrower than 820px |

### Data

| UI element | Likely query / type |
|---|---|
| Week grid, blocks, done state | `getPlannerRange(client, fromDay, toDay)` returns `{ sessions: StudySession[], exams: Exam[] }`. Done state from `StudySession.done` (confirm field) |
| Month view | `getPlannerMonth(client, year, month)` |
| Toggle done | `toggleSessionDone(client, id, done)` |
| Re-plan | `requestReplan(client)` returns `{ job_id }`. Plan from `getStudyPlan(client)` (`StudyPlan`, with insights) |
| Exam legend (names and dates) | `Exam` rows from `getPlannerRange` (`exams`), colour from course |
| "4 exams", "30 min daily goal" | `getDashboard` (`upcoming_exams`, `daily_goal_minutes`) or `getStudyPlan` insights (confirm) |
| 12 days, best 19 | `getProgress(client, { days })` `current_streak`, `best_streak` |
| 6h 40m, +1h 10m | `getProgress` `total_minutes`, and `daily[]` for the week and last week (derived) |
| 86% avg quiz, last 10 | `getProgress` `quiz_avg` (confirm "last 10" window) |
| 312 cards | `getProgress` `cards_reviewed` (window: this week) |
| Score chart lines | `getProgress` `score_history` (`kind` quiz / written_test, `score_percent`, `finished_at`) |
| Mastery by course | `getProgress` `topic_mastery` is per topic. Course-level figures need aggregation (confirm) |
| "Weakest topic" | Lowest entry in `topic_mastery`, and a planner session added for Friday |

### States shown

- Full week populated, four exams listed, streak and progress populated.
- Not drawn: empty week (no plan yet), replan running, month view, session detail or toggle, empty progress (first week), loading, error, no exams.

## Open questions

1. The week range "Nov 30 – Dec 6" puts Tue 1 as today (`.dh.t`), but the current date is Dec 2 in the project. Confirm whether this is a static sample or the highlight should follow the real date.
2. Mastery is "by course" in the title, but `Progress.topic_mastery` is per topic. Confirm how course mastery is computed (average, weighted by topic count, or from a separate field).
3. The score chart's axis is drawn with gridlines at 100 (y 20), 75 (y 75) and 130 (y 130), so 55px per 25 points. On that scale the start and end points match the labels for the written test (y 77 gives about 74%) and the first quiz point (y 103 gives about 62%). The final quiz point at y 46 gives about 88%, not 86%. Confirm whether the endpoint or the label is correct.
4. The chart has no x-axis labels (weeks or dates). The aria label says "over eight weeks", and "Oct – Dec" is the only range text. Confirm the axis.
5. "Written test · Limits" is shown on Tue at 5 PM with a highlight ring, but the ring is not explained. Confirm what the ring means (next up, due, or conflict).
6. Session blocks have no drawn click or done toggle. Confirm the interaction (tap to open, checkbox to mark done).
7. "Month" has no drawn state. Confirm whether it switches the week grid to month, or opens a separate page.
8. The mastery card's "Weakest topic" links to Friday's written test ("Added to Friday"). Confirm whether the plan adds it automatically or the user accepts it.
9. Stats cards: confirm the time windows ("this week", "last 10", "best"). `Progress` takes `days` as an argument.
10. Button height is 44px here, against 46px on the Tutor and Lecture screens and 52px on the Quiz screen. Confirm one web button size.
11. The `.ex` (dashed) exam-block class is defined but unused. Confirm whether exam days should show it.
