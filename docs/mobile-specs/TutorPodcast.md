# Mobile spec: TutorPodcast (design section 7 · AI Tutor & podcast)

Source: `design/TutorPodcast.dc.html`. Canvas note: `design/canvas.json` has no notes for this artboard (only title, size, page = mobile, frame 2402 x 1110 at y 7380).

Five phone screens, labelled 30 to 34 on the canvas:

| # | Canvas label | Screen name for the app | Route suggestion |
|---|---|---|---|
| 30 | Tutor · lesson plan | Lesson plan (course lesson overview) | `/tutor/[courseId]/lesson/[lessonId]` |
| 31 | Tutor · lesson view | Lesson part view | `/tutor/[courseId]/lesson/[lessonId]/[partIndex]` |
| 32 | Tutor chat | Tutor chat thread | `/tutor/[courseId]/chat/[threadId]` |
| 33 | Podcast generator | Create a podcast | `/podcasts/new` |
| 34 | Podcast player | Now playing | `/podcasts/[podcastId]` |

Notes on the frame: the phone frame (410 x 864, 60px radius, grey bezel) and the dynamic island placeholder (120 x 34, top 11, centred) are presentation only. Do not build them. Screen size is 390 x 844 with a 50px corner radius on the mock. Real app uses device safe areas.

No Tab Bar appears on any of these five screens. They are treated as full-screen pushed screens (assumption, see open questions).

## Shared tokens used on these screens

These are hex values as written in the HTML. Check each against `packages/tokens/src/index.ts` before use. Colors marked (brand) match names in tokens (`purple` #8B45F5, `inkViolet` #3D1A9E, `gold` #F5B81C).

| Role | Hex | Where |
|---|---|---|
| Primary / Ink Violet (brand) | #3D1A9E | primary buttons, selected chips, selected segments, user bubble, played waveform |
| Purple (brand) | #8B45F5 | icons on diagram, focus ring, bullet dots |
| Heading ink | #2B1270 | H1, chip text, button text (secondary) |
| Body ink | #1F1147 | card body, AI bubble text |
| Body text | #4A4468 | paragraphs |
| Muted | #5F5880 | labels, subtitles |
| Muted 2 | #6E6790 | placeholder, inactive text |
| Hairline | #EEE7FF | card borders, icon-button border |
| Chip border | #E6DDFB | chips |
| Secondary button border | #E2D8FB | btn2 |
| Lavender tint | #F1EBFF | source pill bg, avatars, icon tints |
| Completed step | #157A53 | done number circle, done part segment |
| Course label pink | #8E2259 | "INTRO TO PSYCHOLOGY", "PART 2 OF 5" |
| Course card bg | #F9E1EE, border #F5CFE3 | lesson header card |
| Exam tip bg | #FFF7E0 | exam tip callout; icon #9A5B00, text #5A3A00 |
| Continue-button side circle | #7A4DF0 | play badge inside primary button |

Screen background: `linear-gradient(180deg, #ECE3FF 0%, #F8F5FF 34%, #FFFFFF 100%)`. Podcast player (34) overrides this with `linear-gradient(180deg, #D9C8FF 0%, #F1EBFF 50%, #FFFFFF 100%)`.

Common type and components (all screens):

| Token | Spec |
|---|---|
| H1 | Plus Jakarta Sans 800, 28px / 1.15, letter-spacing -0.025em, #2B1270 (some uses 22 to 25px, noted per screen) |
| H2 | Plus Jakarta Sans 800, 17px / 1.3, #1F1147 |
| Body | 14px / 1.55, #4A4468 |
| Small | 12px, #5F5880 |
| Label (uppercase) | 12px 800, letter-spacing .06em, uppercase, #5F5880 |
| Primary button (`btn`) | height 54, radius 999, bg #3D1A9E, text Plus Jakarta Sans 700 16px #FFFFFF, full width |
| Secondary button (`btn2`) | height 52, radius 999, 1.5px border #E2D8FB, bg #FFFFFF, text 700 15px #2B1270, full width |
| Chip | height 36, padding 0 14px, radius 999, bg #FFFFFF, 1.5px border #E6DDFB, text 600 13px #2B1270, nowrap. Selected: bg #3D1A9E, border #3D1A9E, text #FFFFFF |
| Icon button (`ib`) | 44 x 44, radius 999, 1px border #EEE7FF, bg #FFFFFF, icon colour #2B1270 |
| Icon | 20 x 20, stroke 2, round caps and joins, currentColor (Feather-style line icons) |
| Card | bg #FFFFFF, 1px border #EEE7FF, radius 24, padding 16, shadow `0 8px 24px rgba(74,31,184,.06)` |
| Segmented control | container bg #EFE9FF, radius 999, padding 4, gap 4. Buttons flex 1, height 38, radius 999, 700 13px #5F5880. Selected: bg #3D1A9E, text #FFFFFF |
| Screen padding | top 62, sides 20, bottom 34 (the 104px bottom pad used on Planner is not used here). Column gap 14 to 16 |

Icons used (Feather-style names): `chevron-left`, `file-text` (sources), `x` (close), `volume-2` (read aloud), `play` (filled), `pause` (filled), `check`, `plus`, `paperclip`, `mic`, `send`, `more-horizontal`, `chevrons-down` (minimise), `download`, `rotate-ccw` with 15 (back 15s), `rotate-cw` with 15 (forward 15s), `moon` (sleep timer), `headphones` (generate podcast), `bulb` (exam tip, rendered as a lamp icon), `arrow-right` (diagram). Icon names are approximate matches for the drawn paths. Confirm against the icon set the app uses.

---

## 30 · Lesson plan

Purpose: overview of one AI-generated lesson (5 parts) built from a course's materials, with progress and a Continue button.

Layout, top to bottom (gap 14):
1. Header row (space-between): back `ib` (chevron-left) | title "AI Tutor" (H2) | `ib` "Lesson sources" (file-text icon).
2. Course card (bg #F9E1EE, border #F5CFE3, radius 24, padding 16, flex row):
   - Course label "INTRO TO PSYCHOLOGY": 12px 800, #8E2259.
   - Lesson title "How Memory Works": 800 22px / 1.2, #4D1030.
   - Source line "Built from Lecture 7 slides, Ch. 6 PDF, lecture audio": 12px, #6E1D45.
   - Mascot, size 70, right side.
3. Progress row (space-between): label "Lesson plan · 5 parts · 1 h 10 m" (Label style), percentage "35%" (12px 800, #5F5880).
4. Five step rows. Each: card-like row, bg #FFFFFF, 1px border #EEE7FF, radius 20, padding 12 / 14, gap 12. Number circle 32 x 32 at left.
5. Spacer (flex 1).
6. Primary button (`btn`), content space-between, padding 0 6px: left 42 x 42 circle bg #7A4DF0 with filled play icon (white); centre text "Continue part 2"; right 42px spacer.

Step rows:

| # | State | Circle | Title | Subtitle | Extra |
|---|---|---|---|---|---|
| 1 | done (opacity .75) | bg #157A53, white check icon 15px stroke 3 | What is memory? | Encoding, storage, retrieval · 10 min | none |
| 2 | current (border 2px #3D1A9E, bg #F6F2FF) | bg #3D1A9E, white "2" | The multi-store model | Atkinson & Shiffrin · 15 min | progress bar: height 6, track #EDE6FF, fill 60% #3D1A9E |
| 3 | upcoming | bg #F1EBFF, text #3D1A9E "3" | Working memory | Baddeley & Hitch · 15 min | none |
| 4 | upcoming | bg #F1EBFF, text "4" | Levels of processing | Craik & Lockhart · 12 min | none |
| 5 | upcoming | bg #F1EBFF, text "5" | Forgetting & interference | + checkpoint quiz · 18 min | none |

Step titles: Plus Jakarta Sans bold 14px (`<b>`), #1F1147. Subtitle 12px #5F5880.

Number circle: 32 x 32, radius 999, font 800 13px.

States shown: mixed (1 done, 1 current, 3 upcoming). No locked state, no empty state, no loading state.

Interactions (inferred where not drawn):
- Back chevron: pop to previous screen (Courses or course hub).
- "Lesson sources" icon: not designed (open question).
- "Continue part 2" button: opens lesson part view (31) for part 2.
- Tapping a step row: not drawn; assumed to open that part (open question).

Data:
- `getLesson()` in `packages/core/src/queries/lessons.ts` returns the lesson with parts.
- `lessonPercent(parts)` computes percent from `completed_at`.
- `LessonPart` type: `content` is typed `LessonContent`. Confirm exact fields for title, minutes and source.
- Course: course name and "Lecture 7 slides, Ch. 6 PDF" source list come from the lesson's materials (`listMaterials`).

Discrepancy: 35% does not match a simple count (1 of 5 done plus 60% of part 2 gives 32%). Treat 35% as literal copy and confirm the rule in `lessonPercent`.

---

## 31 · Lesson part view

Purpose: read one part of a lesson, check understanding with a quick question, then go on or ask the tutor.

Layout, top to bottom (gap 14):
1. Top row (space-between):
   - Close `ib` (x icon) left.
   - Segmented progress: five pills, each 28 x 6, radius 6, gap 5. Colours: part 1 #157A53 (done), part 2 #3D1A9E (current), parts 3 to 5 #E2D8FB (upcoming).
   - Read-aloud `ib` (volume-2) right.
2. Title block:
   - "PART 2 OF 5": 12px 800, #8E2259 (sm style).
   - "The multi-store model": H1 at 25px, margin-top 2.
3. Body paragraph (15px, #4A4468): "Memory moves through three separate stores. Information only moves forward if you pay attention to it or rehearse it."
4. Diagram card (padding 14, gap 10, column):
   - Row of three boxes with arrows between:
     - Box 1: "Sensory" then line break then "< 1 sec" (small, 600).
     - Arrow: 20px right arrow, stroke #8B45F5.
     - Box 2: "Short-term" then "~20 sec · 7±2".
     - Arrow.
     - Box 3: "Long-term", bg #3D1A9E, text #FFFFFF, with "unlimited" in #D9CCFF (12px 600).
   - Box style: 2px border #3D1A9E, radius 16, padding 10 / 8, centred, 12px 800 #2B1270, bg #FFFFFF, flex 1.
   - Caption row under boxes: "attention →" and "rehearsal →", 12px 700, padding 0 18.
5. Exam tip callout: bg #FFF7E0, radius 20, padding 12 / 14, row, icon lamp (#9A5B00, 20px) top-aligned. Text 13px / 1.5, #5A3A00: bold "Exam tip:" then "Dr. Chen said in lecture 7 to know one strength and one criticism of this model."
6. Quick check card (padding 14, gap 10):
   - Question (bold 14px): "Quick check: What moves info from STM to LTM?"
   - Two equal chips: "Rehearsal" (selected, `on` style) and "Sensory input" (unselected).
7. Spacer.
8. Button row (gap 10): secondary `btn2` with a Mascot at size 28 then "I'm stuck"; primary `btn` "Next part". Both 100% width, flex none, so they split the row.

States: selected answer (Rehearsal). Answer feedback (correct or wrong) is not shown. No states for part not yet read, or last part (no "Finish" label shown).

Interactions:
- Close: leave lesson, back to lesson plan (30).
- Read aloud: starts text-to-speech for the part (icon only; behaviour not designed).
- Quick check chips: select an answer (single choice). Feedback not designed.
- "I'm stuck": not linked in the design. Assumed to open the tutor chat (32) with the part as context (open question).
- "Next part": completes the part (`completeLessonPart`) and shows part 3.

Data:
- `LessonPart.content` (`LessonContent`) for body, diagram and quick check. The diagram (three boxes) is likely a content type. Confirm.
- `completeLessonPart(client, partId)` sets `completed_at`.
- Exam tip text is content from a lecture (source reference "lecture 7").

---

## 32 · Tutor chat

Purpose: free-form chat with the course tutor, answers cite course sources, and quick prompt chips help the student.

Layout, top to bottom (gap 12, padding-bottom 24):
1. Header row (space-between):
   - Back `ib`.
   - Centre group (gap 8): Mascot size 36, then column: "Stoodley Tutor" (bold 15px) and "Intro to Psychology" (small).
   - More `ib` (more-horizontal icon).
2. Message list (flex 1, gap 10, overflow hidden):
   - User bubble (right aligned, max width 78%): bg #3D1A9E, text #FFFFFF 14px / 1.5, radius 22 22 6 22, padding 12 / 14. Text: "What's the difference between short-term memory and working memory?"
   - AI bubble (left, max width 86%): bg #FFFFFF, 1px border #EEE7FF, radius 22 22 22 6, padding 12 / 14, text #1F1147 14px / 1.5, gap 8, column.
     - Paragraph: "Good question. They're closely linked but not the same:"
     - Paragraph with bold "Short-term memory" then "is a single, passive store that holds info for ~20 seconds."
     - Paragraph with bold "Working memory" (Baddeley & Hitch) "is an active workspace with parts: a phonological loop, a visuospatial sketchpad and a central executive."
     - Source pill: inline-flex, gap 6, 11px 700 #3D1A9E, bg #F1EBFF, radius 999, padding 4 / 10, align-self flex-start, document icon 13px. Text: "Lecture 7 slides · p. 12".
   - User bubble: "Can you give me an example?"
   - AI bubble: "Doing 14 × 6 in your head: you hold "14" in the phonological loop while the central executive does the maths. Short-term memory just stores; working memory stores and processes." ("and" in italic).
3. Suggestion chips row (gap 8, overflow hidden, margin-right -20 so the last chip is cut off at the edge): "Quiz me on this", "Explain simpler", "Make flashcards". Standard chip style.
4. Composer card (padding 10 / 10 / 10 / 16, radius 26, gap 10, column):
   - Placeholder text (14px, #6E6790): "Ask anything about this course…"
   - Bottom row (space-between):
     - Left group (gap 8): attach `ib` 36 x 36 (plus icon 18px), chip "Explain like I'm 12" (height 36).
     - Right group (gap 8): voice `ib` 36 x 36 no border (mic icon 18px), send button 40 x 40 bg #3D1A9E, white send icon 18px.

States shown: populated conversation only. Not shown: empty thread, streaming or typing indicator, sending, error, and tutor answers with no source.

Interactions (inferred where not drawn):
- Back: previous screen.
- More: thread actions (rename, delete). `renameThread` and `deleteThread` exist in core. Menu not designed.
- Suggestion chips: insert a prompt (Quiz me, Explain simpler, Make flashcards) and send. Assumed.
- Source pill: opens the source material at the page (not designed; open question).
- Attach: attach file or material to the message (not designed).
- Voice: speech-to-text input (not designed).
- Send: `sendTutorMessage`.

Data:
- `listThreads(courseId)`, `listMessages(threadId)`, `sendTutorMessage(...)`, `renameThread`, `deleteThread` in `packages/core/src/queries/tutor.ts`.
- `TutorThread` and `TutorMessage` types. Confirm citation fields for the source pill (source name and page).
- `matchChunks` is in the same file. Likely used for retrieval, not UI.
- Course name "Intro to Psychology" from the course record.

---

## 33 · Create a podcast

Purpose: pick sources, hosts, length, style and focus topics, then generate a two-host audio review.

Layout, top to bottom (gap 14):
1. Header row: back `ib` | "Create a podcast" (H2) | spacer 44.
2. Sources card (padding 14, gap 10):
   - "Biology 101 · 2 sources" (small, 700).
   - Source chips (height 32): "Lecture 12.pdf" (bg #FDE3EE, border #FDE3EE, text #8E2259); "Week 6 slides" (bg #FFE9DC, border #FFE9DC, text #8F3520); "+" (default chip, add more sources).
3. Label "Hosts".
4. Two host cards side by side (gap 10), each `voice` card (flex 1, radius 20, padding 12, border 1px #EEE7FF, bg #FFFFFF, row, gap 10):
   - Avatar circle 38 x 38: "S" bg #F1EBFF text #3D1A9E (Sam); "J" bg #FFF0C7 text #6B4600 (Jo). Font 800 14px.
   - Name bold 14px ("Sam", "Jo") and subtitle small ("Warm · explains", "Bright · asks").
5. Label "Length". Segmented control: "5 min", "10 min" (selected), "20 min".
6. Label "Style". Segmented control: "Casual chat", "Deep dive", "Exam review" (selected). Values map to the database enum `podcast_style` (`casual_chat`, `deep_dive`, `exam_review`).
7. Label "Focus topics". Wrap of chips (gap 8): "Glycolysis" (on), "Krebs cycle" (on), "Electron transport" (off, label shown as "Electron transport" in the HTML), "ATP synthase" (on), "Fermentation" (off).
   - Note: the chip reads "Electron transport" in the HTML, not "Electron transport chain".
8. Spacer.
9. Primary button `btn` with headphones icon (24, stroke 2) then "Generate podcast".

States shown: populated form. Selected host state is not shown (see open questions). No validation state, no generating state.

Interactions:
- Back: previous screen.
- "+" source chip: pick more materials from the course (not designed).
- Host cards: pick a voice (selection not designed).
- Length and Style segments: single select.
- Focus topic chips: toggle (multi select).
- Generate podcast: starts a generation job. Then likely goes to the podcast player (34) or a queued state. Not designed.

Data:
- Sources are course materials (`listMaterials`, `materials.ts`).
- Study set kind `podcast` in `study_sets`, and `Podcast` type in `packages/core/src/types.ts` (`script` is `PodcastScriptLine[]`).
- Style enum `podcast_style` (casual_chat, deep_dive, exam_review). Matches the three segments.
- Focus topics: no core query found for topic lists. Source unknown (open question).

---

## 34 · Now playing (podcast player)

Purpose: play a generated two-host podcast with transcript, speed, skip and sleep timer.

Background: `linear-gradient(180deg, #D9C8FF 0%, #F1EBFF 50%, #FFFFFF 100%)`.

Layout, top to bottom (gap 14):
1. Header row (space-between): minimise `ib` (chevrons-down icon) | "NOW PLAYING" (label-style 800 12px, muted) | download `ib`.
2. Artwork panel: height 230, radius 32, bg #3D1A9E, overflow hidden, content centred.
   - Two decorative rings, absolute, centred: 300 px diameter with 2px border rgba(255,255,255,.12); 220 px diameter with 2px border rgba(255,255,255,.18).
   - Centre disc 150 x 150, radius 999, bg #EDE4FF, containing Mascot size 124.
   - Tag bottom-left (absolute, left 16, bottom 14): "EXAM REVIEW", 11px 800, #FFFFFF, bg rgba(255,255,255,.18), padding 5 / 10, radius 999.
3. Title block: H1 at 22px "Cellular Respiration, Explained". Sub-line 13px small: "Biology 101 · Sam & Jo · 10 min".
4. Waveform row: height 40, gap 3, centred vertically. About 60 bars, 4px wide, radius 4, heights 10 to 36px (fixed decorative values in the HTML).
   - First 13 bars: #3D1A9E (played).
   - Remaining bars: #C9B8F5 (unplayed).
   - Sample shows about 36% played.
5. Time row (space-between, 12px 700 small, margin-top -8): "3:42" left, "10:15" right.
6. Controls row (space-between, padding 0 4px):
   - Speed chip "1.25×" (height 40, 800 weight, aria "Playback speed 1.25x").
   - Back 15s `ib` 52 x 52 (rotate-ccw icon), aria "Back 15 seconds".
   - Play/pause `ib` 72 x 72, bg #3D1A9E, white pause icon 28 filled, shadow `0 10px 24px rgba(61,26,158,.35)`, aria "Pause". Border 0.
   - Forward 15s `ib` 52 x 52 (rotate-cw icon), aria "Forward 15 seconds".
   - Sleep timer chip 52 x 40 (moon icon 18px), aria "Sleep timer".
7. Transcript card (padding 10, flex 1, overflow hidden, column gap 2):
   - Header row (padding 4 / 6 / 6): "Transcript" (bold 14px) and "Auto-scroll on" (small 700).
   - Rows (`tl`: row, gap 10, 13px / 1.5, padding 8 / 10, radius 14):
     - Speaker name bold, flex none. "Sam" in #3D1A9E, "Jo" in #8A5A00.
     - Text in #6E6790 (Sam line 1), #1F1147 600 (Jo line, highlighted), #1F1147 (Sam line 3).
   - Active row (Jo) has bg #F1EBFF. The active row is the current transcript segment.
   - Lines: "So glycolysis gives us a tiny profit, just two ATP." (Sam); "Wait, so where does the big payoff actually happen?" (Jo, active); "The electron transport chain, about 26 to 28 ATP…" (Sam).

States shown: playing, with a played position and an active transcript line. Not shown: paused state, loading or buffering, download progress, error, or minimised mini player.

Interactions:
- Minimise: collapse to a mini player (not designed; open question).
- Download: save audio for offline (not designed).
- Speed chip: cycle playback speed. Default 1.25× comes from Settings (Default speed).
- Back 15s / forward 15s: seek by 15 seconds.
- Play/pause: toggle.
- Sleep timer: set a sleep timer (not designed).
- Transcript lines: auto-scrolls. Tap a line to seek (assumed, not designed).
- Waveform: seek (assumed, not designed).

Data:
- `getPodcast(...)` in `packages/core/src/queries/podcasts.ts`. The `Podcast` type gives `script` as `PodcastScriptLine[]`, which feeds the transcript.
- `savePodcastPosition(client, setId, seconds)` saves playback position. Use for resume.
- Podcast duration and title come from the study set (`study_sets`) row.
- Speed default: profile settings.

---

## Open questions (TutorPodcast)

1. Lesson plan progress shows "35%". A count of parts (1 done + 60% of part 2, over 5) gives 32%. Confirm the rule in `lessonPercent`.
2. "Lesson sources" icon on screen 30: no destination in the design.
3. "I'm stuck" on screen 31: no link. Confirm it opens the tutor chat with the part as context.
4. Quick-check feedback (correct, wrong, explanation) is not designed.
5. Lesson step tap behaviour is not drawn. Only the "Continue" button is designed.
6. Podcast host cards on screen 33 show no selected state. Sam and Jo look identical. Confirm single-select and how the selected host looks.
7. "Focus topics" source is not defined. No topic list query found in `packages/core`.
8. Generating state, queued state and failure state for podcasts are not designed. Same for tutor "sending", "streaming" and "error" states.
9. Empty states are missing: new course with no materials, no tutor thread yet, no podcasts yet.
10. Tab Bar is absent on all five screens. Confirm the tutor and podcast flows are stack screens. If Tutor is a tab, the Tab Bar and its active state are needed.
11. Source pill in tutor chat: tap target (material and page) is not designed.
12. Minimised mini player for podcasts (collapsed bar above the tab bar) is not designed.
13. Sleep timer and download are icon-only with no sheet or menu designed.
14. Waveform heights are fixed decorative values. Confirm whether the app should derive bars from real audio, or use a generic waveform.
15. Subject accent colours (#8E2259 pink label, #157A53 done green) are used as semantic colours. Confirm the palette for "done" and course accents against tokens.
