# Web spec: Upload and generate (Create)

Source: `design/WebCreate.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Upload & generate" at x 0, y 1120, 1440x1000, `expand: fill`, `is_interactive: true`). No design note in `canvas.json`. Page `<title>`: "Stoodley web · Upload and generate". The page heading is "Add study material".

Components referenced: `WebSidebar` (active="dashboard"; spec in `WebSidebar.md`), `Mascot` (size 84 in the drop zone; spec in `docs/mobile-specs/Mascot.md`). Icons are inline SVG with class `.i` (20x20, stroke currentColor, stroke-width 2). Icon names are inferred.

## Frame and layout grid

| Item | Value |
|---|---|
| Frame | 1440 x 1000 artboard, `expand: fill`. Root `.app` `min-height: 100vh`, fluid |
| Root | Flex, wrap, font Plus Jakarta Sans, colour #1F1147, bg #F8F5FF |
| Sidebar (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, border-right 1px #E4DAFF. Holds `WebSidebar` |
| Main (`.main`) | `flex: 999 1 560px`, `min-width: 0`, padding `28px clamp(16px,3vw,40px) 48px`, column flex, gap 24px, bg `linear-gradient(180deg,#EEE6FF 0,#F8F5FF 320px)` |
| Max content width | None |
| Header row (`.sb`) | Flex, space-between, wrap. Title block left, steps right |
| Two-column body (`.cols`) | Flex wrap, gap 24px, `align-items: flex-start` |
| Main column (`.cm`) | `flex: 999 1 520px`, `min-width: 0`, column flex, gap 20px |
| Side column (`.cs`) | `flex: 1 1 340px`, `min-width: 0`, column flex, gap 20px |
| Source options grid (`.src`) | `repeat(auto-fit, minmax(150px, 1fr))`, gap 12px |
| Output options grid (`.og`) | `repeat(auto-fit, minmax(130px, 1fr))`, gap 10px |

Derived (estimates at 1440 with a 240px sidebar and 40px padding): main content about 1120px; main column about 756px; side column about 340px. The source grid fits 4 columns in a 756px column (4 x 150 + 3 x 12 = 636; 5 columns would need 798), so the five source options wrap to a row of four and a row of one. The columns wrap below a content width of about 884px (520 + 24 + 340), a viewport under about 1040px.

## Shared chrome and tokens

| Role | Hex | In `@stoodley/tokens`? |
|---|---|---|
| Ink Violet (selected step, selected option, Browse button, segmented selected, Generate button, progress fill, checkbox fill) | #3D1A9E | Yes, `brand.inkViolet` |
| Heading ink (h1, drop-zone title, value text) | #2B1270 | No |
| Text ink (h2, labels, option text) | #1F1147 | No |
| Secondary text | #5F5880 | No |
| Selected option bg | #F4EFFF | No |
| Selected option border | #3D1A9E | Yes (Ink Violet) |
| Option border | #EEE7FF (cards and option tiles), #E2D8FB (select field) | No |
| Drop zone | border 2px dashed #B9A3F5, bg #FBF9FF | No |
| Segmented track | #EFE9FF | No |
| Checkbox border | 2px #D2C5F5 | No |
| Steps: incomplete circle | bg #FFF, border 2px #E2D8FB | No |
| Uploaded text | #0F7048 | No |
| Progress track | #EDE6FF | No |
| Progress fill (upload) | #3D1A9E | Yes (Ink Violet) |
| Course colour dot | #157A53 | No (per-course) |
| Chip | bg #FFF, border 1.5px #E6DDFB | No |
| Card | bg #FFF, border 1px #EEE7FF, radius 24, padding 22, shadow 0 8px 24px rgba(74,31,184,.05) | Radius 24 yes (`radius.card`) |
| File badges | PDF #FDE3EE / #B0306F; PPT #FFE9DC / #B8452B | No |
| Option tile icons | Pink #FDE3EE / #B0306F; red #FDE4E4 / #C02B2B; blue #E1EBFD / #2560CC; amber #FFF0C7 / #8A5A00; green #DDF3EA / #157A53 | No |

Typography:

| Class | Spec |
|---|---|
| `.h1` | 800 32px / 1.15, -0.025em, #2B1270, margin 0 |
| `.h2` | 800 18px / 1.3, #1F1147 |
| Subtitle | `p.sm`, 15px (inline), margin 4px 0 0 |
| `.lbl` | 12px 800, uppercase, letter-spacing .06em, #5F5880 (weight 800; tokens say 700) |
| Step label | 14px 700 (#5F5880; done #1F1147) |
| Step number | 13px 800 inside a 30px circle |
| Option title (`<b>`) | 15px, bold |
| Option text | `.sm` 13px; "Record lecture" sub is 500 |
| Select text | 600 15px, #1F1147 |
| Option button (`.opt`) | 700 14px, #1F1147 |
| Segmented button | 700 14px, #5F5880 |
| Drop zone title | `b` 20px, #2B1270 |
| Drop zone sub | `.sm` 14px, #5F5880 |
| Count row (`.num`) | 14px 700 |

Buttons and controls:

| Class | Spec |
|---|---|
| `.btn` | Height 52, padding 0 22px, radius 999, 700 16px, bg #3D1A9E, text #FFF, nowrap, inline-flex, gap 8 (Browse files overrides height 44, Generate is full width) |
| `.chip` | Height 36, padding 0 14px, radius 999, bg #FFF, border 1.5px #E6DDFB, 600 13px, #2B1270 (overridden to 44 tall for Google Drive and OneDrive, 32 for the "10 min" chip) |
| `.ib` | 36x36, radius 999, border 1px #EEE7FF, bg #FFF, icon #2B1270 (used for remove, cancel, and the count steppers) |
| `.sx` (source option) | Button or link, flex column, gap 10, padding 16, radius 20, bg #FFF, border 1.5px #EEE7FF, text-align left. Selected `.sel`: border #3D1A9E, bg #F4EFFF. Tile 42x42 radius 14 |
| `.opt` (output option) | Flex, centred, gap 10, padding 12, radius 16, border 1.5px #EEE7FF, bg #FFF, 700 14px. Selected `.sel`: border #3D1A9E, bg #F4EFFF |
| `.cb` (checkbox) | 20x20, radius 6, border 2px #D2C5F5, box-sizing border-box. Selected: bg #3D1A9E, border #3D1A9E, white check icon 12px, stroke-width 3.5 |
| `.seg` (segmented) | Flex, bg #EFE9FF, radius 999, padding 4, gap 4. Buttons flex 1, height 38, radius 999, transparent, 700 14px, #5F5880. Selected `.s`: bg #3D1A9E, text #FFF |
| `.sel2` (course select) | Flex, centred, gap 10, height 48, radius 14, border 1.5px #E2D8FB, bg #FFF, padding 0 14px, 600 15px, #1F1147 |
| `.num` (count row) | Flex, space-between, padding 12px 0, border-top 1px #F0EAFF, 14px 700 |
| `.fr` (file row) | Flex, centred, gap 14, padding 14px 0, border-top 1px #F0EAFF, wrap. First row border-top 0 |
| `.ft` (file badge) | 40x40, radius 12, 10px 800, centred |
| `.bar` (upload progress) | Width 120, height 6, radius 6, bg #EDE6FF, overflow hidden |
| `.stp` (step) | Flex, centred, gap 10. Circle 30x30, radius 999, border 2px #E2D8FB, bg #FFF, number 13px 800. Done `.d`: circle bg and border #3D1A9E, number #FFF; text #1F1147 |

## Hover, focus and active states in the CSS

- Global link rule `a:hover { color: #2B1270 }` applies to the one anchor on the page, the "Record lecture" source option. Its colour comes from the `.sx` class (#1F1147, specificity 0,1,0), which the global `a:hover` (0,1,1) overrides, so its text turns #2B1270 on hover with no other change. The `button` options have no hover change.
- The `.btn` anchors and buttons have no hover, pressed or focus style.
- Source options: `.sx.sel` is the only selected treatment. No hover style on unselected options.
- Output options: selected treatment via `.opt.sel` and the checkbox. No hover style.
- Segmented control: `.seg .s` selected; no hover style.
- No `:focus` or `:focus-visible` styles on the page.
- Stepper buttons (`.ib`), remove and cancel buttons: no hover or focus style.

## Elements

### Header (`.sb`)

| # | Element | Spec |
|---|---|---|
| 1 | Title block | `h1.h1` "Add study material" (32px). Below it `p.sm` (margin 4px 0 0, 15px): "Upload anything from class. Stoodley turns it into study tools." |
| 2 | Steps (`.steps`) | Flex, gap 10, wrap. Three steps (see table) |

| Step | Number | State | Label |
|---|---|---|---|
| 1 | 1 | Done (`.stp.d`, filled circle) | "Source" |
| 2 | 2 | Done (`.stp.d`) | "Generate" |
| 3 | 3 | Not done (outlined circle) | "Processing" |

### Main column (`.cm`)

**1. Source options (`.src`, four plus one)**

Five `.sx` options. Option 1 is a `button` and selected. Option 2 is a link. Options 3 to 5 are buttons.

| # | Option | Selected | Tile bg / icon | Title (`b`, 15px) | Sub (`.sm`) | Element and target |
|---|---|---|---|---|---|---|
| 1 | Upload files | Yes | #FDE3EE / #B0306F (file icon) | "Upload files" | "PDF, slides, docs" | `button` |
| 2 | Record lecture | No | #FDE4E4 / #C02B2B (microphone) | "Record lecture" | "Live transcript" (500 weight) | `a` to `WebLecture.dc.html` |
| 3 | YouTube / video | No | #E1EBFD / #2560CC (play in frame) | "YouTube / video" | "Paste link or upload" | `button` |
| 4 | Notes | No | #FFF0C7 / #8A5A00 (pencil) | "Notes" | "Type or paste text" | `button` |
| 5 | Scan photo | No | #DDF3EA / #157A53 (camera) | "Scan photo" | "From your phone" | `button` |

**2. Drop zone**

A dashed panel: border 2px dashed #B9A3F5, radius 28, bg #FBF9FF, padding 40px 24px, centred column, gap 12, text centred.

| # | Element | Spec |
|---|---|---|
| 2a | Mascot | Size 84 |
| 2b | Title | `b` 20px, #2B1270: "Drag & drop files here" |
| 2c | Limits line | `.sm` 14px: "PDF, PPTX, DOCX, images, audio or video · up to 500 MB each" |
| 2d | Action row | `.r`, gap 10, wrap, centred, margin-top 4 |
| 2d1 | Browse files | `.btn` height 44, upload icon, label "Browse files". No link in markup |
| 2d2 | Google Drive | `.chip` height 44, label only (not a button in markup) |
| 2d3 | OneDrive | `.chip` height 44, label only |

**3. File list (`.card`, padding 8px 22px)**

| Row | Badge | File name | Meta | Status | Action |
|---|---|---|---|---|---|
| 1 (border-top 0) | "PDF", bg #FDE3EE, text #B0306F | "Lecture 12 – Cellular Respiration.pdf" (`b` 15px) | "4.2 MB · 46 pages" (`.sm`) | "Uploaded" with check icon 18px, text #0F7048, 800 13px, gap 6 | Remove: `.ib`, X icon 16px, `aria-label="Remove file"` |
| 2 | "PPT", bg #FFE9DC, text #B8452B | "Week 6 Slides – Krebs Cycle.pptx" (`b` 15px) | "8.9 MB · 32 slides" | Progress: `.bar` (120px wide) fill 72% #3D1A9E, then "72%" (`.sm` 800), gap 8 | Cancel: `.ib`, X icon 16px, `aria-label="Cancel upload"` |

File name cell has `min-width: 180px` and grows. Row gap 14.

**Side column (`.cs`)**

**4. Options card** (`.card`, padding 22, flex column, gap 16)

| # | Element | Spec |
|---|---|---|
| 4a | Heading (`h2.h2`) | "What should Stoodley make?" |
| 4b | Course field | Column, gap 6. Label `label.lbl` "Course" with `for="cr-course"`. Field `div#cr-course.sel2`: colour dot 10x10 radius 4 #157A53, text "Biology 101" flex 1, chevron-down icon 20px |
| 4c | Outputs label | `p.lbl` "Outputs" |
| 4d | Output options (`.og`, 2 columns at the estimated width) | Six `button.opt`. Selected: Notes, Flashcards, Quiz, Podcast (checked). Not selected: Written test, Lesson |
| 4e | Count rows (`.num`) | See table below |
| 4f | Difficulty label | `p.lbl` "Difficulty" |
| 4g | Difficulty control | `.seg` with buttons "Easy", "Medium" (selected `.s`), "Hard" |
| 4h | Generate | `button.btn` full width (`width: 100%`), height 52, sparkle icon, label "Generate 4 study sets" |
| 4i | Helper | `span.sm` centred: "Takes about a minute · we'll notify you" |

Output options (all `button.opt`, text 700 14px):

| Option | Selected | Notes |
|---|---|---|
| Notes | Yes | |
| Flashcards | Yes | |
| Quiz | Yes | |
| Written test | No | |
| Podcast | Yes | |
| Lesson | No | |

Count rows:

| Row | Control | Value |
|---|---|---|
| Flashcards | Stepper: `.ib` "Fewer" (minus, 14px), value `b` width 26 centred, `.ib` "More" (plus, 14px) | 30 |
| Quiz questions | Same stepper | 15 |
| Podcast length | `.chip` height 32 (not a stepper) | "10 min" |

Difficulty segmented: "Easy", "Medium" (selected), "Hard". Default is Medium.

## Interactions

| From | Control | To |
|---|---|---|
| Steps | None (display only) | |
| Source: Upload files | Select | Not drawn. Opens the file picker (drop zone) |
| Source: Record lecture | Link | `WebLecture.dc.html` |
| Source: YouTube, Notes, Scan photo | Select | Not drawn |
| Drop zone | Drag and drop, Browse files | Not drawn. Adds a file row |
| Drop zone chips | Google Drive, OneDrive | Not drawn (chips have no link) |
| File row | Remove, Cancel upload | Not drawn |
| Course field | Select course | Not drawn (no menu) |
| Output options | Toggle | Not drawn (inferred checkbox behaviour) |
| Steppers | Fewer, More | Not drawn (inferred step size 1) |
| Difficulty | Select | Not drawn |
| Generate | Submit | Not drawn. Creates study sets, then processing (step 3) |

## States shown

- Mixed upload state: one file uploaded, one uploading at 72%.
- Step 3 "Processing" is not active; steps 1 and 2 are shown as done.
- Options set: four selected outputs, Medium difficulty.
- No empty state, no validation error, no failed upload, no processing screen, no success state.

## Data

| Element | Query / source |
|---|---|
| Course field | `listCourses` (`CourseOverview`: `name`, `color`), default to current course |
| Uploaded file rows | `uploadMaterial` / `createMaterial` / `finishMaterialUpload` (`Material`: `title`, `size_bytes`, `page_count`, `status`, `progress`). Status `uploaded` shows "Uploaded", `uploading` shows the progress bar |
| Upload progress (72%) | `materials.progress` (live via `watchMaterials` / `watchJobs`) |
| Record lecture | `startRecording`, `finishRecording` (route to Lectures) |
| Notes source | `addTextMaterial` |
| Generate | `generateStudySets` (kinds: notes, flashcards, quiz, written_test, lesson, podcast; options: counts, difficulty, podcast length) |
| Outputs, counts, difficulty | Mapped to `study_set_kind` (`notes`, `flashcards`, `quiz`, `written_test`, `lesson`, `podcast`) and `difficulty` |
| Podcast length | Podcast settings (`PodcastStyle`, duration). The "10 min" length is not in any type shown here |
| "Generate 4 study sets" label | Derived from selected outputs |
| Step state | Client state for the upload flow; `JobStatus` for processing |

## Open questions

1. Steps: steps 1 (Source) and 2 (Generate) are shown as done while the files are still uploading and the Generate button is active. Confirm the step semantics: are steps marked done by stage reached, and does step 3 become active after Generate?
2. Sidebar active state is "dashboard" on this page. Confirm whether Create should be its own nav state.
3. Course field uses `label for="cr-course"` on a `div`, which is not a form control. Confirm whether this is a native `select` or a custom combobox, and the accessible name.
4. Source options: "Record lecture" is a link while the others are buttons. Confirm whether all sources navigate (Upload, YouTube and Notes may open panels on this page).
5. Source grid at 1440: 5 options wrap as 4 plus 1 in the estimated column width. Confirm the intended layout (single row, or a 3 plus 2 grid).
6. Upload limit: "up to 500 MB each". Confirm the limit and whether the same limit applies to audio and video.
7. Drop zone chips "Google Drive" and "OneDrive" are not buttons in the markup. Confirm whether they are connectors (the Drive and OneDrive import flows).
8. Progress bar colour: the upload fill here is #3D1A9E. On Course hub, the processing fill is #7A4DF0. Confirm one colour for processing.
9. Output defaults: Notes, Flashcards, Quiz and Podcast are preselected. Confirm the defaults for a first-time user and whether they are remembered.
10. Podcast length "10 min" is a chip, not a control. Confirm whether it is editable.
11. Stepper ranges and step size are not drawn (min, max and step for flashcards and quiz questions).
12. Difficulty default is Medium. Confirm it matches `profiles.default_difficulty`.
13. Generate label: "Generate 4 study sets" updates with the selected count. Confirm the label for zero selected outputs (probably disabled).
14. Helper "Takes about a minute · we'll notify you": confirm the notification channel (in-app, push or email) and the trigger (`study_set_ready`).
15. Hover: the "Record lecture" option text changes colour through the global link hover, and no other hover, focus or disabled state exists. Confirm the intended states, including the disabled Generate button.
16. Processing step: no screen shows what happens after Generate. Confirm whether processing stays on this page or moves to the Course hub or Library.
