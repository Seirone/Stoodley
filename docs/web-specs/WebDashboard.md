# Web spec: Dashboard

Source: `design/WebDashboard.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Dashboard" at x 0, y 0, 1440x1000, `expand: fill`, `is_interactive: true`). No design note exists for this artboard in `canvas.json`. Page `<title>`: "Stoodley web · Dashboard".

Components referenced: `WebSidebar` (active="dashboard"; spec in `WebSidebar.md`), `Mascot` (size 56 in the tutor card; spec lives in `docs/mobile-specs/Mascot.md`). Icons are inline SVG with the `.i` class (20x20, fill none, stroke currentColor, stroke-width 2, round caps and joins). Icon names are inferred.

## Frame and layout grid

| Item | Value |
|---|---|
| Frame | 1440 x 1000 artboard, `expand: fill`. Root `.app` has `min-height: 100vh`, so the page fills whatever viewport it is shown in. The layout is fluid, not a fixed 1440 canvas |
| Root | `display: flex; flex-wrap: wrap`, font Plus Jakarta Sans, colour #1F1147, bg #F8F5FF |
| Sidebar column (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, `border-right: 1px solid #E4DAFF`. Holds `WebSidebar` |
| Main (`.main`) | `flex: 999 1 560px`, `min-width: 0`, `box-sizing: border-box`, padding `28px clamp(16px,3vw,40px) 48px`, column flex, gap 24px. Background `linear-gradient(180deg,#EEE6FF 0,#F8F5FF 320px)` |
| Max content width | None. Main is fluid |
| Horizontal padding at 1440 | 40px each side (3vw = 43.2px, clamped to 40px). Minimum 16px (reached near 533px viewport) |
| Two-column area (`.cols`) | Flex wrap, gap 24px, `align-items: flex-start` |
| Main column (`.cm`) | `flex: 999 1 520px`, `min-width: 0`, column flex, gap 24px |
| Side column (`.cs`) | `flex: 1 1 300px`, `min-width: 0`, column flex, gap 24px |
| Exam grid and continue grid (`.grid`) | `grid-template-columns: repeat(auto-fit, minmax(210px, 1fr))`, gap 16px |
| Quick create grid | `repeat(2, minmax(0, 1fr))`, gap 10px (fixed 2 columns) |

Derived, not declared in CSS (estimates at a 1440 viewport, assuming a 240px sidebar and 40px padding): main content about 1120px wide; exam grid shows 4 cards in one row (about 265px each); main column about 796px, so the continue grid shows 3 cards in a row; side column about 300px. The columns wrap (side column drops below the main column) when the content width is under about 844px (520 + 24 + 300), which is a viewport under about 1000px. The sidebar stacks above the main column when the viewport is under about 800px (240 + 560).

## Shared chrome and tokens

| Role | Hex | In `@stoodley/tokens`? |
|---|---|---|
| Ink Violet (exam card 1, Start button, course chips, bars, send button, week bar) | #3D1A9E | Yes, `brand.inkViolet` |
| Stoodley Purple (greeting accent, Monday bar) | #8B45F5 | Yes, `brand.purple` |
| Tassel Gold (exam card 1 progress fill, sidebar Pro label) | #F5B81C | Yes, `brand.gold` |
| Heading ink | #2B1270 | No |
| Text ink (h2, body) | #1F1147 | No |
| Body text on the page | #4A4468 (`.p`) | No |
| Secondary text | #5F5880 (`.sm`, `.lbl`) | No |
| Link colour | #4A1FB8, hover #2B1270 | No |
| Page bg | #F8F5FF; main gradient #EEE6FF to #F8F5FF | No |
| Side bg / border | #EFE8FF / #E4DAFF | No |
| Card | bg #FFFFFF, border 1px #EEE7FF, radius 24, padding 20, shadow 0 8px 24px rgba(74,31,184,.05) | Radius 24 yes (`radius.card`); rest no |
| Pill button / secondary | Ink Violet fill / border 1.5px #E2D8FB | No |
| Chip | bg #FFFFFF, border 1.5px #E6DDFB, 600 13px, height 36, radius 999 | No |
| Icon button `.ib` | 44x44, radius 999, border 1px #EEE7FF, bg #FFFFFF, icon #2B1270 | No |
| Track / bar | #EDE6FF | No |
| Pale tile tints | #FDE3EE, #F1EBFF, #E1EBFD, #FDE4E4, #FFF0C7, #DDF3EA (icon colours #B0306F, #4A1FB8, #2560CC, #C02B2B, #8A5A00, #157A53) | No |

Typography:

| Class | Spec |
|---|---|
| `.h1` | 800 32px / 1.15, letter-spacing -0.025em, #2B1270, margin 0 |
| `.h2` | 800 18px / 1.3, #1F1147, margin 0 |
| `.p` | 15px / 1.55, #4A4468 |
| `.sm` | 13px, #5F5880 |
| `.lbl` | 12px 800, uppercase, letter-spacing .06em, #5F5880 (not used on this page) |
| Exam countdown number | 800 40px / 1.05, unit span 18px |
| Card title (`<b>`) | 15px, weight default bold (700) |
| Nav and links | 700 14px (`a` default in the page) |

Buttons and chips:

| Class | Spec |
|---|---|
| `.btn` | Inline-flex, centred, gap 8, height 46, padding 0 20px, radius 999, no border, 700 15px, bg #3D1A9E, text #FFFFFF, nowrap. Used at height 38 with padding 0 16px and 13px font for "Start" |
| `.btn2` | Defined in the page's style but not used on this page |
| `.chip` | Inline-flex, gap 6, height 36 (overridden to 30 in the plan, 32 in the tutor card, 44 for the streak), padding 0 14px, radius 999, bg #FFF, border 1.5px #E6DDFB, 600 13px, #2B1270, nowrap |
| `.ib` | 44x44, radius 999, border 1px #EEE7FF, bg #FFF, icon #2B1270, padding 0. Used at 38x38 (send, bg #3D1A9E) |
| `.search` | Flex, centred, gap 10, height 46, radius 999, bg #FFF, border 1.5px #E2D8FB, padding 0 18px, text #6E6790 14px, `flex: 1 1 260px`, `max-width: 440px`, box-sizing border-box |
| `.ck` | Check circle 24x24, radius 999. Done: bg #3D1A9E, white check. Pending `.ck.n`: bg #FFF, border 2px #D2C5F5 |
| `.tile` | 44x44, radius 16, centred, flex none. Overridden to 38x38 radius 12 in quick create |
| `.bar` | Height 8, radius 8, bg #EDE6FF, overflow hidden, `flex: 1` |

## Hover, focus and active states in the CSS

- Global page rules: `a { color: #4A1FB8; font-weight: 700 }` and `a:hover { color: #2B1270 }`. The hover colour change applies only to anchors without an inline `color`. Affected here: "Open planner", "View library", "Progress" (plain anchor text).
- Anchors with an inline colour do not change on hover: the Start button (#FFFFFF), the continue cards (`.cc`, inline #1F1147), the send button (inline colour #FFFFFF). Quick-create tiles (`.qa`) set their colour in a class (specificity 0,1,0), which the global `a:hover` (0,1,1) overrides, so their text turns #2B1270 on hover and no background change is drawn. See open questions.
- No hover style for cards, chips, icon buttons, the search field or the send button.
- No `:focus` or `:focus-visible` styles on the page.
- No pressed, selected or disabled styles beyond the done or pending plan rows.

## Elements

### Header (`.top`)

Flex, wrap, centred, gap 16px, `justify-content: space-between`.

| # | Element | Spec |
|---|---|---|
| 1 | Date line | `span.sm`, 700 weight. "Tuesday, December 1" |
| 2 | Greeting (`h1.h1`) | "Hi Maya, " then a span in #8B45F5: "ready to study?" |
| 3 | Right cluster | `.r`, `flex: 1 1 360px`, justify flex-end, wrap |
| 3a | Search (div, not an input) | `.search`. Magnifier icon, placeholder text "Search courses, notes, cards…", then a kbd badge "⌘K": 12px 800, #3D1A9E on #F1EBFF, padding 3px 8px, radius 8, margin-left auto |
| 3b | Streak chip | `.chip` height 44. Flame icon (stroke #F59E0B) then bold "12-day streak" |
| 3c | Notifications | `.ib` 44x44, bell icon, `aria-label="Notifications"`. No unread badge drawn |

### Exam countdown grid (`.grid`, 4 cards)

Each card: `.ex`, radius 24, padding 18, flex column, gap 4. Content in order: kicker (12px 800), count (800 40px/1.05, unit "days" 18px), date (13px), progress track (height 6, radius 6, margin-top 10), readiness line (12px).

| Card | Card bg | Text | Kicker | Count | Date | Track | Fill | Readiness |
|---|---|---|---|---|---|---|---|---|
| 1 | #3D1A9E | #FFFFFF (kicker, date, readiness #D9CCFF) | "CALCULUS I · FINAL" | 9 days | "Thu, Dec 10 · 2:00 PM" | rgba(255,255,255,.2) | #F5B81C, 72% | "72% exam-ready" |
| 2 | #DDF3EA | #0F4F36 | "BIOLOGY 101 · FINAL" | 13 days | "Mon, Dec 14 · 9:00 AM" | rgba(15,79,54,.15) | #157A53, 64% | "64% exam-ready" |
| 3 | #F9E1EE | #6E1D45 | "PSYCH 110 · FINAL" | 16 days | "Thu, Dec 17 · 11:00 AM" | rgba(110,29,69,.15) | #B0306F, 48% | "48% exam-ready" |
| 4 | #FFE9DC | #7A2E1B | "HIST 120 · ESSAY EXAM" | 18 days | "Sat, Dec 19 · 10:00 AM" | rgba(122,46,27,.15) | #B8452B, 35% | "35% exam-ready" |

Track fill width is the readiness percentage. The cards have no links.

### Two-column body (`.cols`)

#### Main column (`.cm`)

**A. Today's study plan** (`.card`)

| # | Element | Spec |
|---|---|---|
| A1 | Header (`.sb`) | `h2.h2` "Today's study plan". Sub `span.sm`: "2 of 4 done · 40 min left · built around your exams". Link right: "Open planner" to `WebPlanner.dc.html`, 14px |
| A2 | Plan list | Margin-top 12. Four rows (`.pl`): flex, centred, gap 14, padding 14px 0, border-top 1px #F0EAFF, wrap |
| A3 | Row check | `.ck` (see row table) |
| A4 | Time | `.tm`: width 72, 13px 800, #5F5880, flex none |
| A5 | Title | Flex 1, min-width 200px, 15px |
| A6 | Course chip | `.chip` height 30 with tinted bg and border (see row table) |
| A7 | Start | Row 3 only. `.btn` anchor to `WebQuiz.dc.html`, height 38, padding 0 16px, 13px, text #FFFFFF |

Rows:

| Time | State | Check | Title | Title style | Chip |
|---|---|---|---|---|---|
| 3:00 PM | done | filled #3D1A9E | "Flashcards · Cellular Respiration" | 15px, #6E6790, line-through | "Biology 101", bg #DDF3EA, border #DDF3EA, text #0F4F36 |
| 3:30 PM | done | filled #3D1A9E | "Quiz · Derivative rules · scored 80%" | 15px, #6E6790, line-through | "Calculus I", bg #E1EBFD, border #E1EBFD, text #1D4FA8 |
| 5:00 PM | pending | `.ck.n` white, 2px #D2C5F5 | "Written test · Limits & continuity · 20 min" | 15px 700, #1F1147 | none. "Start" button to WebQuiz |
| 7:30 PM | pending | `.ck.n` | "Lesson · Working memory · 20 min" | 15px 700, #1F1147 | "Psychology", bg #F9E1EE, border #F9E1EE, text #6E1D45 |

**B. Continue where you left off** (section, not a card; gap 14)

| # | Element | Spec |
|---|---|---|
| B1 | Header (`.sb`) | `h2.h2` "Continue where you left off". Link right "View library" to `WebLibrary.dc.html`, 14px |
| B2 | Card grid | `.grid`, 3 cards. Each `.cc` anchor: bg #FFF, border 1px #EEE7FF, radius 22, padding 16, flex column, gap 10, text #1F1147, weight 500 |

Cards:

| Card | Link | Tile bg / icon | Title (`<b>` 15px) | Sub (`.sm`) | Bar fill |
|---|---|---|---|---|---|
| 1 | `WebFlashcards.dc.html` | #FDE3EE / #B0306F (cards icon) | "Krebs Cycle deck" | "Biology 101 · 18 of 40 cards" | 45%, #B0306F |
| 2 | `WebTutor.dc.html` | #FFF0C7 / #8A5A00 (graduation cap) | "How Memory Works" | "Psychology lesson · part 2 of 5" | 35%, #C98A00 |
| 3 | `WebNotes.dc.html` | #DDF3EA / #157A53 (headphones) | "Cellular Respiration podcast" | "Biology 101 · 3:42 of 10:15" | 36%, #157A53 |

#### Side column (`.cs`)

**C. Quick create** (`.card`, flex column, gap 14)

- Heading `h2.h2` "Quick create".
- 2-column grid of four `a.qa` tiles: flex column, align flex-start, gap 10, padding 14, radius 20, bg #FFF, border 1px #EEE7FF, 700 14px, #1F1147, left aligned. Each has a 38x38 icon tile (radius 12).

| Label | Tile bg / icon | Link |
|---|---|---|
| Upload PDF | #FDE3EE / #B0306F (file) | `WebCreate.dc.html` |
| Record lecture | #FDE4E4 / #C02B2B (microphone) | `WebLecture.dc.html` |
| YouTube link | #E1EBFD / #2560CC (play in frame) | `WebCreate.dc.html` |
| Add notes | #FFF0C7 / #8A5A00 (pencil) | `WebCreate.dc.html` |

**D. Tutor prompt** (`.card`, bg #F1EBFF, border #E4DAFF, flex column, gap 12)

| # | Element | Spec |
|---|---|---|
| D1 | Header row (`.r`) | Mascot 56, then text block: "Stuck on something?" (`b`, 16px, #2B1270) and `.sm` "Your tutor knows all 4 courses." |
| D2 | Prompt field (div) | `.r`, gap 8, height 50, bg #FFF, radius 999, padding 0 6px 0 18px, border 1.5px #E2D8FB. Placeholder "Ask the AI Tutor…" 14px #6E6790, flex 1 |
| D3 | Send | `a.ib` 38x38, bg #3D1A9E, text #FFF, no border, `aria-label="Send"`, paper-plane icon 17x17. Link to `WebTutor.dc.html` |
| D4 | Suggestion chips | `.r`, wrap, gap 8. Chips height 32: "Explain the chain rule", "Quiz me on Krebs". Not links in the markup |

**E. This week** (`.card`, flex column, gap 12)

| # | Element | Spec |
|---|---|---|
| E1 | Header (`.sb`) | `h2.h2` "This week". Link right "Progress" to `WebPlanner.dc.html` |
| E2 | Bar chart | `.r`, `align-items: flex-end`, gap 8, height 90. Seven equal columns (`flex: 1`), each a bar (width 100%, radius 8) above a label (`.sm` 700) |
| E3 | Bars | M: 62px, #8B45F5. T: 40px, #3D1A9E. W, T, F, S, S: 6px, #E2D8FB. Labels "M T W T F S S" (the second T label is #1F1147, the rest #5F5880) |
| E4 | Caption | `.sm` "1 h 40 m studied · goal 30 min / day" |

The bar heights are fixed pixel values, not proportional to minutes. The chart has no axis or goal line.

## Interactions

| From | Control | To |
|---|---|---|
| Header | Search | Not drawn (div). Scope: "courses, notes, cards" per placeholder |
| Header | ⌘K badge | Keyboard shortcut for search (not specified) |
| Header | Streak chip | Not drawn |
| Header | Notifications | Not drawn |
| Exam cards | Any | None (no links) |
| Plan row 3 | Start | `WebQuiz.dc.html` |
| Plan | Open planner | `WebPlanner.dc.html` |
| Continue cards | Each | Flashcards, Tutor, Notes (see table) |
| Continue | View library | `WebLibrary.dc.html` |
| Quick create | Upload PDF, YouTube link, Add notes | `WebCreate.dc.html` |
| Quick create | Record lecture | `WebLecture.dc.html` |
| Tutor card | Send | `WebTutor.dc.html` |
| Tutor card | Suggestion chips | Not drawn |
| This week | Progress | `WebPlanner.dc.html` |
| Sidebar | All items | See `WebSidebar.md` |

## States shown

- Populated only, with sample data (Maya Reyes, four exams, four plan items, three continue items, 12-day streak).
- Plan rows: two done, two pending (one with Start).
- No empty, loading or error state. No "all done" or "no exams" state.
- No responsive state drawn. Only the 1440 artboard.

## Data

| Element | Query / source |
|---|---|
| Greeting, first name | `getDashboard` (`full_name`, `today`) |
| Date line | `getDashboard.today` (formatted), not a stored field |
| Streak chip | `getDashboard.current_streak` (`best_streak` not shown) |
| Exam cards (name, date, course, colour, readiness) | `getDashboard.upcoming_exams` (`name`, `starts_at`, `has_time`, `course_name`, `course_code`, `course_color`, `readiness`) |
| Plan list, sub line "2 of 4 done · 40 min left" | `getDashboard.today_sessions` (`title`, `kind`, `duration_minutes`, `done`, `start_time`, `course_name`, `course_color`, `study_set_id`). The "40 min left" is the sum of durations not done (derived) |
| Continue cards | `getDashboard.continue` (`StudySetOverview[]`: `title`, `course_name`, `kind`, `progress_count`, `item_count`, `duration_seconds`, `key_term_count`) |
| This week bars and caption | `getProgress({ days: 7 })` (`daily[].minutes`, `total_minutes`). Goal from `getDashboard.daily_goal_minutes` |
| Tutor card "knows all 4 courses" | `listCourses` count (derived) |
| Start, Suggestion chips | Start: `WebQuiz` route. Chips: not in core, see open questions |
| Search | Not in core queries drawn here; search across courses, notes and cards is not a single query in `packages/core/src/queries/` |

## Open questions

1. Continue cards: "Krebs Cycle deck" (Flashcards), "How Memory Works" (a Psychology lesson, linked to the tutor), "Cellular Respiration podcast" (linked to Notes). Confirm the link target per item kind, and the rule that picks three items (the query returns `continue` with no limit stated).
2. Calculus I exam card uses the Ink Violet background #3D1A9E, while the sidebar and the Calculus I course colour are #2560CC. The other three cards use their course tint. Confirm whether exam cards must use `courses.color`, and what the tint is derived from (no tint tokens exist).
3. The date line is static "Tuesday, December 1". Confirm the format and the timezone used for "today" (`getDashboard.today`).
4. The "This week" bars are fixed heights (62, 40, 6 px), not scaled to minutes, and there is no goal line. Confirm the chart type and scale (minutes per day vs `daily_goal_minutes`).
5. "1 h 40 m studied · goal 30 min / day" mixes a weekly total with a daily goal. Confirm the caption wording.
6. The "Written test" row has no course chip, while the other three rows do. Confirm whether every row shows its course.
7. Start appears only on the pending written test. Confirm whether pending items get an action on every row (Start for quizzes and tests, open for lessons and flashcards).
8. Search is a div with a ⌘K badge. Confirm it is an input, its scope (courses, notes, cards), and whether the shortcut is part of the product.
9. Tutor card: the prompt field is a div, and the send icon links to the tutor page. Confirm whether typing here sends a message on the dashboard or only opens the tutor.
10. Suggestion chips ("Explain the chain rule", "Quiz me on Krebs") have no link. Confirm whether they start a tutor thread.
11. Notifications bell has no unread count. Confirm the badge rule and where it links.
12. Quick create: "Upload PDF" and "YouTube link" both go to `WebCreate.dc.html`. Confirm whether these should preselect the upload type.
13. Responsive: no breakpoints are declared. The layout reflows through flex-wrap, `auto-fit` grids and `clamp()`. Confirm the target widths and whether the side column moves below the main column on tablet.
14. Hover and focus: the only hover rule is the global link colour. Cards, chips, icon buttons and the search field have none, and no focus styles exist. Confirm the states the designer intends.
15. Quick-create tiles (`.qa`): the global `a:hover` changes their text colour to #2B1270 on hover, and nothing else changes. Confirm the intended hover (background, border or lift).
16. Exam countdown: the card shows "9 days" with date "Thu, Dec 10 · 2:00 PM". Confirm the rounding rule (calendar days or 24-hour periods) and whether the card shows hours when under one day.
