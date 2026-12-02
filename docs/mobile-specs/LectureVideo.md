# Mobile spec: LectureVideo (design section 8 · Lecture note taker & video summarizer)

Source: `design/LectureVideo.dc.html`. Canvas note: `design/canvas.json` has no notes for this artboard (title "8 · Lecture note taker & video summarizer", frame 2402 x 1110 at y 8610).

Five phone screens, labelled 35 to 39 on the canvas:

| # | Canvas label | Screen name for the app | Route suggestion |
|---|---|---|---|
| 35 | Live recording | Live lecture recording | `/lectures/record` |
| 36 | Import recording (after class) | Add a lecture (import) | `/lectures/new` |
| 37 | Lecture results | Lecture notes (results) | `/lectures/[materialId]` |
| 38 | Video · paste link / upload | Summarize a video (input) | `/videos/new` |
| 39 | Video summary with timestamps | Video summary | `/videos/[materialId]` |

Frame notes: the phone frame (410 x 864, bezel) and the island (120 x 34) are presentation only. Screen is 390 x 844 on the mock.

No Tab Bar on these screens. They are pushed or modal flows (assumption, see open questions).

## Shared tokens

Same palette as TutorPodcast (see `docs/mobile-specs/TutorPodcast.md`). Additional values used on this file:

| Role | Hex | Where |
|---|---|---|
| Recording red dot | #FF5A6E | REC indicator |
| Stop button red | #D23B3B | Stop and save |
| Bookmark gold bg | #FFF0C7, text #6B4600 | bookmark button, bookmark pills |
| Listening green text | #0F7048 | "Listening" status |
| Green dot | #157A53 | "Listening" dot, course dot |
| Notes formula bg | #F6F2FF | formula block |
| Timestamp chip | bg #F1EBFF, text #3D1A9E | heading timestamps |
| Video thumbnail bg | #1F1147 | YouTube preview and summary player |
| Video progress gold | #F5B81C | progress fill, active chapter |
| Chapter button active | bg #F5B81C, text #2A0F5C | current chapter |
| Ring accents | #F5B81C, #8B45F5, #4FC48F | thumbnail placeholder ring |
| File badges | PDF bg #FFE9DC text #B8452B; M4A bg #FDE4E4 text #C02B2B | file rows |
| Source tile icons | mic #C02B2B, video #2560CC, slides #B8452B, meeting link #157A53 | import tiles |
| TL;DR card | bg #F6F2FF, border #E8DEFF | summary |
| Input focus ring | border 2px #8B45F5, shadow `0 0 0 4px rgba(139,69,245,.12)` | YouTube link field |

Recording screen background is a split gradient: `linear-gradient(180deg, #2A1170 0%, #3D1A9E 46%, #F8F5FF 46%)`. Other screens use the standard background `linear-gradient(180deg, #ECE3FF 0%, #F8F5FF 34%, #FFFFFF 100%)`.

Common components are the same as TutorPodcast: H1, H2, body, label, primary and secondary buttons, chips (36 high), icon buttons (44 circle), icons (20, stroke 2), cards (radius 24, padding 16).

Tab rows in this file: `.tabs` is a segmented control with a white selected pill: container bg #EFE9FF, radius 999, padding 4, buttons flex 1, height 38, 700 13px #5F5880. Selected: bg #FFFFFF, text #2B1270, shadow `0 1px 4px rgba(31,17,71,.12)`.

---

## 35 · Live lecture recording

Purpose: record a lecture in progress, see a live transcript, add bookmarks, then pause or stop and save.

Layout, top to bottom (gap 14, padding 62 / 20 / 34):
1. Header row (space-between):
   - Minimise `ib` (chevron down), translucent: bg rgba(255,255,255,.14), no border, icon #FFFFFF.
   - Centre pill: bg rgba(255,255,255,.14), padding 8 / 14, radius 999, row gap 8. Red dot 9 x 9 (#FF5A6E) then "REC · Calculus I", 13px 800, #FFFFFF.
   - Recording settings `ib` (sliders icon), same translucent style.
2. Title block, centred, white:
   - "Lecture 14 – Related Rates": 13px 700, #D9CCFF.
   - Timer "32:14": 48px / 1.1, Plus Jakarta Sans 800, letter-spacing .02em, #FFFFFF.
3. Waveform row: height 70, gap 4, centred. 15 bars, 5px wide, radius 5. Heights from 14 to 62px (fixed decorative values). Colour and opacity vary:
   - Older bars: opacity .5 to .6.
   - Middle bars: #C9A9FF.
   - Loudest bars: #FFFFFF.
4. Live transcript card (flex 1, margin-top 18, padding 16, gap 12, overflow hidden):
   - Header row: "Live transcript" (bold 15px), right "Listening": 12px 700, #0F7048, with 7 x 7 green dot #157A53.
   - Transcript lines (row, gap 10, 14px / 1.5). Timestamp column 40px wide, 12px 800, #6E6790:
     - "31:02" "So the ladder slides away from the wall at 2 feet per second…" (#6E6790)
     - "31:20" "We want dy/dt when the base is 6 feet from the wall. First, write the relationship: x² + y² = 100." (#3E3863)
   - Bookmark pill (inline-flex, 12px 800, #6B4600, bg #FFF0C7, padding 5 / 10, radius 999, bookmark icon 14px): "31:44 · "This will be on the exam"".
   - Latest line "32:05" "Now differentiate both sides with respect to t: 2x dx/dt + 2y dy/dt = 0" (600 weight) followed by a blinking caret: 2 x 16 px bar, #3D1A9E.
5. Control row (space-between, padding 0 / 6):
   - Bookmark: button 56 x 56, bg #FFF0C7, no border, gold icon colour #6B4600. Label below "Bookmark · 2" (small 700).
   - Pause: button 76 x 76, bg #FFFFFF, 4px border #3D1A9E, pause icon 26 filled #3D1A9E. Label "Pause".
   - Stop and save: button 56 x 56, bg #D23B3B, white filled square icon (12 x 12, radius 2). Label "Stop & save".

States shown: recording, listening, with bookmarks and live transcript. Not shown: paused state (only the Pause button is shown), no microphone permission, offline, storage full, or transcription failed.

Interactions:
- Minimise: collapse recording to background (not designed).
- Recording settings: quality, input (not designed).
- Bookmark: add a bookmark at the current timestamp. Counter increments ("Bookmark · 2").
- Pause: pause recording. Button turns to resume (not designed).
- Stop and save: stop, upload and process the recording. Likely goes to lecture results (37) when processing finishes (inferred, not drawn).
- Transcript: auto-follows the latest line. Bookmark pills in the transcript mark bookmarked moments.

Data:
- `startRecording(client, courseId, title)` in `packages/core/src/queries/materials.ts`. Its doc comment says to call it at "Start recording" so bookmarks have a material to attach to. Returns a `Material` with `kind` `recording`.
- `finishRecording(client, materialId, file, durationSeconds, opts)` uploads audio (default content type `audio/mp4`) and returns `{ job_id }`.
- Bookmarks: `bookmarkSchema` and `MaterialBookmark` type for bookmark timestamps and labels.
- Live transcript: core has `queries/realtime.ts`. Not verified whether it provides live transcription for a recording. Open question.
- Material status values: `uploading`, `uploaded`, `processing`, `ready`, `failed`.

---

## 36 · Add a lecture (import after class)

Purpose: add a missed lecture after class by uploading audio, video, slides or a meeting link, name it, then choose outputs.

Layout, top to bottom (gap 14):
1. Header row: back `ib` | "Add a lecture" (H2) | spacer 44.
2. Intro paragraph (14px / 1.55, #4A4468): "Missed recording live? Add the audio, video, slides or meeting link afterwards."
3. Source grid: two columns, gap 10. Four tiles, each a button (`src`): flex 1, column, gap 8, padding 14, radius 20, bg #FFFFFF, 1.5px border #EEE7FF, text left aligned:
   - Audio recording: mic icon, colour #C02B2B. Title "Audio recording" (bold 14px). Sub "m4a, mp3, wav" (small).
   - Video file: video icon, colour #2560CC. "Video file". "mp4, mov".
   - Lecture slides: presentation icon, colour #B8452B. "Lecture slides". "PDF, PPTX".
   - Meeting recording: link icon, colour #157A53. "Meeting recording". "Paste a share link".
4. Attached files card (padding 4 / 16, no outer gap):
   - Row 1 (no top border): badge 40 x 40, radius 12, bg #FDE4E4, text #C02B2B, 10px 800 "M4A". Name "Lecture 14.m4a" (bold 14px). Sub "52:10 · 48 MB". Check badge 24 x 24, radius 8, bg #3D1A9E, white check 14px stroke 3.
   - Row 2 (top border #F0EAFF, padding 12 / 0): badge "PDF" bg #FFE9DC text #B8452B. "Week 7 – Related Rates.pdf". "22 slides". Check badge.
5. Lecture title field: label "Lecture title" (13px 700 #2B1270), then input height 52, radius 16, 1.5px border #E2D8FB, padding 0 / 16, 15px 500 #1F1147. Value "Lecture 14 – Related Rates".
6. Label "Turn it into". Chips: "Notes" (on), "Flashcards" (on), "Quiz" (on), "Podcast" (off).
7. Spacer.
8. Primary button `btn`: "Process lecture · Calculus I".

States shown: two files attached and complete (check icons). Not shown: uploading progress, processing, failed upload, unsupported file type, or no file yet (empty).

Interactions:
- Back: previous screen.
- Source tiles: open the file picker for that type. Meeting tile: paste a share link (input not designed).
- Check badges: show upload complete. Tap to remove a file is not designed.
- Title field: edit.
- Turn it into chips: multi select outputs. Chips map to notes, flashcards, quiz and podcast.
- Process lecture: uploads and queues processing. Likely navigates to the lecture results (37) or a processing state (not designed).

Data:
- Material kinds (database enum `material_kind`): `pdf`, `slides`, `doc`, `audio`, `video`, `image`, `text`, `recording`. Audio tile maps to `audio`, video tile to `video`, slides tile to `slides` or `pdf`. The meeting link has no matching kind (open question).
- Upload: `uploadMaterial` in `materials.ts`. Max size: `MAX_UPLOAD_BYTES` in `packages/core/src/constants.ts`. The Help screen (PlannerProfile file, 45) says up to 500 MB each. Confirm the constant.
- `finishRecording` or `finishMaterialUpload` is used once the file is in storage.
- Outputs (notes, flashcards, quiz, podcast) map to study sets (`study_set_kind`: `notes`, `flashcards`, `quiz`, `podcast`).

---

## 37 · Lecture notes (results)

Purpose: review a processed lecture as numbered notes with timestamps, with tabs for transcript, notes, flashcards and quiz.

Layout, top to bottom (gap 14):
1. Header row (space-between): back `ib` | play button `ib` (bg #3D1A9E, white filled play icon, aria "Play recording").
2. Title block:
   - Meta line: "Calculus I · Dec 1 · 52 min" (small, 700).
   - H1 at 24px: "Lecture 14 – Related Rates".
3. Segmented tabs (`tabs`): "Transcript", "Notes" (selected), "Cards · 24", "Quiz".
4. Note card 1 (padding 16, gap 10, column):
   - Heading row (`nh`, 15px 800 #2B1270): "1. The method", then timestamp chip "04:12" (11px 800 #3D1A9E, bg #F1EBFF, radius 999, padding 3 / 8).
   - Bullets (`bul`, 13px / 1.55, #2B2550). Each bullet has a 6px dot #8B45F5:
     - "Write an equation relating the changing quantities."
     - "Differentiate both sides with respect to time t."
     - "Substitute known values **after** differentiating." (bold "after")
5. Note card 2:
   - Heading "2. Sliding ladder example" with chip "28:40".
   - Formula block: bg #F6F2FF, radius 14, padding 10 / 12, 14px / 1.6, 700 weight, #2B1270, three lines:
     - "x² + y² = 100"
     - "2x·dx/dt + 2y·dy/dt = 0"
     - "dy/dt = −(6·2)/8 = −1.5 ft/s"
   - Gold bookmark pill: "31:44 · Exam hint from Prof. Okafor".
6. Note card 3:
   - Heading "3. Expanding circle" with chip "38:05".
   - One bullet: "dA/dt = 2πr · dr/dt".

States shown: Notes tab selected. Not shown: Transcript, Cards and Quiz tab contents; processing; failed processing.

Interactions:
- Back: previous screen (lecture list or course).
- Play recording (header): play the audio.
- Tabs: switch content. Transcript, Cards (24) and Quiz tabs are designed as labels only.
- Timestamp chips: seek the recording to that time (assumed, not designed).
- Gold bookmark pills: seek to bookmark (assumed).

Data:
- Material row (kind `recording`), its `MaterialWithTranscript` for the transcript tab.
- `MaterialBookmark` for the gold pills (timestamp and label).
- Notes come from a `notes` study set. Section numbers and timestamps are structured note content.
- Cards count: flashcards from the `flashcards` set linked to the lecture.
- Quiz: `quizzes` queries.

---

## 38 · Summarize a video (paste link or upload)

Purpose: paste a YouTube link (or upload a video) and choose what to make from it, then summarise.

Layout, top to bottom (gap 14):
1. Header row: back `ib` | "Summarize a video" (H2) | spacer 44.
2. Link field group (gap 6):
   - Label "YouTube link" (13px 700 #2B1270).
   - Input shell (row, gap 8, height 56, radius 999, 2px border #8B45F5, bg #FFFFFF, padding 0 / 6 / 0 / 16, shadow `0 0 0 4px rgba(139,69,245,.12)`): link icon (#6E6790, 20px), text input flex 1 with value "youtube.com/watch?v=k9cX2mQ" (14px 500 #1F1147, no border, transparent), and a "Paste" chip (on style, height 42).
   - The focused state is drawn: purple 2px border and outer glow.
3. Preview card (padding 0, overflow hidden):
   - Thumbnail: height 170, bg #1F1147, centred. Title text "THE KREBS CYCLE" (22px / 1.2, 800, #FFFFFF) at top-left (inset 18). Decorative ring bottom-right (70 px, 6px border #F5B81C, right and bottom edges coloured #8B45F5 and #4FC48F). Centre play button 58 px circle, bg rgba(255,255,255,.92), icon #1F1147 filled 24px. Duration badge "9:12" bottom-left (11px 800, white, bg rgba(0,0,0,.6), padding 3 / 7, radius 6).
   - Caption block (padding 12 / 14): title "The Krebs Cycle in 9 Minutes" (bold 15px). Sub "Science Simplified · 1.2M views" (small).
   - Note: the thumbnail is a drawn placeholder. The real app should use the video's own thumbnail.
4. Divider row: line, "or", line (13px 600 #6E6790).
5. Secondary button `btn2`: upload icon, "Upload video or recorded lecture".
6. Save-to row (space-between): "Save to" (14px 700) and course chip with 10 x 10 green dot #157A53: "Biology 101".
7. Chips row: "Timestamped notes" (on), "Key takeaways" (on), "Flashcards" (off).
8. Spacer.
9. Primary button `btn` with sparkle icon: "Summarize video".

States shown: link pasted, preview loaded, two outputs on. Not shown: invalid link, loading preview, no preview (before paste), or "Paste" button in a pressed state.

Interactions:
- Back: previous screen.
- Paste: read clipboard into the link field and fetch preview (assumed).
- Link field: edit URL. Preview updates when a valid YouTube link is entered (assumed).
- Upload button: opens a video file picker.
- Save to: change course (picker not designed).
- Output chips: multi select.
- Summarize video: starts processing, then shows the summary (39).

Data:
- Video metadata (title, channel, view count, duration, thumbnail) is not in `packages/core`. Open question on where it comes from.
- The material kinds enum has no YouTube or URL kind. Confirm how a link is stored (likely `video` material with a source URL, or a separate path).
- Course selection: course list from `courses.ts`.
- Output chips map to study set kinds (`notes`, `flashcards`).

---

## 39 · Video summary with timestamps

Purpose: watch a summarised video with a TL;DR and a clickable list of timestamped sections.

Layout, top to bottom (gap 12):
1. Header row: back `ib` | "Video summary" (H2) | more `ib` (more-horizontal icon).
2. Player block: height 150, radius 22, bg #1F1147, overflow hidden, flex none.
   - Title "THE KREBS CYCLE" (18px / 1.2, 800, #FFFFFF), top-left inset 16.
   - Bottom control bar (absolute, bottom 0, padding 10 / 14, gap 10, bg rgba(0,0,0,.45)):
     - Play icon (16 px, white, filled).
     - Progress track flex 1, height 4, radius 4, bg rgba(255,255,255,.3). Fill width 26%, bg #F5B81C.
     - Time "2:24 / 9:12" (11px 700, #FFFFFF).
3. Title block: "The Krebs Cycle in 9 Minutes" (bold 16px). Sub "Saved to Biology 101 · 6 sections" (small).
4. TL;DR card (bg #F6F2FF, border #E8DEFF, padding 12 / 14, gap 6):
   - Row: Mascot size 26, then "TL;DR" (bold 13px).
   - Text 13px / 1.5, #3E3863: "Acetyl-CoA joins oxaloacetate to form citrate, which is oxidised step by step, releasing 2 CO₂ and loading NADH and FADH₂ for the ETC."
5. Chapter list card (padding 0 / 14, flex 1, overflow hidden). Rows (`trow`: row, gap 12, padding 12 / 0, top border #F0EAFF except first):
   - Timestamp button (`tbtn`): 12px 800, #FFFFFF on #3D1A9E, radius 10, padding 5 / 8, flex none.
   - Title (bold 14px) and description (small, line 1.5):

| Time | Title | Description | Button style |
|---|---|---|---|
| 0:00 | Why the cycle matters | Links glycolysis to the electron transport chain. | default |
| 0:48 | Acetyl-CoA enters | Pyruvate loses CO₂ and becomes a 2-carbon unit. | default |
| 2:15 | Citrate formation | 2C + 4C oxaloacetate → 6C citrate. Now playing. | active: bg #F5B81C, text #2A0F5C |
| 4:30 | NADH & FADH₂ loading | 3 NADH and 1 FADH₂ per turn. | default |
| 8:20 | Recap | (no description) | default |

States shown: playing at 2:24, with the 2:15 chapter active. Not shown: paused, loading, or summary still processing.

Interactions:
- Back: previous screen (lecture or video list).
- More: menu for rename, delete, change course (not designed).
- Play icon and progress track: play or seek (assumed).
- Chapter timestamp button: seek to that time and set the active chapter (assumed).

Data:
- Video material (`video`), summary notes (a `notes` study set), TL;DR text (content from the summary).
- Chapters: structured notes with timestamps (`start` times in seconds). Exact field not confirmed.
- Saved course name from the course record.
- Progress and total duration from playback position (`savePodcastPosition` is for podcasts; a video equivalent is not in core).

---

## Open questions (LectureVideo)

1. Live recording transcript: source is not confirmed. Check `packages/core/src/queries/realtime.ts` for live transcription. If none, the live transcript needs a backend job.
2. "Stop and save" destination is inferred as lecture results (37). Processing status view (after stop, before results) is not designed.
3. Paused recording state is not designed. Only the Pause button is drawn. Resume button label and state are missing.
4. Microphone permission, offline recording, low storage and transcription failure states are not designed. The Help screen (45 in PlannerProfile) asks "Can I record lectures offline?" with no answer.
5. Meeting recording link (import tile 4) has no matching material kind. Confirm how it is stored and processed.
6. YouTube link: no material kind for URL or YouTube. Confirm the storage path and the metadata source (title, views, thumbnail, duration).
7. Video thumbnail is a drawn placeholder. Real thumbnails and their fallback are not designed.
8. The video summary subtitle says "6 sections", but five chapters are listed. Confirm the count and whether a sixth row is missing.
9. Chapter description "Now playing." is written as copy. It should come from state (the active chapter), not static text.
10. Lecture import shows course "Calculus I", while the video summary is saved to "Biology 101". Both are valid samples, but the course picker behaviour should be specified.
11. Bookmark count says 2, but only one bookmark is visible in the transcript. The count should come from the bookmarks list.
12. Notes timestamp chips and bookmark pills: tap behaviour (seek) is not designed.
13. Upload size limit: the Help screen says 500 MB. Confirm `MAX_UPLOAD_BYTES`.
14. Empty states are missing: no lectures yet, no videos yet, no notes or cards yet on the results screen.
15. Loading and processing states are missing on screens 36, 38 and 39.
16. Tab Bar is absent on all five screens. Confirm these are pushed or modal flows.
17. The waveform heights on screen 35 are fixed decorative values. Confirm whether they should follow real audio levels.
