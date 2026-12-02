# Mobile spec: Courses (design file 4)

Source: `design/Courses.dc.html`. Canvas: page "mobile", artboard at x 0, y 3690, 2402x1110. No design note in `canvas.json` for this artboard.

Artboards (5): 16 Course list, 17 Create / edit course, 18 Course hub, 19 Materials list, 20 Material viewer.

Phone frame, screen chrome, `.h1`, `.h2` (800 17px), `.p`, `.sm`, `.lbl`, `.card`, `.btn`, `.btn2`, `.chip`, `.ib`, `.r`, `.sb`, `.tile`, `.bar`/`.fill`, `.wrap`, `.fld`/`.in` follow `Main.md`, `Onboarding.md` and `HomeCreate.md`. Only the differences are listed.

## Shared styles specific to this file

| Class | Spec |
|---|---|
| `.t` | 15px 800 (heavier than HomeCreate's 700), margin 0 |
| `.gi` (study set tile) | bg #fff, border 1px #EEE7FF, radius 20, padding 12, flex column, gap 6 |
| `.ml` (material row) | flex row, align centre, gap 12, padding 12px 0, border-bottom 1px #F0EAFF |
| `.st2` (status pill) | 11px 800, padding 4px 8px, radius 999. Colours set inline per use |
| `.ft` (file type badge) | 30x30 circle, flex centred. Used with text labels "PDF", "PPT", "DOC" inside |
| `.sw` (colour swatch) | 36x36, radius 999, border 0, padding 0 |
| `.tg` (toggle on) | 50x30, radius 999, bg #3D1A9E, relative. Knob `span`: absolute top 3, right 3, 24x24 circle #fff |
| `.tg` off state | not drawn in this file (only "on" used). In `QuizTest.md` the off style is bg #D6CDEE with knob at left 3 |
| `.tb` | absolute left 0 bottom 0 z 4, holds `TabBar` |
| `.bd` | padding-bottom 104 when the tab bar is shown, 34 when it is not (create/edit, viewer) |

## 16 · Course list

Tab bar: `TabBar` active "courses".

| Order | Element | Spec |
|---|---|---|
| 1 | Header (`.sb`) | `.h1` "Courses" · add button `.ib` 44x44, bg #3D1A9E, border 0, white plus icon, aria "Add course" |
| 2 | Search (static) | `.r` height 48, radius 999, bg #fff, border 1.5px #E2D8FB, padding 0 16px, text #6E6790 14px. Search icon + "Search courses" |
| 3 | Filter chips (`.r`, gap 8) | "Fall 2026 · 4" (`.chip.on`, selected) · "Archived · 3" (`.chip`) |
| 4 | Course cards | `.card` flex column gap 12, one per course (see table) |
| 5 | Tab bar | absolute bottom |

Course cards (`.card`):

| Course | Tile bg / icon | Title (`.t`) and sub (`.sm`) | Status pill | Progress bar fill | Meta line |
|---|---|---|---|---|---|
| Calculus I | #E1EBFD / #2560CC (function/graph icon) | "Calculus I" / "MATH 151 · Prof. Okafor" | "9 days", bg #3D1A9E, text #fff | 72%, fill #2560CC; "72%" (sm 700) | "14 materials · 9 study sets · Final Thu, Dec 10" |
| Biology 101 | #DDF3EA / #157A53 (globe/flask-like icon) | "Biology 101" / "BIO 101 · Dr. Alvarez" | "13 days", bg #F1EBFF, text #3D1A9E | 64%, fill #157A53; "64%" | "12 materials · 11 study sets · Final Mon, Dec 14" |
| Intro to Psychology | #F9E1EE / #B0306F (brain/heart icon) | "Intro to Psychology" / "PSYC 110 · Dr. Chen" | "16 days", bg #F1EBFF | 48%, fill #B0306F; "48%" | none |
| World History | #FFE9DC / #B8452B (globe icon) | "World History" / "HIST 120 · Prof. Martin" | "18 days", bg #F1EBFF | none | none |

Note: the Psychology and World History cards have no meta line. Calculus and Biology show it.

Interactions: Add button → Create course (17). Course card → Course hub (18). Archived chip → archived list (not drawn). Search → filter (inferred).

Data: `listCourses` (Course rows; filter by archived), `listExams` (days-to-final countdown), `getCourse` (materials and study set counts), progress % (per course: `getProgress` or `getCourse`, confirm). `archiveCourse` for archived chip. Materials counts from `listMaterials`, study-set counts from `listStudySets`.

States: populated only. No empty course list (first-run), no loading, no archived-empty state.

## 17 · Create / edit course

Header label "Edit course" (title); the same layout is used for Create (confirm; title reads "Edit course" in the artwork). Padding-bottom 34 (no tab bar).

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Cancel `.ib` (X, aria "Cancel") · `.h2` "Edit course" · link "Save" (15px, width 44, right aligned) |
| 2 | Course name field | `.fld`: label "Course name", `.in` value "Biology 101" |
| 3 | Code and instructor field | `.fld`: label "Code & instructor (optional)", `.in` value "BIO 101 · Dr. Alvarez" |
| 4 | Colour field | `.fld`: label "Colour" (no `for`). Row of seven `.sw` swatches, gap 10 (see table). Selected swatch has a 3px white ring plus 2px ring in its own colour (box-shadow 0 0 0 3px #fff, 0 0 0 5px colour) |
| 5 | Exams row (`.sb`) | `.lbl` "Exams" · link "+ Add exam" (13px) |
| 6 | Exam card | `.card` padding 14, gap 12. Row: "Final exam" (b 15px) and status pill "13 days" (bg #3D1A9E, #fff). Then two inputs in a row, gap 10: date input (flex 1, height 46, radius 14, bg #F6F2FF, padding 0 12, 14px 600, calendar icon, "Mon, Dec 14") and time input (width 112, same style, clock icon, "9:00 AM") |
| 7 | Past exam card | `.card.r` padding 14, opacity .75. Title "Midterm" (b 15px), sub "Oct 22 · Scored 84%" (sm). Right pill "Done", bg #DDF3EA, text #0F4F36 |
| 8 | Toggle card | `.card` padding 14, gap 14, two rows (see table) |
| 9 | Spacer | flex 1 |
| 10 | Delete | `.btn2` "Delete course", text #B42318, border #F6D2CF |

Colour swatches (order, selected state):

| Name (aria) | Hex | State |
|---|---|---|
| Green | #157A53 | selected (white ring + green ring) |
| Blue | #2560CC | |
| Purple | #7A4DF0 | |
| Pink | #B0306F | |
| Orange | #B8452B | |
| Gold | #C98A00 | |
| Teal | #0E7C86 | |

Toggle rows (`.sb`, gap 14):

| Title (b 14px) | Sub (sm) | Toggle |
|---|---|---|
| Add to study planner | Daily sessions until the exam | on (`.tg`, aria "Add to study planner, on") |
| Countdown reminders | 7, 3 and 1 day before | on (aria "Countdown reminders, on") |

Interactions: Cancel → back, discard. Save → write course, back to Course hub or list. "+ Add exam" → add exam form (not drawn; `examFormSchema` / `upsertExam`). Exam card → edit exam. Delete course → confirm dialog (not drawn), then `removeCourse`. Toggles: planner inclusion and reminders (notification settings).

Data: `CourseForm` / `courseFormSchema` / `courseUpdateSchema` (name, code, instructor, colour). `ExamFormInput` / `examFormSchema` / `upsertExam` for exams (date, time). `removeExam`, `removeCourse`. Planner toggle relates to `getPlannerRange` / `requestReplan`. Reminders relate to `updateNotificationSettings`.

Colour: the swatch palette here (#157A53, #2560CC, #7A4DF0, #B0306F, #B8452B, #C98A00, #0E7C86) is not the brand palette in `Main.md`. Check whether a course colour token exists in `@stoodley/tokens` or whether it is per-course data.

States: default for an existing course. The "Done" past exam shows reduced opacity. No validation or create-empty state is drawn.

## 18 · Course hub

Background override: #F8F5FF. Header band: absolute top 0, left 0, right 0, height 330, bg #157A53, radius 0 0 36px 36px. Tab bar: `TabBar` active "courses". Padding-bottom 104, gap 14.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` (bg rgba(255,255,255,.18), border 0, white chevron-left, aria "Back") · Edit `.ib` (same style, white pencil, aria "Edit course") |
| 2 | Title block (white) | "BIO 101 · Dr. Alvarez" (13px 700, #CFF0E1) · `.h1` 30px #fff "Biology 101" |
| 3 | Stat tiles (`.r`, gap 8) | three tiles, flex 1, bg rgba(255,255,255,.16), radius 18, padding 10px 6px, centred, white text. Number (Plus Jakarta Sans 800 28px/1) over label (11px 700, #CFF0E1): "13" DAYS · "04" HOURS · "64%" MASTERY |
| 4 | Final line | 13px 600 #fff: "Final exam · Mon, Dec 14 · 9:00 AM" |
| 5 | Ask Tutor button | `.btn` override: bg #fff, text #2B1270, justify space-between, padding 0 8px, shadow 0 10px 24px rgba(31,17,71,.18). Left: 40x40 circle bg #F1EBFF with Mascot 34. Centre: "Ask Tutor about Biology 101". Right: 40x40 circle bg #3D1A9E with white chevron-right |
| 6 | Study sets header (`.sb`) | `.h2` "Study sets" · link "Generate more" |
| 7 | Study set grid | 3 columns, gap 10, six `.gi` tiles (see table) |
| 8 | Materials header (`.sb`) | `.h2` "Materials · 12" · link "View all" |
| 9 | Material row (`.card.r` padding 12) | badge `.ft` 30x30 bg #FDE3EE, text #B0306F, "PDF" · "Lecture 12 – Cellular Respiration" (b 14px) over "Added today" (sm) |
| 10 | Tab bar | absolute bottom |

Study set tiles (`.gi`):

| Label | Icon colour | Count line |
|---|---|---|
| Flashcards | #B0306F (cards icon) | "3 decks" |
| Quizzes | #2560CC (help-circle) | "4 · avg 81%" |
| Notes | #4A1FB8 (list) | "6 docs" |
| Tests | #B8452B (pencil) | "2 · avg 74%" |
| Podcasts | #157A53 (headphones) | "2 episodes" |
| Lessons | #8A5A00 (graduation cap) | "1 · 2/5 done" |

Tile label 13px 700, count `.sm`. Icon sits above label (flex column).

Interactions: Back → Course list. Edit → Edit course (17). Ask Tutor → AI Tutor scoped to this course (`TutorPodcast.md`, tutor thread for course). Generate more → Create sheet or Generate options (HomeCreate 12/14) with course preselected. Study set tiles → their list (decks, quizzes, notes, tests, podcasts, lessons; not drawn). View all → Materials list (19). Material row → Material viewer (20).

Data: `getCourse` (course, exam countdown, mastery %, materials count, study set counts), `listStudySets` / `listRecentStudySets` (per type counts), `listQuizAttempts` (avg %), `listTestAttempts` (avg %), `listMaterials` (recent rows), `listThreads` / `sendTutorMessage` for the tutor entry.

Gap: "MASTERY 64%" and "avg 81%" averages are not defined as core queries. Confirm the mastery formula (course progress and mastery appear as different values on the course list: 64% progress on Biology 101 card matches mastery here).

Clarification: the course hub draws the tab bar with `active="courses"`. Confirm whether the hub is a pushed detail screen (tab bar hidden) or a tab (tab bar shown).

States: populated only. No empty study set state ("Generate more" is the call to action), no empty materials.

## 19 · Materials list

Tab bar: `TabBar` active "courses". Padding-bottom 104.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` · centred title block: `.h2` "Materials" (17px 800) over `.sm` "Biology 101" · Add `.ib` (bg #3D1A9E, white plus, aria "Add material") |
| 2 | Filter chips (`.r`, gap 8, margin-right -20, overflow hidden) | "All 12" (`.chip.on`), "PDFs 5", "Slides 3", "Audio 2", "Video 1" (`.chip`) |
| 3 | Material list (`.card` padding 0 16px, flex column) | six `.ml` rows (see table). Last row has no border |
| 4 | Tab bar | absolute bottom |

Material rows:

| Badge (`.ft`, 30x30) | Title (14px 700) | Meta (sm) | Status pill |
|---|---|---|---|
| PDF, #FDE3EE / #B0306F | Lecture 12 – Cellular Respiration | 46 pages · Today | "Ready", bg #DDF3EA, #0F4F36 |
| PPT, #FFE9DC / #B8452B | Week 6 Slides – Krebs Cycle | 32 slides · Today | "64%", bg #F1EBFF, #3D1A9E (processing) |
| mic icon, #FDE4E4 / #C02B2B | Lecture recording · Nov 30 | 51 min · 3 bookmarks | "Ready" |
| YouTube icon, #E1EBFD / #2560CC | Krebs Cycle in 9 Minutes | YouTube · 9:12 | "Ready" |
| PDF, #FDE3EE / #B0306F | Ch. 9 – Photosynthesis (textbook) | 28 pages · Nov 26 | "Ready" |
| scan icon, #FFF0C7 / #8A5A00 | Whiteboard – ATP synthase | Photo scan · Nov 24 | "Ready" |
| DOC, #E1EBFD / #2560CC | Lab notes – Enzymes | 4 pages · Nov 24 | "Ready" |

Note: this list has seven rows, but the chip counts say 12 (All 12) and the course hub says "Materials · 12". Either the list is truncated (no scroll state drawn) or the counts differ. See open questions.

Interactions: Back → Course hub. Add → upload picker (HomeCreate 13) with course preselected. Chips → filter by kind (inferred). Row → Material viewer (20) for PDFs, lecture detail for recordings, video player for YouTube (not drawn for the last two).

Data: `listMaterials` (kind, pages/duration, status). Status values map to `DbMaterialKind` and material status (`watchMaterials`). Status pill with percentage maps to in-progress job (`watchJobs`, `JobStatus`). Bookmarks count from `listBookmarks`.

States: populated; one row processing (64%) and six ready. No empty state, no failed state.

## 20 · Material viewer

Background override: #EFEAF8. Padding-bottom 34, gap 12. No tab bar.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` (aria "Back") · title block centred, min-width 0: `.h2` 15px "Lecture 12 – Cellular Respiration", `.sm` "Page 14 of 46" · Search `.ib` (magnifier, aria "Search in document") |
| 2 | Page card | flex 1, bg #fff, radius 10, shadow 0 6px 20px rgba(31,17,71,.12), padding 22px 20px, flex column, gap 10, font Georgia serif, text #222 |
| 3 | Page content | see below |
| 4 | Action bar | `.card` padding 10, radius 26, grid 4 columns, gap 4. Four buttons (see table) |

Page content (inside the page card):

| Element | Spec |
|---|---|
| Kicker | Plus Jakarta Sans 700 11px, #6E6790: "BIO 101 · LECTURE 12" |
| Section title | Georgia 700 20px: "4.2 Glycolysis" |
| Paragraph 1 | Georgia 12px / 1.6: "Glycolysis is the first stage of cellular respiration and occurs in the " + highlight "cytoplasm" (bg #FFE89A) + ". One molecule of glucose (6C) is split into two molecules of pyruvate (3C)." |
| Flow diagram | flex row, gap 6, Plus Jakarta Sans 700 10px, margin 6px 0. Boxes: "Glucose" → "2 × G3P" → "2 Pyruvate", each box bordered 1.5px #333, radius 6, padding 6px 8px. Arrows "→" |
| Paragraph 2 | Georgia 12px / 1.6: bold "Energy investment phase:" + " 2 ATP are consumed to phosphorylate glucose." |
| Paragraph 3 | Georgia 12px / 1.6: bold "Energy payoff phase:" + highlight "4 ATP and 2 NADH are produced" (bg #FFE89A) + ", giving a net gain of 2 ATP per glucose." |
| Paragraph 4 | Georgia 12px / 1.6: "Glycolysis does not require oxygen, so it occurs in both aerobic and anaerobic conditions." |
| Placeholder bars | two grey bars #EEE, height 8, radius 4, widths 90% and 75% (skeleton lines, not real content) |

Action bar buttons (transparent, column, gap 4, 11px 700 #2B1270, padding 6px 0), with icon above:

| Label | Icon (inferred) | Style |
|---|---|---|
| Summarize | list/summary icon | default |
| Flashcards | cards icon | default |
| Quiz | help-circle icon | default |
| Ask Tutor | message-square icon | primary: bg #3D1A9E, text #fff, radius 18 |

Interactions: Back → Materials list (19). Search → in-document search (not drawn). Action bar: Summarize → PDF summary (`LibraryNotes.md` notes viewer, 22). Flashcards → Generate or deck for this material. Quiz → quiz setup (`QuizTest.md` 25). Ask Tutor → AI Tutor with this material as context (`TutorPodcast.md`). Page content is a scrollable document (page 14 of 46 implies paging; not drawn).

Data: `getMaterial`, `materialSignedUrl` (file), `getNotes` (summaries), `listBookmarks` / `addBookmark`, `sendTutorMessage` for Ask Tutor. Page text is document content and is not in core types.

States: default page 14 of 46. Skeleton lines show loading of more text (not a defined loading state). No error or image-only page state.

## Interactions summary

| From | Control | To |
|---|---|---|
| Course list (16) | Add | Create course (17) |
| Course list (16) | Course card | Course hub (18) |
| Create/edit (17) | Save | Course hub (18) or list (16) |
| Create/edit (17) | Delete course | Confirm, then list (16) |
| Course hub (18) | Edit | Edit course (17) |
| Course hub (18) | Ask Tutor | AI Tutor (course-scoped) |
| Course hub (18) | View all | Materials list (19) |
| Course hub (18) | Material row | Material viewer (20) |
| Materials list (19) | Row | Material viewer (20) |
| Materials list (19) | Add | Upload picker (HomeCreate 13) |
| Material viewer (20) | Summarize | PDF notes (LibraryNotes 22) |
| Material viewer (20) | Quiz | Quiz setup (QuizTest 25) |

## Open questions

1. Tab bar visibility: course hub (18) and materials list (19) show the tab bar; material viewer (20) and create/edit (17) do not. Confirm which screens are tab-level versus pushed.
2. Materials count mismatch: chip "All 12" and hub "Materials · 12" vs 7 rows shown in 19. Confirm whether the list scrolls and how it is paged.
3. Create versus Edit: the artboard title is "Create / edit course" but the header reads "Edit course". Confirm the create-mode title and empty defaults.
4. Course colour palette (#157A53, #2560CC, etc.) is not the brand palette. Confirm if course colour is per-course data and where the palette lives.
5. Progress vs mastery: the course list shows "72%" progress and the hub shows "64% MASTERY" for Biology. Confirm the formulas and whether they are the same metric.
6. Averages in study-set tiles ("avg 81%", "avg 74%") have no defined core query. Confirm the source.
7. Material status: the processing pill (64%) and "Ready" pills need the `JobStatus` mapping; no failed or queued states are drawn.
8. Ask Tutor is in both the hub and the viewer. Confirm whether course-scoped and material-scoped tutor threads are separate.
9. Empty states: no empty course list, empty materials, or first-course onboarding state is drawn.
10. Viewer content: the page text is hard-coded sample content. The real renderer (PDF, slide, or text) needs a decision. Page-based navigation is implied but not drawn.
11. Delete course and exam edit flows: confirmation dialogs are not drawn.
12. The "Done" past exam row has opacity .75, which implies a dim state. Confirm if this is a rule or a one-off style.
13. Icon names are inferred from SVG paths (approx).
