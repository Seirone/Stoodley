# Web spec: Course hub

Source: `design/WebCourse.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Course hub" at x 1560, y 0, 1440x1000, `expand: fill`, `is_interactive: true`). No design note in `canvas.json`. Page `<title>`: "Stoodley web · Course hub".

Components referenced: `WebSidebar` (active="courses"; spec in `WebSidebar.md`), `Mascot` (size 30 inside the Ask Tutor button; spec in `docs/mobile-specs/Mascot.md`). Icons are inline SVG with class `.i` (20x20, stroke currentColor, stroke-width 2). Icon names are inferred.

## Frame and layout grid

| Item | Value |
|---|---|
| Frame | 1440 x 1000 artboard, `expand: fill`. Root `.app` `min-height: 100vh`, fluid |
| Root | Flex, wrap, font Plus Jakarta Sans, colour #1F1147, bg #F8F5FF |
| Sidebar (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, border-right 1px #E4DAFF. Holds `WebSidebar` (active courses) |
| Main (`.main`) | `flex: 999 1 560px`, `min-width: 0`, padding `28px clamp(16px,3vw,40px) 48px`, column flex, gap 24px, `box-sizing: border-box`. Background is flat #F8F5FF (no gradient, unlike Dashboard, Create, Library and Notes) |
| Max content width | None |
| Horizontal padding at 1440 | 40px each side |
| Hero band | Full main width, radius 32, padding 28, flex wrap, gap 24, `align-items: center`, `position: relative`, `overflow: hidden` |
| Two-column body (`.cols`) | Flex wrap, gap 24px, `align-items: flex-start` |
| Main column (`.cm`) | `flex: 999 1 520px`, `min-width: 0`, column flex, gap 24px |
| Side column (`.cs`) | `flex: 1 1 300px`, `min-width: 0`, column flex, gap 24px |
| Study set grid | `repeat(2, minmax(0, 1fr))`, gap 10px (fixed 2 columns) |

Derived, not declared (estimates at 1440 with a 240px sidebar and 40px padding): main content about 1120px; main column about 796px; side column about 300px. The columns wrap when the content width is under about 844px (viewport under about 1000px). Hero text column wraps its stat tiles below it when the hero is narrow (`flex: 999 1 360px` vs `flex: 1 1 320px`).

## Shared chrome and tokens

| Role | Hex | In `@stoodley/tokens`? |
|---|---|---|
| Course hero bg (Biology 101 green) | #157A53 | No (per-course colour, `courses.color`) |
| Hero kicker text | #CFF0E1 | No |
| Hero white text | #FFFFFF | Not a token |
| Ink Violet (Study set and Materials chips, Topic list, Add material on hero) | #3D1A9E | Yes, `brand.inkViolet` |
| Heading ink | #2B1270 | No |
| Text ink | #1F1147 | No |
| Secondary text | #5F5880 | No |
| Link colour | #4A1FB8, hover #2B1270 | No |
| Tabs border | #E8E0FB | No |
| Card | bg #FFF, border 1px #EEE7FF, radius 24, padding 20, shadow 0 8px 24px rgba(74,31,184,.05) | Radius 24 yes (`radius.card`) |
| Table divider | #F0EAFF | No |
| Stat tile bg | rgba(255,255,255,.16) | No |
| Gold | Not used on this page | `brand.gold` (#F5B81C) not used |
| Warning tip | bg #FFF7E0, text #5A3A00, icon #9A5B00 | No |
| Topic bars | #157A53, #7A4DF0, #F5A524, #7A4DF0 | No. #F5A524 appears only here |
| Status pill | Ready: bg #DDF3EA, text #0F4F36 | No |
| Processing bar fill | #7A4DF0 | No |

Typography:

| Class | Spec |
|---|---|
| `.h1` | 800 32px / 1.15, -0.025em, #2B1270. Overridden to 38px and #FFFFFF in the hero |
| `.h2` | 800 18px / 1.3, #1F1147 |
| `.sm` | 13px, #5F5880 |
| Stat number | 800 30px / 1, Plus Jakarta Sans |
| Stat label | 11px 800, #CFF0E1 |
| Table header (`th`) | 12px 800, uppercase, letter-spacing .05em, #5F5880, padding 10px 12px, border-bottom 1px #F0EAFF |
| Table cell (`td`) | 14px, padding 12px, vertical-align middle |
| Status pill (`.st2`) | 12px 800, padding 4px 10px, radius 999, nowrap |
| File badge (`.ft`) | 36x36, radius 10, 10px 800, centred |
| Study set tile (`.gi`) | bg #FFF, border 1px #EEE7FF, radius 20, padding 14, flex column, gap 6, text #1F1147, weight 500 |

Buttons and controls:

| Class | Spec |
|---|---|
| `.btn` | Height 46, padding 0 20px, radius 999, 700 15px, bg #3D1A9E, text #FFF, nowrap, inline-flex, gap 8. Hero variants override bg and padding (see elements) |
| `.btn2` | Defined but not used on this page |
| `.chip` | Height 36, padding 0 14px, radius 999, bg #FFF, border 1.5px #E6DDFB, 600 13px, #2B1270. `.on` = bg and border #3D1A9E, text #FFF |
| `.ib` | 40x40, radius 999, border 1px #EEE7FF, bg #FFF, icon #2B1270. Used at 32x32 with no border (table row action) |
| `.tabs` | Flex, gap 4, border-bottom 1.5px #E8E0FB, overflow-x auto. Links: padding 12px 16px, 14px 700, #5F5880, border-bottom 3px transparent, margin-bottom -1.5px, nowrap. Selected `.s`: #3D1A9E text and border |
| `.cd` (stat tile) | Flex `1 1 90px`, bg rgba(255,255,255,.16), radius 18, padding 12px 8px, centred, text #FFF |
| `.bar` | Height 8, radius 8, bg #EDE6FF, `flex: 1`, overflow hidden |

## Hover, focus and active states in the CSS

- Global rules: `a { color: #4A1FB8; font-weight: 700 }`, `a:hover { color: #2B1270 }`. Applies to plain anchors such as the breadcrumb link and "Generate", "View all" style links. Anchors with a class colour (`.tabs a`, `.btn`) are handled below.
- Tabs (`.tabs a`) and `.tabs .s`: no hover change. `.tabs a` is defined after `a:hover` with equal specificity, so it wins and the hover colour does not apply.
- Hero buttons: "Ask Tutor" sets an inline colour (#2B1270), so hover does not change it. "Add material" and "Edit course" set inline #FFF, so hover does not change them. The `button` elements have no hover rule.
- Table rows: no hover style. Study set tiles (`.gi`): class colour #1F1147; the global `a:hover` (0,1,1) overrides it on hover, so the tile text turns #2B1270 with no background or border change.
- Icon buttons (`.ib`): no hover or focus style.
- No `:focus` or `:focus-visible` styles on the page.
- Active tab (`.s`) and selected chip (`.on`) are the only selected states.

## Elements

### Breadcrumb

`.r.sm` (13px 700, gap 8): "Courses" link (`href="#"`, colour #5F5880), "/" separator (aria-hidden), "Biology 101" (colour #1F1147).

### Hero band

Background #157A53, radius 32, padding 28, flex wrap, gap 24, centred vertically, relative, overflow hidden. No decorative element in the markup.

| # | Element | Spec |
|---|---|---|
| H1 | Left text column | Flex `999 1 360px`, `min-width: 0`, text #FFF, column, gap 8 |
| H2 | Kicker | 13px 700, #CFF0E1: "BIO 101 · Dr. Alvarez · Fall 2026" |
| H3 | Title (`h1.h1`) | 38px (overrides 32), 800, -0.025em, #FFF, margin 0: "Biology 101" |
| H4 | Final line | 15px 600, #FFF: "Final exam · Mon, Dec 14 · 9:00 AM · Room SCI 204" |
| H5 | Action row | `.r`, gap 10, wrap, margin-top 8 |
| H5a | Ask Tutor | `a.btn` to `WebTutor.dc.html`. Bg #FFF, text #2B1270, padding 0 18px 0 6px. Contains a 36x36 circle (bg #F1EBFF) holding a Mascot of size 30, then the label "Ask Tutor" |
| H5b | Add material | `a.btn` to `WebCreate.dc.html`, bg rgba(255,255,255,.16), text #FFF, plus icon, label "Add material" |
| H5c | Edit course | `button.btn`, bg rgba(255,255,255,.16), text #FFF, pencil icon, label "Edit course". No handler in markup |
| H6 | Stat tiles | `.r`, flex `1 1 320px`, gap 10. Three `.cd` tiles (see table) |

Stat tiles:

| Number | Label | Notes |
|---|---|---|
| 13 | DAYS | Number 30px 800 |
| 04 | HOURS | Leading zero shown |
| 64% | MASTERY | Mastery percentage |

### Body

**Main column**

**M1. Materials card** (`.card`, padding 8px 8px 4px)

| # | Element | Spec |
|---|---|---|
| M1a | Header (`.sb`) | Padding 12px 12px 4px. Left `h2.h2` "Materials". Right chip group (`.r`, gap 8, wrap): "All" (`.chip.on`), "PDFs", "Slides", "Audio", "Video" |
| M1b | Table | Wrapper `.tw` (overflow-x auto). Table width 100%, `min-width: 620px`, border-collapse, 14px |
| M1c | Header row | "Name", "Type", "Added", "Status", and a visually hidden "Actions" column |

Rows (six). Each row's name cell is a flex row (`.r`) with a file badge and the title:

| # | Badge (36x36) | Title | Type column | Added | Status |
|---|---|---|---|---|---|
| 1 | "PDF", bg #FDE3EE, text #B0306F | Link to `WebNotes.dc.html`, text #1F1147, weight 700: "Lecture 12 – Cellular Respiration" | "46 pages" (`.sm`) | "Today" | "Ready" pill (bg #DDF3EA, text #0F4F36). Row action: `.ib` 32x32, no border, three-dot icon 16px, `aria-label="More actions"` |
| 2 | "PPT", bg #FFE9DC, text #B8452B | "Week 6 Slides – Krebs Cycle" (`b`, 700, not a link) | "32 slides" | "Today" | Progress: bar (width 130px row) fill 64% #7A4DF0, then "64%" (`.sm` 800). Not a pill |
| 3 | Mic icon, bg #FDE4E4, icon #C02B2B | "Lecture recording · Nov 30" (`b`) | "51 min" | "Nov 30" | "Ready" pill |
| 4 | YouTube icon, bg #E1EBFD, icon #2560CC | "Krebs Cycle in 9 Minutes" (`b`) | "YouTube · 9:12" | "Nov 28" | "Ready" pill |
| 5 | "PDF", bg #FDE3EE, text #B0306F | "Ch. 9 – Photosynthesis" (`b`) | "28 pages" | "Nov 26" | "Ready" pill |
| 6 | Scan icon, bg #FFF0C7, icon #8A5A00 | "Whiteboard – ATP synthase" (`b`) | "Photo scan" | "Nov 24" | "Ready" pill |

Rows 2 to 6 have an empty actions cell. Only row 1 has an action button.

**S1. Study sets card** (`.card`, flex column, gap 14)

| # | Element | Spec |
|---|---|---|
| S1a | Header (`.sb`) | `h2.h2` "Study sets". Link right "Generate" to `WebCreate.dc.html`, 14px |
| S1b | Tile grid | 2 columns, gap 10 |

Tiles (`a.gi`, see shared styles). Icon sits in a span with the colour set on it, above the label (`b`, 700), then a count line (`.sm`):

| Tile | Icon colour | Icon | Count line | Link |
|---|---|---|---|---|
| Flashcards | #B0306F | cards | "3 decks · 112 cards" | `WebFlashcards.dc.html` |
| Quizzes | #2560CC | help circle | "4 · avg 81%" | `WebQuiz.dc.html` |
| Notes | #4A1FB8 | list | "6 docs" | `WebNotes.dc.html` |
| Written tests | #B8452B | pencil | "2 · avg 74%" | `WebQuiz.dc.html` |
| Podcasts | #157A53 | headphones | "2 episodes" | `WebNotes.dc.html` |
| Lessons | #8A5A00 | graduation cap | "1 · 2 of 5 done" | `WebTutor.dc.html` |

**Side column**

**T1. Topic mastery card** (`.card`, flex column, gap 14)

- Heading `h2.h2` "Topic mastery".
- Four rows, each a column (gap 6): a label row (`.sb.sm`, 700, #1F1147) with topic name left and percent right, then an 8px bar (`.bar`) with fill:

| Topic | Percent | Fill colour |
|---|---|---|
| Glycolysis | 92% | #157A53 |
| Krebs cycle | 64% | #7A4DF0 |
| Electron transport chain | 41% | #F5A524 |
| Photosynthesis | 58% | #7A4DF0 |

- Tip box: `.r`, bg #FFF7E0, radius 16, padding 12, gap 10. Icon (lightbulb, `.i`, colour #9A5B00), text 13px 600 #5A3A00: "Focus on the ETC: try the 10-minute podcast + 15 flashcards." No link.

## Interactions

| From | Control | To |
|---|---|---|
| Breadcrumb | Courses | Course list (href `#`, route not drawn) |
| Hero | Ask Tutor | `WebTutor.dc.html` (course-scoped) |
| Hero | Add material | `WebCreate.dc.html` |
| Hero | Edit course | Not drawn (no link). Edit course screen (mobile `Courses.md` 17) |
| Tabs | Overview, Materials, Study sets, Progress, Exams | Only "Overview" is selected. Links use `href="#"` |
| Materials row 1 title | Lecture 12 | `WebNotes.dc.html` |
| Materials row 2 to 6 | Title | Not links in the markup |
| Materials row 1 | More actions | Not drawn (menu) |
| Chips (All, PDFs, Slides, Audio, Video) | Filter | Not drawn. Filter inferred |
| Study set tiles | Each | See table |
| Study sets "Generate" | | `WebCreate.dc.html` |
| Topic tip | | None |

## States shown

- Populated only, Biology 101, 6 materials, 6 study-set tiles, 4 topics.
- Materials: five "Ready", one processing (64%).
- Tabs: Overview selected.
- No empty, loading or error state. No archived or failed material state.

## Data

| Element | Query / source |
|---|---|
| Breadcrumb, kicker (code, instructor, term) | `getCourse(id)` (`CourseOverview`: `name`, `code`, `instructor`, `term`, `color`) |
| Final line and countdown | `getCourse(id).exams` (`listExams`) and `next_exam_name`, `next_exam_at`, `next_exam_has_time` |
| Days, hours | Derived from `next_exam_at` (hours format "04" is derived, not stored) |
| Mastery 64% | `course_overview.mastery` (a numeric field on `courses` too). Confirm the formula, see open questions |
| Tabs counts | `course_overview.material_count` and `study_set_count` |
| Materials rows | `listMaterials(courseId)` (`Material`: `kind`, `status`, `title`, `page_count`, `duration_seconds`, `progress`, `created_at`, `recorded_at`) |
| Materials "Added" | `materials.created_at` (formatted "Today", "Nov 30") |
| Status pill and bar | `materials.status` (`uploading`, `uploaded`, `processing`, `ready`, `failed`) and `materials.progress` |
| Study set tiles | `listStudySets({ course_id })` grouped by `kind` (`StudySetOverview`: `kind`, `item_count`, `progress_count`, `best_score_percent`, `key_term_count`) |
| "avg 81%", "avg 74%" | Derived from `best_score_percent` or quiz and test attempt lists. No query returns an average per kind for one course (`getProgress({ course_id })` returns `quiz_avg` and `test_avg` across the window, not per set) |
| Topic mastery | `getProgress({ course_id })` `topic_mastery[]` (`name`, `mastery`) |
| Ask Tutor | `listThreads` and `sendTutorMessage` (course-scoped thread) |

## Open questions

1. Tabs: "Study sets · 22" in the tab, but the study set tiles add up to 18 (3 + 4 + 6 + 2 + 2 + 1). Confirm whether the tab counts `course_overview.study_set_count` or the grid counts items.
2. Materials count: tab and heading say 12, the table shows 6 rows, and the mobile materials list shows 7. Confirm pagination or scroll and the paging size.
3. Mastery: the hero shows "64% MASTERY", and the mobile course list shows "64%" as progress for Biology 101. Confirm whether `course_overview.mastery` is the same metric as the list progress, and what the formula is.
4. Table header "Type" holds page counts, durations and the source ("YouTube · 9:12", "Photo scan"), not a file type. The file type is shown only by the badge. Confirm the column meaning.
5. Study set averages ("avg 81%", "avg 74%") have no defined core query. Confirm the source and whether it is per set or per kind.
6. Study set tile links: Podcasts go to `WebNotes.dc.html` (notes page), Lessons go to `WebTutor.dc.html`, Written tests go to `WebQuiz.dc.html`. Confirm these target routes. Podcasts and lessons likely need their own pages.
7. Processing state: a progress bar in the Status column (64%, purple #7A4DF0) is not the same style as the "Ready" pill. Confirm the in-progress and failed styles (`failed` and `error` on `materials` are not drawn).
8. Row 2 "Week 6 Slides" and row 5 "Ch. 9 – Photosynthesis" are not links, but row 1 is. Confirm which material types open the notes view.
9. Row 3 "Lecture recording · Nov 30" repeats the date in both the title and the "Added" column. Confirm whether the title should carry the date.
10. Hero "Edit course" is a button with no route, and the mobile spec has an Edit course screen. Confirm the route.
11. Breadcrumb "Courses" uses `href="#"`. Confirm the course list route on web.
12. Hero kicker "Fall 2026" and the term field: confirm `courses.term` is shown.
13. Layout: there is no max-width and the main background is flat (#F8F5FF), while the other web pages use a gradient. Confirm whether the course hub should use the same background.
14. Topic bar colour #F5A524 (orange) appears only here, and two topics use the same purple fill #7A4DF0. Confirm the palette for topic bars (and whether colours encode mastery bands).
15. Materials filter chips (All, PDFs, Slides, Audio, Video) use the same type names as the library. Confirm the mapping to `material_kind` (`pdf`, `slides`, `doc`, `audio`, `video`, `image`, `text`, `recording`).
16. Hover: the study set tiles change text colour through the global link hover, and there is no hover or focus style on rows, tiles, tabs or icon buttons. Confirm the intended states.
17. Wide tables: the materials table has `min-width: 620px` and scrolls horizontally inside its wrapper. Confirm the minimum width at which the status column should collapse.
