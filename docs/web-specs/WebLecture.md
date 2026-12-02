# Web spec: Lecture notes (design file WebLecture)

Source: `design/WebLecture.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Lecture notes" at x 0, y 4480, 1440x1000, `expand: fill`, interactive). No design note in `canvas.json` for this artboard.

Components referenced: `WebSidebar` (`docs/web-specs/WebSidebar.md`, `active="lectures"`, hint 100% x 1000px). The mobile counterpart is `docs/mobile-specs/LectureVideo.md` (lecture note taker and video summarizer).

## Page frame and grid

| Item | Value |
|---|---|
| Reference frame | 1440 x 1000. Page is fluid: `.app` has `min-height: 100vh` |
| Root (`.app`) | flex, wrap, min-height 100vh, font `'Plus Jakarta Sans', system-ui, sans-serif`, colour #1F1147, bg #F8F5FF |
| Sidebar wrapper (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, `border-right: 1px solid #E4DAFF`. Holds `WebSidebar` |
| Main (`.main`) | `flex: 999 1 560px`, min-width 0, padding `24px clamp(16px, 3vw, 32px) 32px`, box-sizing border-box, column, gap 20 |
| Split (`.split`) | flex, wrap, gap 20, align flex-start |
| Transcript column (`section.left`, aria "Transcript") | `flex: 1 1 360px`, min-width 0, column, gap 16 |
| Notes column (`section.right`, aria "Lecture notes") | `flex: 1.4 1 440px`, min-width 0, column, gap 16 |
| Max content width | None |

Derived at 1440 (verify in browser): main about 1200px, content about 1136px after side padding. Transcript column about 490px and notes column about 625px (basis plus shared free space in a 1 : 1.4 ratio). The split wraps to one column when the content width falls below about 820px (360 + 440 + 20 gap).

Sidebar width conflict: the wrapper's basis is 240px. `WebSidebar.dc.html` is authored at 260px (canvas artboard w 260). Confirm with the sidebar spec.

## Design tokens (as used on this screen)

| Role | Value |
|---|---|
| Ink (body) | #1F1147 |
| Heading ink | #2B1270 |
| Transcript text | #4A4468 |
| Note bullets and body | #2B2550 (bullets), #2B1270 (formula) |
| Secondary text | #5F5880 (`.sm`, timestamps) |
| Ink Violet (play button, active timestamp, speed chip text, waveform played) | #3D1A9E |
| Lavender (speed chip bg, timestamp badge bg, active transcript row bg, formula block bg) | #F1EBFF; formula block #F6F2FF |
| Bullet dot | #8B45F5 |
| Waveform unplayed | #C9B8F5 |
| Bookmark chip | bg #FFF0C7, text #6B4600 |
| Course dot | #2560CC |
| Record button | bg #D23B3B (see open questions) |
| Tabs track | bg #EFE9FF, selected tab bg #fff, text #2B1270, shadow `0 1px 4px rgba(31,17,71,.12)` |
| Card border | #EEE7FF; shadow `0 8px 24px rgba(74,31,184,.05)` |
| Player card | same card; padding 14px 18px |
| Link | #4A1FB8, hover #2B1270 |

Typography: Plus Jakarta Sans. Baloo 2 loaded, unused here.

| Class / role | Spec |
|---|---|
| Lecture title (h1) | 800 30px / 1.15, letter-spacing -0.025em, #2B1270, margin 4px 0 0 |
| Meta line | `.sm` 700 with 10x10 dot radius 4 |
| Panel title (b) | 16px (Transcript) |
| Note heading (`.nh`) | 17px 800 #2B1270, gap 10 |
| Timestamp badge (`.tsb`) | 12px 800 #3D1A9E, bg #F1EBFF, radius 999, padding 3px 9px |
| Transcript row (`.tr`) | 14px / 1.55, padding 8px 10px, radius 14, gap 12 |
| Transcript timestamp (`.ts`) | 12px 800 #5F5880, width 44, flex none, padding-top 2px |
| Bullet (`.bul`) | 15px / 1.55, #2B2550, gap 10 |
| Formula block | 700 15px / 1.8 Plus Jakarta Sans, #2B1270 |
| Bookmark chip (`.bm`) | inline-flex, gap 6, 12px 800 #6B4600, bg #FFF0C7, radius 999, padding 5px 10px. Bookmark icon 14px |
| Tab button | height 38, padding 0 18px, 700 14px, #5F5880, transparent, radius 999, border 0 |

Shared primitives (defined in this file's `<style>`):

| Class | Spec |
|---|---|
| `.btn` | inline-flex, centred, gap 8, height 46, padding 0 20px, radius 999, no border, 700 15px, bg #3D1A9E, #fff, nowrap |
| `.btn2` | as `.btn`, border 1.5px #E2D8FB, bg #fff, text #2B1270 |
| `.ib` | 40x40, radius 999, border 1px #EEE7FF, bg #fff, colour #2B1270, padding 0 |
| `.card` | bg #fff, border 1px #EEE7FF, radius 24, padding 20, shadow as above |
| `.tabs` | flex, gap 4, bg #EFE9FF, radius 999, padding 4, align-self flex-start, wrap. Child `button` styles as in the tab row above. `.s` = selected |
| `.wv` | waveform: flex 1, min-width 0, height 48, gap 3, overflow hidden, align centre. Child `span` width 4, radius 4, bg #C9B8F5, flex none. `.p` played bg #3D1A9E |
| `.bul::before` | 7x7 dot, #8B45F5, radius 999, margin-top 8, flex none |
| `.r` | flex, centre, gap 12 |
| `.sb` | flex, centre, space-between, gap 12, wrap |

Hover, focus and active: the only hover rule is `a:hover { color: #2B1270 }`. No hover or focus styles for `.btn`, `.btn2`, `.ib`, the tabs, transcript rows, or the waveform. See open questions.

## Screen: Lecture notes (Lecture 14 · Related Rates)

### Header (`.sb`, main column)

| Order | Element | Spec |
|---|---|---|
| 1 | Meta line (`.r.sm`, gap 8, 700) | 10x10 square dot radius 4, #2560CC. Text "Calculus I · Tue, Dec 1 · 52 min · recorded live" |
| 1a | Title (h1) | "Lecture 14 – Related Rates" (en dash). 800 30px / 1.15, letter-spacing -0.025em, #2B1270, margin 4px 0 0 |
| 2 | Actions (`.r`, gap 8, wrap) | `.btn2` "Export" with upload icon (M12 4v12 / M7 11l5 5 5-5 / M4 20h16). `.btn` "Record new lecture", bg overridden to #D23B3B, with a 10x10 white dot (radius 999) before the label |

### Player card (`.card.r`, padding 14px 18px, gap 14, wrap)

| Order | Element | Spec |
|---|---|---|
| 3 | Play button (`.ib`, aria "Play recording") | 48x48, bg #3D1A9E, colour #fff, border 0. Filled play icon (path M8 5v14l11-7z, fill currentColor, stroke none) |
| 4 | Current time | "31:44", `.sm` 800, #1F1147 |
| 5 | Waveform (`.wv`) | flex 1, height 48, min-width 0, overflow hidden. 54 bars: bars 1 to 25 `.p` (played, #3D1A9E), bars 26 to 54 unplayed (#C9B8F5). Bar widths 4px, gap 3px. Bar heights range 10px to 44px (inline styles) |
| 6 | Total duration | "52:10", `.sm` 800 |
| 7 | Speed (`span`, not a button) | "1.5×", 13px 800, #3D1A9E, bg #F1EBFF, padding 6px 12px, radius 999 |

### Transcript column (`section.left`)

| Order | Element | Spec |
|---|---|---|
| 8 | Transcript card (`.card`, column, gap 6, padding 16) | Header (`.sb`, padding 0 4px 8px): b 16px "Transcript" and `.sm` 700 "Search · 2 bookmarks" (text only, no input drawn) |
| 8a | Row 28:40 (`.tr`) | Timestamp "28:40". Text #4A4468: "Here's a classic one. A 10-foot ladder leans against a wall, and the base slides away at 2 feet per second." |
| 8b | Row 31:02 (`.tr`) | Timestamp "31:02". Text #4A4468: "We want dy/dt when the base is 6 feet from the wall. First, the relationship: x² + y² = 100." |
| 8c | Row 31:44 (`.tr`, active) | bg #F1EBFF. Timestamp colour #3D1A9E. Text weight 600, inherits #1F1147: "Remember to differentiate before you plug in numbers. This will be on the exam, I promise." |
| 8d | Bookmark marker (padding 0 10px) | `.bm`: bookmark icon 14px, "Bookmark · Exam hint" |
| 8e | Row 32:05 | "So 2x dx/dt + 2y dy/dt = 0. When x is 6, y is 8…" |
| 8f | Row 33:20 | "…which gives dy/dt = −1.5 feet per second. The top is sliding down." |

### Notes column (`section.right`)

| Order | Element | Spec |
|---|---|---|
| 9 | Tabs (`.tabs`) | Four buttons: "Notes" (selected: bg #fff, text #2B1270, shadow), "Flashcards · 24", "Quiz · 10", "Summary". Tab style: height 38, padding 0 18px, 700 14px, #5F5880 |
| 10 | Note card 1 (`.card`, column, gap 12) | Heading (`.nh`): "1. The related-rates method" + `.tsb` "04:12". Three bullets (`.bul`): "Write an equation relating the changing quantities." / "Differentiate both sides with respect to time t (implicit differentiation)." / "Substitute known values **after** differentiating, then solve for the unknown rate." |
| 11 | Note card 2 (`.card`, column, gap 12) | Heading: "2. Sliding ladder example" + `.tsb` "28:40". Formula block (bg #F6F2FF, radius 16, padding 14px 16px, 700 15px / 1.8, #2B1270): "x² + y² = 100" / "2x · dx/dt + 2y · dy/dt = 0" / "dy/dt = −(6 · 2) / 8 = −1.5 ft/s". Bookmark chip (align-self flex-start): "31:44 · Exam hint from Prof. Okafor" |
| 12 | Note card 3 (`.card`, column, gap 12) | Heading: "3. Expanding circle" + `.tsb` "38:05". Bullets: "A = πr², so dA/dt = 2πr · dr/dt." / "Watch units: the area rate is in square units per second." |

### Interactions

| From | Control | Result |
|---|---|---|
| Play button | Click | Toggle playback (not drawn; play icon only, no pause state) |
| Waveform | Click | Seek (presumed; not drawn) |
| Speed chip | Click | Not a button in markup. Presumed to cycle playback speed |
| Transcript row | Click | Seek to the row's timestamp (presumed) |
| Timestamp badge (`.tsb`) | Click | Seek to the note's timestamp (presumed) |
| Search | Input | Presumed to filter the transcript (no input drawn) |
| Bookmark chip | Click | Open or edit the bookmark (presumed) |
| Tabs | Click | Switch the right column between Notes, Flashcards, Quiz, Summary. Only Notes content is drawn |
| Export | Click | Export notes (format not drawn) |
| Record new lecture | Click | Start a recording (presumed to open the recording flow) |

### Data

| UI element | Likely query / type |
|---|---|
| Lecture title, meta, duration "52:10" | `getMaterial(client, id)` returns `MaterialWithTranscript` (title, duration, created date, course) |
| Transcript rows | `MaterialWithTranscript.transcript: TranscriptSegment[]` (`start`, `end`, `text`). Timestamps formatted from `start` |
| Audio playback | `materialSignedUrl(client, id, expiresInSeconds?)` |
| Waveform bars | Not in core types. Derived from audio (confirm) |
| Bookmarks ("Exam hint") | `listBookmarks`, `addBookmark`, `updateBookmark`, `removeBookmark` (`MaterialBookmark`) |
| Notes sections and timestamps | `NotesContent` (confirm shape in `types.ts`) |
| Flashcards · 24, Quiz · 10 | Study sets generated from the lecture (`getDeck`, `getQuiz`); counts from set data (confirm) |
| Record new lecture | `startRecording(client, courseId, title)`, then `finishRecording` |
| "recorded live" | Material kind (recording). Confirm the field |

### States shown

- Lecture playing or paused at 31:44 (play icon shown). Notes tab selected. Transcript active row at 31:44.
- Not drawn: recording in progress (live record button state), transcription pending, playing state (pause icon), empty notes, search results, flashcards and quiz tab content, summary tab content, loading, error.

## Open questions

1. Waveform progress does not match the playhead. 25 of 54 bars are played (about 46%), but 31:44 of 52:10 is about 61%. Confirm whether the waveform is a static preview or tied to playback.
2. Record button is `#D23B3B`, a red not in the brand tokens. Confirm whether it is a brand colour or a recording-only status colour, and whether it belongs in `@stoodley/tokens`.
3. Play state: the play icon is shown while at 31:44. Confirm the paused and playing icons.
4. Speed chip is a `span`. Confirm whether it is a control (cycles 1×, 1.25×, 1.5×, 2×) or a display of the current rate.
5. "Search · 2 bookmarks" has no input drawn. Confirm the transcript search design, and whether "2 bookmarks" counts the bookmark at 31:44 and another one.
6. Bookmark attribution differs: the transcript chip says "Bookmark · Exam hint" and the note card says "Exam hint from Prof. Okafor". Confirm the label source (author name from the lecture or from a speaker field).
7. Note timestamps (04:12, 28:40, 38:05) are in order, but note 1 at 04:12 has no transcript row in the sample. Confirm whether note timestamps are source anchors and whether they must match a transcript segment.
8. Tabs: the Flashcards and Quiz tabs show counts (24, 10). No content for those tabs is drawn.
9. Recording state: no in-progress recording layout, pause or stop control, or timer is drawn.
10. Sidebar width conflict (240px wrapper versus 260px sidebar). See the sidebar spec.
11. The card and bullet copy in the notes ("Exam tip", "Exam hint") is sample content. Confirm the extraction source of the exam-hint flag.
