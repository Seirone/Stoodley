# Mobile spec: Home & Create (design file 3)

Source: `design/HomeCreate.dc.html`. Canvas: page "mobile", artboard at x 0, y 2460, 2402x1110. No design note in `canvas.json` for this artboard.

Artboards (5): 11 Home, 12 Create action sheet, 13 Upload picker, 14 Generate options, 15 Processing.

Phone frame, screen chrome, body padding (`.bd` 62px 20px 104px unless noted), `.h1`, `.h2` (800 17px in this file), `.p`, `.sm`, `.lbl`, `.card`, `.btn`, `.btn2`, `.chip`, `.ib`, `.r`, `.sb`, `.ck` and `.tile` follow `Main.md` and `Onboarding.md`. Differences and additions are listed below.

## Shared styles specific to this file

| Class | Spec |
|---|---|
| `.h2` | 800 17px / 1.3, #1F1147 (heavier than Main's 700) |
| `.tile` | 44x44, radius 16, flex centred, flex none. Used for list icons; colour per row |
| `.t` | 15px 700, margin 0 |
| `.bar` | height 8, radius 8, bg #EDE6FF, overflow hidden, flex 1. `.fill`: height 100%, radius 8, bg #7A4DF0 by default |
| `.ck` (check) | 22x22, radius 999, bg #3D1A9E, icon #fff. `.ck.n` (unchecked): bg #fff, border 2px #D2C5F5, box-sizing border-box |
| `.ex` (exam card) | flex none, width 168, radius 24, padding 16, flex column, gap 4 |
| `.qa` (quick action) | flex column, align centre, gap 8, 12px 700 #2B1270, transparent bg, no border, flex 1. Icon well `.qa span`: 56x56, radius 999, bg #fff, border 1px #EEE7FF, shadow 0 6px 16px rgba(74,31,184,.08) |
| `.sheet` | absolute, left 0 right 0 bottom 0, bg #fff, radius 32 32 0 0, padding 12px 20px 34px, flex column, gap 6, z-index 6 |
| `.ai` (sheet row) | flex row, align centre, gap 14, padding 10px 4px, transparent bg, no border, width 100%, text-align left, font inherit, text #1F1147 |
| `.opt` (generate option tile) | bg #fff, border 1.5px #EEE7FF, radius 20, padding 14, flex column, gap 8, position relative, left-aligned. `.sel`: border #3D1A9E, bg #F4EFFF. Tick `.tick` absolute top 12, right 12 |
| `.seg` (segmented) | flex row, bg #EFE9FF, radius 999, padding 4, gap 4. Buttons flex 1, height 38, 700 14px, #5F5880 text, transparent. `.s` selected: bg #3D1A9E, text #fff |
| `.wrap` | flex wrap, gap 8 |
| `.tb` (tab bar slot) | absolute, left 0, bottom 0, z-index 4. Contains `TabBar` with `active` prop (see below) |

Note: `.seg .s` in this file is #3D1A9E with white text. In `LibraryNotes.md` the same class is white with dark text. Pick one for the shared component.

## 11 · Home

Padding-bottom 104 to clear the tab bar. Gap 18.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Left: avatar well 46x46 radius 999, bg #fff, border 1px #EEE7FF, Mascot size 40 · text block: "Tuesday, Dec 1" (sm 600, #5F5880) over "Maya Reyes" (800 15px). Right: streak chip (`.chip`, padding 0 12px, gap 4): flame icon filled #F59E0B-like (in artwork: teardrop flame, stroke #2B1270), bold "12" · notification icon button (`.ib`, aria "Notifications", bell icon) |
| 2 | Greeting | "Hi Maya," (`.h1` 30px). Second line: "ready to study?" margin 2px 0 0, Plus Jakarta Sans 700 22px / 1.25, colour #8B45F5 |
| 3 | Exam carousel | flex row, gap 12, margin-right -20, overflow hidden (bleeds off right edge). Three `.ex` cards, see table |
| 4 | Today's plan card | `.card` flex column, gap 12. Header `.sb`: `.h2` "Today's plan" · sm 700 "2 of 4 · 40 min left". Four rows, see table |
| 5 | Continue card | Section header `.sb`: `.h2` "Continue where you left off" · link "See all" (13px). Then `.card.r` padding 12: tile (see below) · column flex gap 6 with title and progress row · resume `.ib` |
| 6 | Quick create | `.h2`-level label "Quick create" (rendered as `.h2`, 17px 800) · row of four `.qa` buttons |
| 7 | Tab bar | `TabBar` with `active="home"`, absolute bottom, 390x88 |

Exam cards:

| Card | Background / text | Label (11px 800, letter-spacing .04em) | Count | Date line | Progress |
|---|---|---|---|---|---|
| Calculus I | bg #3D1A9E, text #fff, sub #D9CCFF | "CALCULUS I · FINAL" | "9 days" (count 800 34px/1.05, unit 16px) | "Thu, Dec 10 · 2:00 PM" (12px #D9CCFF) | track rgba(255,255,255,.2), 6px, margin-top 8, fill 72% #F5B81C; "72% ready" 11px #D9CCFF |
| Biology 101 | bg #DDF3EA, text #0F4F36 | "BIOLOGY 101 · FINAL" | "13 days" | "Mon, Dec 14 · 9:00 AM" | track rgba(15,79,54,.15), fill 64% #157A53; "64% ready" 11px |
| Psych 110 | bg #F9E1EE, text #7A1F4E | "PSYCH 110 · FINAL" | "16 days" | "Thu, Dec 17" | none shown |

Today's plan rows (gap 10):

| Row | State | Icon | Text | Right |
|---|---|---|---|---|
| Flashcards · Cellular Respiration | done | `.ck` with check | 14px, #6E6790, line-through | "15m" (sm) |
| Quiz · Derivative rules | done | `.ck` with check | 14px, #6E6790, line-through | "10m" |
| Written test · Limits & continuity | pending | `.ck.n` empty ring | 14px 700 | "20m" |
| Lesson · Memory models | pending | `.ck.n` empty ring | 14px 700 | "20m" |

Continue card:

| Element | Spec |
|---|---|
| Tile | 44x44 radius 16, bg #FDE3EE, icon #B0306F (cards icon) |
| Title | `.t` 14px "Krebs Cycle deck" |
| Progress row | `.bar` with `.fill` 45% (#7A4DF0) + sm 700 "18/40" |
| Resume | `.ib` 44x44, bg #3D1A9E, border 0, white play icon, aria "Resume" |

Quick create buttons (in order):

| Label | Icon well colour | Icon |
|---|---|---|
| PDF | #B0306F | file-text |
| Record | #D23B3B | mic |
| YouTube | #2560CC | video (play) |
| Scan | #157A53 | camera |

Interactions (inferred from labels; destinations not drawn): Streak chip → streak detail. Bell → notifications. Exam card → course hub (`Courses.md`). Today's plan row → the item (flashcards, quiz, test, lesson). Continue card → Resume opens deck study (`LibraryNotes.md` 23/24) and "See all" → Library. Quick create PDF / Record / YouTube / Scan → the Upload picker (13) with that source pre-selected (assumed; the sheet at 12 lists the same options).

Data (`@stoodley/core`): user name and avatar from `getProfile`; streak from `getProgress` (confirm streak field); exams from `listExams` / `getDashboard`; exam readiness % from `getDashboard` or per-course `getCourse` (confirm); today's plan from `getPlannerDay` / `getStudyPlan`; continue deck from `listRecentStudySets` and `getDeck` (18/40 = known/total, confirm); notifications from `getNotificationSettings`. The Exam card sub-label "72% ready" is not defined in core; confirm the readiness formula.

States: only the populated state is drawn. No empty home (no exams, no plan, no recent deck), no loading state, no offline state.

## 12 · Create action sheet

Behind the sheet: the Home greeting ("Hi Maya," / "ready to study?") and two empty placeholder cards (heights 150 and 200), so the sheet is shown over Home. No tab bar is drawn (sheet covers the bottom).

| Element | Spec |
|---|---|
| Scrim | absolute full, bg rgba(31,17,71,.48), z 5 |
| Sheet | `.sheet` (see table above) |
| Grabber | 40x5, radius 5, bg #DCD3F5, centred, margin-bottom 10 |
| Header row (`.sb`) | Left: `.h2` 20px "Add study material", `.sm` margin 2px 0 0 "Stoodley turns it into study tools". Right: Mascot 56 |
| Option rows (`.ai`) | see table |
| Cancel | `.btn2` "Cancel", margin-top 8 |

Option rows (each: tile 44 radius 16, label 15px 700 block, sub `.sm`, chevron-right on the right):

| Label | Sub-label | Tile bg / icon colour | Icon |
|---|---|---|---|
| Upload PDF or slides | PDF, PPTX, DOCX, up to 200 pages | #FDE3EE / #B0306F | file-text |
| Record lecture | Live transcript, notes after class | #FDE4E4 / #C02B2B | mic |
| Paste YouTube link | Or upload a video / recording | #E1EBFD / #2560CC | link |
| Add notes | Type or paste your own text | #FFF0C7 / #8A5A00 | pencil |
| Scan photo | Whiteboards, handouts, textbook pages | #DDF3EA / #157A53 | camera |

Interactions: Upload PDF or slides → Upload picker (13). Record lecture → recorder (not drawn; see `LectureVideo.md` for the lecture note taker, not in this file). Paste YouTube link → link input (not drawn). Add notes → text entry (not drawn). Scan photo → camera (not drawn). Cancel → dismiss to Home. Tapping the scrim is assumed to dismiss (not drawn).

Data: `createMaterial`, `addTextMaterial`, `startRecording`, `materialSignedUrl`, `uploadMaterial` (source kinds: PDF / recording / YouTube / text / image; confirm `DbMaterialKind`).

## 13 · Upload picker

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` (chevron-left, aria "Back") · `.h2` "Upload material" · 44px spacer. Padding-bottom 34 |
| 2 | Course selector | `button.card.r` padding 12px 14px, font inherit, text left. Green dot 12x12 radius 999 #157A53. Column: "Adding to" (sm) over "Biology 101" (b 15px). Right: chevron-down icon |
| 3 | Dropzone | border 2px dashed #C9B8F5, radius 26, bg #F7F3FF, padding 22, flex column, centred, gap 10. Contents: 56x56 circle bg #3D1A9E with upload icon #fff · "Choose files to upload" (b 16px) · sm "PDF, slides, docs, audio or video · max 500 MB" · row of three `.chip` (margin-top 4, gap 8): "Files", "Google Drive", "iCloud" |
| 4 | Section header (`.sb`) | `.lbl` "Recent files" · sm 700 "2 selected" |
| 5 | File list | `.card` padding 4px 14px, flex column. Rows padding 12px 0, border-bottom 1px #F0EAFF (none on last). Row = tile 38x38 radius 12 with 10px 800 extension label · column (name 14px 700, meta sm) flex 1 min-width 0 · selection mark (`.ck` or `.ck.n`) |
| 6 | Spacer | flex 1 |
| 7 | CTA | `.btn` "Continue with 2 files" |

File rows:

| Name | Ext tile bg / text | Meta | Selected |
|---|---|---|---|
| Lecture 12 – Cellular Respiration.pdf | #FDE3EE / #B0306F, "PDF" | 4.2 MB · 46 pages | yes (`.ck`) |
| Week 6 Slides – Krebs Cycle.pptx | #FFE9DC / #B8452B, "PPT" | 8.9 MB · 32 slides | yes (`.ck`) |
| Lab notes – Enzymes.docx | #E1EBFD / #2560CC, "DOC" | 312 KB · Nov 24 | no (`.ck.n`) |
| BIO lecture Nov 30.m4a | #DDF3EA / #157A53, "M4A" | 48 MB · 51 min | no (`.ck.n`) |

Interactions: Back → Create sheet or Home. Course selector → course picker (not drawn). Dropzone → system file picker. Chips: Files / Google Drive / iCloud select the source (Google Drive may need the Drive connector, not in core). Row → toggle selection. Continue → Generate options (14) with the selected files.

Data: `listCourses` (course picker), `listMaterials` (recent files are materials already uploaded; the list here may mix device files and existing materials, confirm), `uploadMaterial`, `finishMaterialUpload`, `binarySize` (size check against 500 MB). Max 500 MB and PDF "up to 200 pages" (in sheet 12) must agree; see open questions.

States: populated state with two selected. No empty picker, uploading progress, or file-too-large error is drawn.

## 14 · Generate options

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` · `.h2` "Generate" · 44px spacer. Padding-bottom 34, gap 14 |
| 2 | Title block | `.h1` 24px "What should I make?" · `.p` margin-top 4 "From 2 files · Biology 101" |
| 3 | Option grid | 3 columns, gap 10, `.opt` tiles (see table) |
| 4 | Counts card | `.card` padding 14px 16px, gap 12. Two steppers separated by a 1px #F0EAFF divider |
| 5 | Difficulty | `.lbl` "Difficulty" · `.seg`: "Easy", "Medium" (`.s` selected), "Hard" |
| 6 | Focus | `.lbl` "Focus (optional)" · `.wrap` of chips: "Glycolysis" (on), "Krebs cycle" (on), "ETC", "Fermentation" |
| 7 | Spacer | flex 1 |
| 8 | CTA | `.btn` with sparkle icon, "Generate 3 study sets" |

Option tiles:

| Label | Icon well | State |
|---|---|---|
| Notes | 36x36 radius 12, bg #3D1A9E, icon #fff (list icon) | selected (`.sel`), tick |
| Flashcards | same, cards icon | selected, tick |
| Quiz | same, help-circle icon | selected, tick |
| Written test | bg #F1EBFF, icon #4A1FB8 (pencil) | default |
| Podcast | bg #F1EBFF, icon #4A1FB8 (headphones) | default |
| Lesson | bg #F1EBFF, icon #4A1FB8 (graduation cap) | default |

Tick: `.ck.tick`, 18x18, bg #3D1A9E, check icon #fff, absolute top 12 right 12.

Steppers (`.ib` 34x34 minus / plus, value 16px 800, 24px wide centred):

| Label | Value |
|---|---|
| Flashcards | 30 |
| Quiz questions | 15 |

Note: Written test, Podcast and Lesson are not selected, so the CTA count of 3 matches Notes, Flashcards and Quiz.

Interactions: option tiles toggle (multi-select, inferred from `.sel` and ticks). Steppers change counts (min and max not defined). Difficulty: single select. Focus chips: multi-select (inferred). Generate → Processing (15), which submits `generateStudySets`.

Data: `GenerationRequest` / `GenerationRequestInput` (`generationRequestSchema`) with kinds (notes, flashcards, quiz, test, podcast, lesson), counts (`flashcards` 30, `questions` 15), `Difficulty` (`difficultySchema`), focus topics. `generateStudySets` is the submit call. Lesson and podcast may require Pro (see `Onboarding.md` paywall; confirm the gating).

States: default with three selected. No "Pro required" lock on Podcast or Written test shown. No empty-focus or error state.

## 15 · Processing

Screen background override: linear-gradient(180deg,#E4D6FF 0%,#F6F1FF 45%,#FFFFFF 100%). Padding-bottom 34, align items stretch.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Close `.ib` (X, aria "Close") · 44px spacer |
| 2 | Orb | centred, margin-top 4. Circle 200x200, radius 999, background radial-gradient(circle, #FFFFFF 0%, #EDE4FF 70%), box-shadow 0 0 0 12px rgba(255,255,255,.5), 0 0 0 26px rgba(255,255,255,.25). Mascot size 150 centred inside |
| 3 | Heading block (centred, margin-top 14) | `.h1` 26px "Building your study kit…" · `.p` margin-top 6 "Lecture 12 – Cellular Respiration.pdf + 1 more" |
| 4 | Progress row | `.bar` height 10, fill 64% #3D1A9E · b 14px "64%" |
| 5 | Step card | `.card` gap 14. Five steps, see table |
| 6 | Spacer | flex 1 |
| 7 | Estimate | `.sm` centred, margin 0: "About 40 seconds left. You can leave this screen." |
| 8 | Secondary CTA | `.btn2` with bell icon, "Notify me when ready" |

Step rows (gap 10, 14px text):

| Step | State | Icon | Text | Right |
|---|---|---|---|---|
| Read 78 pages & slides | done | `.ck` check | 14px regular | none |
| Found 18 key concepts | done | `.ck` check | 14px regular | none |
| Writing flashcards | in progress | `.ck` replaced by spinner: white bg, 3px border #EDE6FF, top border #3D1A9E | 14px 700 | "19 / 30" (sm 700) |
| Building quiz · 15 questions | pending | `.ck.n` | 14px, #6E6790 | none |
| Summarising notes | pending | `.ck.n` | 14px, #6E6790 | none |

Interactions: Close → confirm, then Home (assumed; generation continues in background as implied by "Notify me when ready"). Notify me when ready → enables a push notification (`registerPushToken` / `getNotificationSettings`). When complete → the generated sets (Library or Course hub; not drawn).

Data: `watchJobs` (JobStatus, JobKind) for steps and progress; `watchStudySets` for generated items; `getNotificationSettings` and `updateNotificationSettings` for the notify option.

States: in-progress only. No completed, failed or cancelled state drawn. The estimate line ("About 40 seconds left") is a live value and needs a source (job ETA is not defined in core).

## Interactions summary

| From | Control | To |
|---|---|---|
| Home | Notification bell | Notifications (not drawn) |
| Home | Streak chip | Streak detail (not drawn) |
| Home | Exam card | Course hub (see `Courses.md`) |
| Home | Resume | Deck study (see `LibraryNotes.md`) |
| Home | Quick create (PDF, Record, YouTube, Scan) | Upload picker (13) |
| Create sheet (12) | Upload PDF or slides | Upload picker (13) |
| Create sheet (12) | Record, YouTube, Notes, Scan | Respective capture/input (not drawn) |
| Upload picker (13) | Continue with 2 files | Generate options (14) |
| Generate options (14) | Generate 3 study sets | Processing (15) |
| Processing (15) | Close | Home (assumed) |
| Processing (15) | Notify me when ready | Push permission then return (assumed) |

## Open questions

1. Entry point for the Create sheet is not drawn. The sheet is opened by the `+` (presumed centre tab). The `TabBar` component file defines the centre slot; confirm.
2. PDF size limit is inconsistent: sheet (12) says "up to 200 pages", picker (13) says "max 500 MB". Confirm both limits or pick one.
3. Stepper min and max for flashcards and quiz questions are not defined.
4. Pro gating for Podcast, Written test, Lesson and Record is not drawn. Free users may hit limits (see `Onboarding.md`).
5. Exam "% ready" formula and "72% ready" label are not defined in `@stoodley/core`. Confirm.
6. Streak value source and whether it is in `getProgress` or elsewhere.
7. Home has no empty state (no courses, exams, plan or recent deck), no loading and no offline state. First-run home must be specified.
8. Processing: no completed, failed or cancelled state. The "About 40 seconds left" estimate source is not defined.
9. Recent files list mixes device files with existing materials (two selected, one "Lab notes" and one m4a not selected). Clarify whether this is a device picker or the library.
10. "Google Drive" and "iCloud" sources need platform support decisions (Drive is not in core).
11. Quick-create "Record" and sheet "Record lecture" both exist. The lecture note taker (`LectureVideo.md` / design file 8) is separate; confirm the entry route.
12. Home greeting uses hard-coded "Maya". Use the profile name.
13. Icon names in this file are inferred from SVG paths (approx). Confirm the icon set.
