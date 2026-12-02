# Web spec: Library

Source: `design/WebLibrary.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Library" at x 1560, y 1120, 1440x1000, `expand: fill`, `is_interactive: true`). No design note in `canvas.json`. Page `<title>`: "Stoodley web · Library".

Components referenced: `WebSidebar` (active="library"; spec in `WebSidebar.md`), `Mascot` (size 64 in the dashed "Make something new" tile; spec in `docs/mobile-specs/Mascot.md`). Icons are inline SVG with class `.i` (20x20, stroke currentColor, stroke-width 2). Icon names are inferred.

## Frame and layout grid

| Item | Value |
|---|---|
| Frame | 1440 x 1000 artboard, `expand: fill`. Root `.app` `min-height: 100vh`, fluid |
| Root | Flex, wrap, font Plus Jakarta Sans, colour #1F1147, bg #F8F5FF |
| Sidebar (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, border-right 1px #E4DAFF. Holds `WebSidebar` (active library) |
| Main (`.main`) | `flex: 999 1 560px`, `min-width: 0`, padding `28px clamp(16px,3vw,40px) 48px`, column flex, gap 22px, `box-sizing: border-box`, bg `linear-gradient(180deg,#EEE6FF 0,#F8F5FF 320px)` |
| Max content width | None |
| Header row (`.sb`) | Flex, space-between, wrap, gap 12. Title block left, search and view toggle right |
| Filter row (`.sb`) | Flex, space-between, wrap. Type chips left, dropdown chips right |
| Item grid (`.grid`) | `repeat(auto-fill, minmax(250px, 1fr))`, gap 16px. No column count is fixed |

Derived (estimate at 1440 with a 240px sidebar and 40px padding): main content about 1120px wide, so `auto-fill` gives 4 columns (4 x 250 + 3 x 16 = 1048 fits; 5 would need 1298). Column count steps down at content widths of about 1048px (4 to 3 columns), 782px (3 to 2) and 516px (2 to 1), with the minimum tile at 250px and gap 16px. The sidebar stacks above the main column below about 800px viewport.

## Shared chrome and tokens

| Role | Hex | In `@stoodley/tokens`? |
|---|---|---|
| Ink Violet (selected chip, selected view toggle, Flashcards badge text on pink, Notes badge, dashed card title) | #3D1A9E | Yes, `brand.inkViolet` |
| Heading ink (h1) | #2B1270 | No |
| Text ink (item title, body) | #1F1147 | No |
| Secondary text | #5F5880 | No |
| Search field placeholder | #6E6790 | No |
| Search and toggle border | #E2D8FB | No |
| Chip border | #E6DDFB | No |
| Item card | bg #FFF, border 1px #EEE7FF, radius 24, padding 18, shadow 0 8px 24px rgba(74,31,184,.05) | Radius 24 yes (`radius.card`) |
| Dashed "Make something new" card | border 2px dashed #C9B8F5, bg #FBF9FF, no shadow | No |
| Track | #EDE6FF | No |
| Course dot colours | #157A53 (Biology 101), #2560CC (Calculus I), #B0306F (Intro to Psychology), #B8452B (World History) | No (per-course, `courses.color`) |
| Type badge pairs | See Elements table | No |

Typography:

| Class | Spec |
|---|---|
| `.h1` | 800 32px / 1.15, -0.025em, #2B1270, margin 0 |
| Subtitle | `p.sm`, 15px, margin 4px 0 0: "64 study items across 4 courses" |
| Item title (`b`) | 16px, bold |
| Type badge (`.ty`) | 11px 800, padding 4px 10px, radius 999 |
| Course line (`.cd`) | 12px 700, #5F5880, inline-flex, gap 6 |
| Item meta (`.sm`) | 13px, #5F5880 |
| Chip | 600 14px, #2B1270 (larger than the 13px chips on the Dashboard and Course hub) |
| Search | 14px, #6E6790 |
| Dashed card title | 15px bold, #3D1A9E |

Controls:

| Class | Spec |
|---|---|
| `.search` | Flex, centred, gap 10, height 46, radius 999, bg #FFF, border 1.5px #E2D8FB, padding 0 18px, text #6E6790 14px, `flex: 1 1 260px`, `max-width: 420px`, box-sizing border-box. A div, not an input |
| `.vt` (view toggle) | Flex, bg #FFF, border 1.5px #E2D8FB, radius 999, padding 3. Buttons 38x34, radius 999, transparent, text #5F5880, centred icon 18px. Selected `.s`: bg #3D1A9E, text #FFF |
| `.chip` | Inline-flex, gap 6, height 38, padding 0 16px, radius 999, bg #FFF, border 1.5px #E6DDFB, 600 14px, #2B1270, nowrap |
| `.chip.on` | bg #3D1A9E, border #3D1A9E, text #FFF |
| Dropdown chip | `.chip` with a chevron-down icon 16px inside, after the label. Not a native select |
| `.ib` | 40x40, radius 999, border 1px #EEE7FF, bg #FFF. Defined in the file but not used on this page |
| `.tile` | 44x44, radius 16, centred, flex none |
| `.ty` (badge) | 11px 800, padding 4px 10px, radius 999 |
| `.bar` | Height 6, radius 6, bg #EDE6FF, overflow hidden. Width is the full item width |
| `.cd span` (course dot) | 8x8, radius 3 |

## Hover, focus and active states in the CSS

- Global `a { color: #4A1FB8; font-weight: 700 }` and `a:hover { color: #2B1270 }` apply to every item card, because each item is an anchor. The item class sets `color: #1F1147` and `font-weight: 500`. The class (0,1,0) beats `a` (0,0,1) so the base colour is #1F1147. On hover, `a:hover` (0,1,1) wins, so the card text turns #2B1270. No background, border or shadow change is drawn. The bold titles (`b`) keep weight 700.
- The dashed "Make something new" card uses the same `.it` class, so it gets the same hover text colour.
- Chips and dropdown chips: no hover or focus styles.
- View toggle buttons: no hover, pressed or focus style. Selected state `.s` only.
- Search field: no hover or focus style (it is a div).
- No `:focus` or `:focus-visible` styles on the page.

## Elements

### Header (`.sb`)

| # | Element | Spec |
|---|---|---|
| 1 | Title block | `h1.h1` "Library" (32px). Subtitle `p.sm` (15px, margin 4px 0 0): "64 study items across 4 courses" |
| 2 | Right cluster (`.r`) | `flex: 1 1 360px`, justify flex-end, wrap, gap 12 |
| 2a | Search | `.search` with magnifier icon (20px) and placeholder "Search your library" |
| 2b | View toggle (`.vt`) | Two buttons. Grid icon (four squares, 18px) with `aria-label="Grid view"`, selected `.s`. List icon (three lines with dots, 18px) with `aria-label="List view"` |

### Filter row (`.sb`, flex wrap)

Left group (`.r`, gap 8, wrap) of type chips. All chips are `.chip` (height 38):

| Chip | Selected | Count |
|---|---|---|
| All | Yes (`.on`) | 64 |
| Notes | No | 14 |
| Flashcards | No | 12 |
| Quizzes | No | 11 |
| Tests | No | 6 |
| Podcasts | No | 8 |
| Lessons | No | 5 |
| Videos | No | 8 |

Right group (`.r`, gap 8): two dropdown chips, each with a chevron-down icon (16px):

| Chip | Text |
|---|---|
| Course filter | "All courses" |
| Sort | "Recent" |

The chip counts add up: 14 + 12 + 11 + 6 + 8 + 5 + 8 = 64.

### Item grid (`.grid`)

Each item is an anchor `.it` (bg #FFF, border 1px #EEE7FF, radius 24, padding 18, flex column, gap 10, shadow 0 8px 24px rgba(74,31,184,.05)). Layout inside: top row (`.sb`) with a 44x44 icon tile (radius 16) and a type badge; then the title (`b` 16px); then a course line (`.cd`) with a coloured dot; then an optional progress bar (`.bar`); then a meta line (`.sm`).

| # | Link | Tile bg / icon colour | Badge text (bg / text) | Title | Course line (dot) | Progress fill | Meta |
|---|---|---|---|---|---|---|---|
| 1 | `WebFlashcards.dc.html` | #FDE3EE / #B0306F (cards) | "Flashcards" (#FDE3EE / #8E2259) | Krebs Cycle | Biology 101 · 40 cards (#157A53) | 45%, #B0306F | "45% known · studied 2h ago" |
| 2 | `WebNotes.dc.html` | #F1EBFF / #4A1FB8 (list) | "Notes" (#F1EBFF / #3D1A9E) | Cellular Respiration | Biology 101 · from Lecture 12 PDF (#157A53) | None | "4 sections · 12 key terms · Today" |
| 3 | `WebQuiz.dc.html` | #E1EBFD / #2560CC (help circle) | "Quiz" (#E1EBFD / #1D4FA8) | Derivative Rules | Calculus I · 15 questions (#2560CC) | 80%, #2560CC | "Best 80% · 3 attempts" |
| 4 | `WebNotes.dc.html` | #DDF3EA / #157A53 (headphones) | "Podcast" (#DDF3EA / #0F4F36) | Cellular Respiration, Explained | Biology 101 · 10 min (#157A53) | 36%, #157A53 | "3:42 listened · Sam & Jo" |
| 5 | `WebQuiz.dc.html` | #FFE9DC / #B8452B (pencil) | "Written test" (#FFE9DC / #8F3520) | Electron Transport Chain | Biology 101 · 5 questions (#157A53) | None | "Scored 74% · Nov 29" |
| 6 | `WebTutor.dc.html` | #FFF0C7 / #8A5A00 (graduation cap) | "Lesson" (#FFF0C7 / #6B4600) | How Memory Works | Intro to Psychology · 5 parts (#B0306F) | 35%, #C98A00 | "Part 2 of 5 in progress" |
| 7 | `WebLecture.dc.html` | #FDE4E4 / #C02B2B (microphone) | "Lecture" (#FDE4E4 / #9A1F1F) | Lecture 14 – Related Rates | Calculus I · 52 min (#2560CC) | None | "Notes · 24 cards · quiz · 2 bookmarks" |
| 8 | `WebLecture.dc.html` | #E1EBFD / #2560CC (play in frame) | "Video summary" (#E1EBFD / #1D4FA8) | The Krebs Cycle in 9 Minutes | Biology 101 · YouTube (#157A53) | None | "6 timestamped sections" |
| 9 | `WebFlashcards.dc.html` | #FDE3EE / #B0306F (cards) | "Flashcards" (#FDE3EE / #8E2259) | Classical Conditioning | Intro to Psychology · 28 cards (#B0306F) | 82%, #B0306F | "82% known" |
| 10 | `WebNotes.dc.html` | #F1EBFF / #4A1FB8 (list) | "Notes" (#F1EBFF / #3D1A9E) | Causes of World War I | World History · from Ch. 21 PDF (#B8452B) | None | "5 sections · 18 key terms" |
| 11 | `WebQuiz.dc.html` | #E1EBFD / #2560CC (help circle) | "Quiz" (#E1EBFD / #1D4FA8) | Limits & Continuity | Calculus I · 10 questions (#2560CC) | 100%, #2560CC | "Best 100%" |
| 12 | `WebCreate.dc.html` | Dashed card, no tile. Mascot 64 in place of the tile | None | "Make something new" (`b` 15px, #3D1A9E), centred | None | None | "Upload a file or paste a link" (`.sm`) |

Card 12 overrides: `border: 2px dashed #C9B8F5`, bg #FBF9FF, no shadow, text centred, `align-items: center; justify-content: center`.

Note: the progress bars show different measures per item (percent known, best score, listened, part of a course). The bar width is the item's own percentage.

## Interactions

| From | Control | To |
|---|---|---|
| Header | Search | Not drawn (div). Scope: "your library" |
| Header | Grid view / List view | Toggles the layout. List view not drawn |
| Filter chips | Each type chip | Filters the grid by type (not drawn; inferred) |
| Dropdown "All courses" | Select course | Not drawn |
| Dropdown "Recent" | Sort | Not drawn |
| Item 1, 9 | Card | `WebFlashcards.dc.html` |
| Item 2, 4, 10 | Card | `WebNotes.dc.html` |
| Item 3, 5, 11 | Card | `WebQuiz.dc.html` |
| Item 6 | Card | `WebTutor.dc.html` |
| Item 7, 8 | Card | `WebLecture.dc.html` |
| Item 12 | Card | `WebCreate.dc.html` |

## States shown

- Populated grid, 11 items plus the "Make something new" card. All chips counted.
- "All" chip selected. Grid view selected.
- No empty filter, no empty library, no loading, no error state.
- No list view, no pagination, no scroll indicator for the 64 items.

## Data

| Element | Query / source |
|---|---|
| Title subtitle "64 study items across 4 courses" | Count of study sets (`listStudySets`) and `listCourses` count (derived) |
| Type chips and counts | `listStudySets` grouped by `kind` (`study_set_kind`: `notes`, `flashcards`, `quiz`, `written_test`, `lesson`, `podcast`). Videos and Lectures are material kinds (`materials`: `video`, `recording`), not study set kinds |
| Course filter | `listCourses` |
| Sort "Recent" | `listRecentStudySets` or `listStudySets` ordering by `last_studied_at` / `created_at` (not specified) |
| Items | `listStudySets` (`StudySetOverview`: `title`, `kind`, `course_name`, `course_color`, `item_count`, `progress_count`, `best_score_percent`, `last_studied_at`, `key_term_count`, `duration_seconds`) |
| Video summary, Lecture items | `listMaterials` (`Material`: `kind` `video` or `recording`, `duration_seconds`, `title`) plus their study sets |
| Progress bars | Derived per kind: flashcards "45% known" (not a stored field), quiz "Best 80%" (`best_score_percent`), podcast "3:42 listened" (playback position, not in the core types shown) |
| Search | Study set search via `listStudySets({ search })`. Covers title only |

## Open questions

1. Subtitle "64 study items across 4 courses" and the type chips add up to 64, but "Videos · 8" has no matching study set kind (`study_set_kind` has no video value). Confirm how videos are counted and whether they are study sets or materials. The grid shows "Lecture" and "Video summary" items, which are not chips.
2. The grid shows 11 items for a library of 64. Confirm the pagination, infinite scroll or count per page.
3. The "Podcast" item links to `WebNotes.dc.html`, and the "Cellular Respiration" podcast on the Dashboard also links to the notes page. Confirm whether podcasts have their own page.
4. The "Lesson" item links to `WebTutor.dc.html`. Confirm the lesson route (the mobile lesson flow is in the mobile specs).
5. Written test items link to `WebQuiz.dc.html`. Confirm whether the test has its own route.
6. Badge and chip naming: chips say "Tests", "Podcasts", "Lessons", "Videos", while badges say "Written test", "Podcast", "Lesson", "Video summary". Confirm one set of labels.
7. Progress bar meaning differs by item (flashcards "% known", quiz "best score", podcast "listened", lesson "parts"). Confirm the measure per kind, and whether a bar is shown for lectures and notes (none shown).
8. The card course line shows a dot in the course colour, and the tiles use the type colours. Confirm whether the tile should be the course colour instead.
9. The "Make something new" card links to `WebCreate.dc.html`. Confirm whether it should preselect the upload type.
10. Sort and course dropdowns look like selects but are chips with chevrons. Confirm the menu options for "Recent" (last studied, created, or alphabetical).
11. List view is not drawn. Confirm the row layout and columns.
12. Search is a div. Confirm the search scope (title only, or content as well).
13. Hover: the global link colour changes the card text to #2B1270 on hover, with no background or border change. Confirm the hover state the designer intends.
14. Grid columns are fluid (`auto-fill`). Confirm the minimum tile width (250px in the design).
15. The subtitle uses "study items" while the chips use "All · 64". Confirm the noun.
