# Mobile spec: Library, notes & flashcards (design file 5)

Source: `design/LibraryNotes.dc.html`. Canvas: page "mobile", artboard at x 0, y 4920, 1936x1110 (narrower than the other mobile files; the four phone frames are the same size). No design note in `canvas.json` for this artboard.

Artboards (4): 21 Library, 22 Notes viewer (PDF summary), 23 Flashcard deck overview, 24 Flashcard study mode.

Phone frame, screen chrome, `.h1`, `.h2` (800 17px), `.p`, `.sm`, `.lbl`, `.card`, `.btn`, `.btn2`, `.chip`, `.ib`, `.r`, `.sb`, `.tile`, `.bar`/`.fill`, `.wrap` follow `Main.md`, `Onboarding.md`, `HomeCreate.md` and `Courses.md`. Only the differences are listed.

## Shared styles specific to this file

| Class | Spec |
|---|---|
| `.li` (library row) | flex row, align centre, gap 12, padding 12, bg #fff, border 1px #EEE7FF, radius 20 |
| `.ty` (type pill) | 11px 800, padding 3px 8px, radius 999. Colours set inline per row |
| `.seg` (segmented) | flex row, bg #EFE9FF, radius 999, padding 4, gap 4. Buttons flex 1, height 38, 700 13px, #5F5880, transparent. `.s` selected: bg #fff, text #2B1270, shadow 0 1px 4px rgba(31,17,71,.12) |
| `.bul` (bullet line) | flex row, gap 10, 14px / 1.5, colour #2B2550. `::before` is a 7x7 dot #8B45F5, margin-top 7, flex none |
| `.kt` (key term card) | flex none, width 150, bg #F6F2FF, radius 18, padding 12, flex column, gap 4 |
| `.secr` | flex row, gap 12, padding 12px 0, border-top 1px #F0EAFF, 14px 700 (defined, not used) |
| `.num` | 28x28 circle, bg #F1EBFF, text #3D1A9E, 12px 800 (defined, not used) |
| `.fc` (card row) | flex column, gap 4, padding 12px 0, border-top 1px #F0EAFF |
| `.dotk` | 10x10 circle, flex none (legend dots) |
| `.tb` | absolute left 0 bottom 0 z 4, holds `TabBar` |

Note: `.seg .s` here is bg #fff, dark text. In `HomeCreate.md` and `QuizTest.md` the selected segment is #3D1A9E with white text. Two different treatments exist in the design; choose one for the shared segmented control and confirm.

## 21 · Library

Tab bar: `TabBar` active "library". Padding-bottom 104, gap 14.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | `.h1` "Library" (28px) · sort/filter `.ib` (aria "Sort and filter", sliders icon) |
| 2 | Search (static) | `.r` height 48, radius 999, bg #fff, border 1.5px #E2D8FB, padding 0 16px, text #6E6790 14px. Magnifier + "Search 64 study items" |
| 3 | Filter chips | `.r` gap 8, margin-right -20, overflow hidden. "All" (`.chip.on`), "Notes", "Flashcards", "Quizzes", "Tests", "Podcasts" (`.chip`). Row scrolls off the right edge |
| 4 | Section header (`.sb`) | `.lbl` "Recent" · sm 700 "All courses" |
| 5 | Items | flex column (gap not set; rows are 12px apart via `.li` layout). Six `.li` rows (see table) |
| 6 | Tab bar | absolute bottom |

Library rows (tile 44x44 radius 16, `.ty` pill on right):

| Title (b 14px) | Sub (sm) | Tile bg / icon | Type pill (bg / text) |
|---|---|---|---|
| Krebs Cycle | Biology 101 · 40 cards · 45% known | #FDE3EE / #B0306F (cards icon) | "Cards" (#FDE3EE / #8E2259) |
| Cellular Respiration | Biology 101 · 4 sections · 12 terms | #F1EBFF / #4A1FB8 (list icon) | "Notes" (#F1EBFF / #3D1A9E) |
| Derivative Rules | Calculus I · 15 Qs · best 80% | #E1EBFD / #2560CC (help-circle icon) | "Quiz" (#E1EBFD / #1D4FA8) |
| Cellular Respiration, Explained | Biology 101 · 10 min episode | #DDF3EA / #157A53 (headphones icon) | "Podcast" (#DDF3EA / #0F4F36) |
| Electron Transport Chain | Biology 101 · 5 questions · 74% | #FFE9DC / #B8452B (pencil icon) | "Test" (#FFE9DC / #8F3520) |
| How Memory Works | Intro to Psychology · lesson 2/5 | #FFF0C7 / #8A5A00 (graduation cap icon) | "Lesson" (#FFF0C7 / #6B4600) |

Note: the list shows six rows (the artwork has six `.li` blocks). Earlier design text says "Search 64 study items", so the list is truncated or paged. See open questions.

Interactions: Search → search (inferred). Sort/filter → sort sheet (not drawn). Chip → filter by type (inferred). Row → by type: Cards → Flashcard deck overview (23); Notes → Notes viewer (22); Quiz → quiz (`QuizTest.md`, results or setup); Podcast → podcast player (`TutorPodcast.md`); Test → written test (`QuizTest.md`); Lesson → lesson (not in these files).

Data: `listStudySets` / `listRecentStudySets` (type, course, counts), `getStudySet`, `getDeck`, `listQuizAttempts` (best %), `listTestAttempts` (score %), `getPodcast`, `getLesson`, `renameStudySet`, `removeStudySet`, `watchStudySets`. Known percent = progress from `getDeck` / `getProgress`.

States: populated only. No empty library (no study sets), no loading, no search-no-results.

## 22 · Notes viewer (PDF summary)

Padding-bottom 34, gap 14. No tab bar.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` (aria "Back") · right group (`.r`, gap 8): "Listen as podcast" `.ib` (headphones icon, aria "Listen as podcast") and "Share" `.ib` (share icon, aria "Share") |
| 2 | Title block | sm 700 "Biology 101 · from Lecture 12 PDF" · `.h1` 26px, margin-top 4, "Cellular Respiration" |
| 3 | Segmented control | `.seg`: "Summary" (`.s` selected), "Key terms", "Sections" |
| 4 | Summary card | `.card` flex column, gap 10, bg #F6F2FF, border #E8DEFF. Header row (gap 8): Mascot 30 + b 14px "In short". Paragraph (`.p`, 14px): see below |
| 5 | Key points | `.lbl` "Key points" · three `.bul` lines (see below) |
| 6 | Key terms header (`.sb`) | `.lbl` "Key terms" · link "All 12" (13px) |
| 7 | Term cards | `.r` gap 10, margin-right -20, overflow hidden, align stretch. Three `.kt` cards (see below) |
| 8 | Spacer | flex 1 |
| 9 | Actions (`.r`, gap 8) | `.btn2` (height 48, 14px) "Make flashcards" · `.btn` (height 48, 14px) "Quiz me" |

Summary paragraph: "Cells break down glucose to make ATP in three stages: glycolysis in the cytoplasm, the Krebs cycle in the mitochondrial matrix, and the electron transport chain on the inner membrane. Oxygen is the final electron acceptor."

Key points (`.bul`):

1. "Glycolysis nets 2 ATP and 2 NADH per glucose, no oxygen needed."
2. "Each turn of the Krebs cycle yields 3 NADH, 1 FADH₂ and 1 ATP."
3. "The ETC produces about 26–28 ATP by oxidative phosphorylation."

Key term cards (`.kt`, width 150):

| Term (b 14px) | Definition (sm) |
|---|---|
| ATP | The cell's energy currency, released by breaking phosphate bonds. |
| NADH | Electron carrier that feeds the electron transport chain. |
| Pyruvate | 3-carbon product of glycolysis. |

Segmented control behaviour: the "Summary" tab is selected. "Key terms" and "Sections" show other content (not drawn).

Interactions: Back → Library (21) or previous. Listen as podcast → podcast for this note (`TutorPodcast.md`). Share → share sheet (not drawn). Segmented tabs switch content (inferred). All 12 → full key-terms list (not drawn). Make flashcards → generate flashcards from these notes (`HomeCreate.md` 14, prefilled). Quiz me → quiz from these notes (`QuizTest.md` 25, prefilled).

Data: `getNotes` (summary, key points, key terms, sections), `getMaterial` (source PDF link, course), `getPodcast` for listen. `generateStudySets` for "Make flashcards" and quiz generation. Key terms are part of the notes content (no dedicated core type named here; confirm in `getNotes` return).

States: populated Summary tab only. No loading (note is generating), no empty notes.

## 23 · Flashcard deck overview

Padding-bottom 34, gap 14. No tab bar.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` (aria "Back") · More `.ib` (three-dot vertical icon, aria "More options") |
| 2 | Deck stack | relative, height 150. Back card: absolute left 34, right 34, top 0, height 130, radius 24, bg #D9C8FF, rotate -4deg. Front card: absolute left 22, right 22, top 8, height 134, radius 24, bg #3D1A9E, text #fff, flex row, space-between, padding 0 22px. Left text: "Biology 101" (12px 700 #D9CCFF) · "Krebs Cycle" (Plus Jakarta Sans 800 24px / 1.15) · "40 cards · Medium" (13px #D9CCFF). Right: Mascot 80 |
| 3 | Progress card | `.card` flex column gap 12. Header `.sb`: b 15px "Your progress" · sm 700 "Last studied 2h ago". Stacked bar height 12, radius 12, gap 3, overflow hidden: #157A53 45%, #F5A524 30%, #E2D8FB 25%. Legend `.sb` with three items (see below) |
| 4 | Study buttons (`.r`, gap 10) | `.btn` "Study all 40" · `.btn2` "Unknown only · 22" |
| 5 | Order chips (`.r`, gap 8) | "Shuffle" (`.chip.on`), "Term first", "Definition first" (`.chip`) |
| 6 | Cards header (`.sb`) | `.lbl` "Cards" · link "Edit deck" (13px) |
| 7 | Card list | `.card` padding 0 16px. Three `.fc` rows (first has no top border) |

Legend items (dot `.dotk` + `.sm`, numbers bold #1F1147):

| Label | Count | Dot colour |
|---|---|---|
| known | 18 | #157A53 |
| learning | 12 | #F5A524 |
| new | 10 | #E2D8FB |

Progress bar segments: 45% (known), 30% (learning), 25% (new). The counts 18 / 12 / 10 sum to 40 and the segments match them.

Card rows (`.fc`, bold 14px question, sm answer):

| Question | Answer |
|---|---|
| Where does the Krebs cycle take place? | In the mitochondrial matrix. |
| What molecule enters the cycle from pyruvate? | Acetyl-CoA (2 carbons). |
| Products of one turn? | 3 NADH, 1 FADH₂, 1 ATP (GTP), 2 CO₂. |

Interactions: Back → Library (21). More → deck options (rename, delete, reset; not drawn). Study all 40 → study mode (24) with all cards. Unknown only · 22 → study mode with learning and new cards. Shuffle / Term first / Definition first → study order (chips toggle one choice, inferred). Edit deck → card editor (not drawn; `addCard`, `updateCard`, `removeCard`, `reorderCards`). Card row → card detail or edit (inferred).

Data: `getDeck` (name, course, card count, difficulty, known/learning/new counts), `getDueCards` / `getReviewQueue` (for "Unknown only" counts and study queue), `listCards` via `getDeck`, `countCards`, `DeckCounts`. Last studied from `getDeck` or `logStudyTime` / session data.

Note: "Medium" in the subtitle is the deck difficulty, `Difficulty` (`difficultySchema`). Confirm whether decks have difficulty or it is a generation setting.

States: populated only. No empty deck (zero cards), no new-deck state.

## 24 · Flashcard study mode

Background override: linear-gradient(180deg,#E4D6FF 0%,#F6F1FF 50%,#FFFFFF 100%). Padding-bottom 34, gap 18. No tab bar.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Exit `.ib` (X, aria "Exit study") · counter "19 / 40" (b 15px) · Shuffle `.ib` (aria "Shuffle") |
| 2 | Progress bar | `.bar` flex none. Fill 47% #3D1A9E (note: 19/40 is 47.5%, rounded) |
| 3 | Legend row (`.sb`) | left: dot #F5A524 + "Still learning · 7" (13px 800, #9A5B00) · right: "Known · 11" (13px 800, #0F4F36) + dot #157A53 |
| 4 | Card stack (relative, flex 1) | Back shadow card: absolute left 22, right 22, top 18, bottom -14, radius 32, bg #fff, opacity .55. Front card: absolute fill, radius 32, bg #fff, border 1px #EEE7FF, shadow 0 20px 40px rgba(74,31,184,.14), padding 26px, flex column, gap 14 |
| 4a | Card header (`.sb`) | pill "ANSWER" (`.ty`, bg #F1EBFF, text #3D1A9E) · sm "Tap to flip back" |
| 4b | Question | sm 600 14px, margin 0: "What is the net ATP yield of glycolysis per glucose molecule?" |
| 4c | Divider | 1px #F0EAFF |
| 4d | Answer | Plus Jakarta Sans 800 30px / 1.2, #2B1270: "2 ATP" |
| 4e | Explanation | `.p` 15px: "4 ATP are produced but 2 are invested in the first steps. Glycolysis also produces 2 NADH." |
| 4f | Spacer | flex 1 |
| 4g | Tip strip | `.r` gap 8, bg #FFF7E0, radius 16, padding 10px 12px. Lightbulb icon, then 12px 600 #6B4600: "Memory tip: "Spend 2, earn 4."" |
| 5 | Rating row (`.r`, gap 12, margin-top 10) | `btn2` height 60, text #9A5B00, border #F7D9A6, bg #FFF7E8, refresh/rotate icon: "Still learning" · `btn` height 60, bg #157A53, check/circle icon: "Know it" |

Interactions: Exit → deck overview (23), with progress saved (inferred). Shuffle → reorder remaining cards. Tap front card → flip to answer (the card shown is the answer side; flip back on tap, per "Tap to flip back"). Still learning → rates card as learning, next card. Know it → rates card as known, next card. Counter advances. When the deck is done → summary (not drawn).

Data: `getDueCards` / `getReviewQueue` (queue), `recordCardReview` / `reviewCard` (rating), `CardReview`, FSRS scheduling in `packages/core/src/fsrs.ts` (`cardToFsrs`, `formatInterval`, `FsrsCardJson`). The buttons are binary here (still learning / know it); FSRS in core usually has four ratings. Confirm the mapping (e.g. Again = still learning, Good = know it).

States: answer side shown. Question side is not drawn. Empty queue, deck complete and error states are not drawn.

## Interactions summary

| From | Control | To |
|---|---|---|
| Library (21) | Cards row | Deck overview (23) |
| Library (21) | Notes row | Notes viewer (22) |
| Library (21) | Quiz / Test row | QuizTest.md |
| Library (21) | Podcast row | TutorPodcast.md |
| Notes viewer (22) | Make flashcards | Generate flow (HomeCreate 14) |
| Notes viewer (22) | Quiz me | Quiz setup (QuizTest 25) |
| Deck overview (23) | Study all 40 / Unknown only | Study mode (24) |
| Study mode (24) | Exit | Deck overview (23) |
| Study mode (24) | Still learning / Know it | Next card, then summary |

## Open questions

1. Library list: 64 study items vs six rows shown. Confirm paging or scroll and whether the list is grouped (Recent header only).
2. Study counter: "19 / 40" with progress 47% and legend "Still learning · 7" + "Known · 11" (sum 18). The legend does not add up to the counter. Confirm what counts (answered this session vs. total known).
3. Rating buttons: design shows two (Still learning, Know it). FSRS in core uses multiple ratings. Confirm the rating set.
4. Notes viewer: "Key terms" and "Sections" tab content is not drawn.
5. Podcast action in the notes viewer header: confirm the podcast is generated on demand or already exists.
6. Deck difficulty "Medium": confirm it is stored on the deck.
7. "Edit deck", "Shuffle" and deck "More" options are not specified beyond labels.
8. Empty states: no empty library, no deck with zero cards, no "all done" study summary, no offline state.
9. Segmented control styling differs from HomeCreate and QuizTest (white vs purple selected). Choose one.
10. Icon names are inferred from SVG paths (approx).
11. Library search copy says "64 study items" while six rows are shown. Confirm the count source.
