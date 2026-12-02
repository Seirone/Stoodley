# Web spec: PDF notes (Notes)

Source: `design/WebNotes.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · PDF notes" at x 0, y 2240, 1440x1000, `expand: fill`, `is_interactive: true`). No design note in `canvas.json`. Page `<title>`: "Stoodley web · PDF notes". The page heading is "Cellular Respiration".

Components referenced: `WebSidebar` (active="library"; spec in `WebSidebar.md`), `Mascot` (size 34 in the "In short" card; spec in `docs/mobile-specs/Mascot.md`). Icons are inline SVG with class `.i` (20x20 default, 18px in the header buttons, stroke currentColor, stroke-width 2). The play icon is filled. Icon names are inferred.

## Frame and layout grid

| Item | Value |
|---|---|
| Frame | 1440 x 1000 artboard, `expand: fill`. Root `.app` `min-height: 100vh`, fluid |
| Root | Flex, wrap, font Plus Jakarta Sans, colour #1F1147, bg #F8F5FF. Flat background (no gradient) |
| Sidebar (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, border-right 1px #E4DAFF. Holds `WebSidebar` (active library) |
| Main (`.main`) | `flex: 999 1 560px`, `min-width: 0`, padding `24px clamp(16px,3vw,40px) 32px`, column flex, gap 20px, `box-sizing: border-box`. Padding differs from the other web pages (24 top, 32 bottom) |
| Max content width | None |
| Title block | Breadcrumb (`.r.sm`, gap 8) above `h1.h1` with margin-top 4 |
| Action row | `.r`, wrap, gap 8, right of the title block |
| Split (`.split`) | Flex, wrap, gap 20px, `align-items: stretch` |
| Source PDF panel (`.pdf`) | `flex: 1 1 380px`, `min-width: 0`, bg #EAE5F5, radius 24, padding 16, column flex, gap 12 |
| Study notes panel (`.notes`) | `flex: 1.3 1 420px`, `min-width: 0`, column flex, gap 16 |

Derived (estimate at 1440 with a 240px sidebar and 40px padding): main content about 1120px. Free space after the bases and the 20px gap is 1120 - 380 - 420 - 20 = 300px, shared in a 1 : 1.3 ratio, so the PDF panel is about 510px and the notes panel about 590px. The panels wrap (notes below PDF) when the content width is under about 820px (380 + 20 + 420), a viewport under about 1100px.

## Shared chrome and tokens

| Role | Hex | In `@stoodley/tokens`? |
|---|---|---|
| Ink Violet (Ask Tutor button, podcast card, bullet fill is Stoodley Purple) | #3D1A9E | Yes, `brand.inkViolet` |
| Stoodley Purple (bullet dot) | #8B45F5 | Yes, `brand.purple` |
| Tassel Gold (podcast progress fill) | #F5B81C | Yes, `brand.gold` |
| Heading ink | #2B1270 | No |
| Text ink (h2, bullet text) | #1F1147 (h2), #2B2550 (bullets), #3E3863 (`.p`), #222 (page text) | No |
| Secondary text | #5F5880, #6E6790 (kicker) | No |
| PDF panel bg | #EAE5F5 | No |
| Summary card bg / border | #F6F2FF / #E8DEFF | No |
| Key term tile bg | #F6F2FF | No |
| Page card (PDF page) | bg #FFF, radius 8, shadow 0 6px 20px rgba(31,17,71,.12), text #222 | No |
| Highlight | #FFE89A | No |
| Tabs track | #EFE9FF | No |
| Key-points card | bg #FFF, border 1px #EEE7FF, radius 24, shadow 0 8px 24px rgba(74,31,184,.05) | Radius 24 yes (`radius.card`) |
| Badge (PDF) | bg #FDE3EE, text #B0306F | No |
| Podcast card | bg #3D1A9E | Yes (Ink Violet) |
| Podcast sub text | #D9CCFF | No |
| Speed chip | bg rgba(255,255,255,.16) | No |
| Pale number chip (`.num`) | #F1EBFF / #3D1A9E | No |
| Dividers | #F0EAFF | No |
| Ghost button (Flashcards, Quiz me) | border 1.5px #E2D8FB, text #2B1270 | No |

Typography:

| Class | Spec |
|---|---|
| `.h1` | 800 30px / 1.15, -0.025em, #2B1270 (30px here, 32px on other pages) |
| `.h2` | 800 18px / 1.3, #1F1147 |
| `.p` | 15px / 1.6, #3E3863 (line-height 1.6 here, 1.55 on Dashboard and Course hub) |
| `.sm` | 13px, #5F5880 |
| Breadcrumb | `.r.sm`, 700, link colour #5F5880, current item #1F1147 (weight 700) |
| PDF page kicker | Plus Jakarta Sans 700 11px, #6E6790 |
| PDF page title | Georgia 24px 700 (no line-height set) |
| PDF page body | Georgia, 14px / 1.7, colour #222 |
| Diagram boxes | Plus Jakarta Sans 700 12px |
| Bullet text (`.bul`) | 15px / 1.55, #2B2550 |
| Key term title | `b` 15px; description `.sm` |
| Podcast title | `b` 14px, #FFF |
| Podcast sub | 12px, #D9CCFF |
| Speed chip | 13px 800 |

Controls:

| Class | Spec |
|---|---|
| `.btn` | Height 44, padding 0 18px, radius 999, 700 14px, bg #3D1A9E, text #FFF, nowrap, inline-flex, gap 8 |
| `.btn2` | Height 44, padding 0 18px, radius 999, border 1.5px #E2D8FB, 700 14px, bg #FFF, text #2B1270, nowrap |
| `.ib` | 40x40, radius 999, border 1px #EEE7FF, bg #FFF, icon #2B1270. Podcast play button overrides to 44x44, bg #FFF, icon #3D1A9E, border 0 |
| `.tabs` | Flex, gap 4, bg #EFE9FF, radius 999, padding 4, `align-self: flex-start`, wrap. Buttons height 38, padding 0 18px, radius 999, transparent, 700 14px, #5F5880. Selected `.s`: bg #FFF, text #2B1270, shadow 0 1px 4px rgba(31,17,71,.12) |
| `.kt` (key terms) | Grid `repeat(auto-fit, minmax(180px, 1fr))`, gap 10. Tiles: bg #F6F2FF, radius 18, padding 14, column flex, gap 4 |
| `.secn` | Section row: flex, centred, gap 12, padding 12px 0, border-top 1px #F0EAFF, 15px 700. Defined but not used on this page |
| `.num` | 28x28, radius 999, bg #F1EBFF, text #3D1A9E, 12px 800. Defined but not used on this page |
| `.mp` (podcast mini player) | bg #3D1A9E, radius 24, padding 12px 16px, flex centred, gap 14, text #FFF, wrap |

## Hover, focus and active states in the CSS

- Global `a { color: #4A1FB8; font-weight: 700 }` and `a:hover { color: #2B1270 }`.
- "Ask Tutor" is an anchor with class `.btn` (colour #FFF from the class, specificity 0,1,0). The global `a:hover` (0,1,1) overrides it, so on hover the label turns #2B1270 on the #3D1A9E background. This is low contrast. See open questions.
- "Quiz me" is an anchor with class `.btn2` (colour #2B1270). Hover sets the same colour, so no visible change.
- "Flashcards" is a `button.btn2`, no hover rule.
- The breadcrumb link "Biology 101" has an inline colour (#5F5880), so hover does not change it.
- Tabs: buttons, no hover style. Selected `.s` only.
- Icon buttons (`.ib`): no hover or focus style.
- No `:focus` or `:focus-visible` styles on the page.

## Elements

### Title block and action row

| # | Element | Spec |
|---|---|---|
| 1 | Breadcrumb (`.r.sm`, gap 8, 700) | Link "Biology 101" to `WebCourse.dc.html` (colour #5F5880), separator "/" (aria-hidden), current "Notes" (#1F1147 from the container's default colour) |
| 2 | Title (`h1.h1`) | 30px, margin-top 4px: "Cellular Respiration" |
| 3 | Action row (`.r`, wrap, gap 8) | Three buttons |
| 3a | Flashcards | `button.btn2`, cards icon 18px, label "Flashcards". No link in markup |
| 3b | Quiz me | `a.btn2` to `WebQuiz.dc.html`, quiz icon 18px, label "Quiz me" |
| 3c | Ask Tutor | `a.btn` to `WebTutor.dc.html`, message icon 18px, label "Ask Tutor" |

### Left: source PDF panel (`section.pdf`, aria-label "Source PDF")

| # | Element | Spec |
|---|---|---|
| L1 | Header (`.sb`) | Left: file badge "PDF" (32x32, radius 10, bg #FDE3EE, text #B0306F, 10px 800, centred), then filename `b` 14px "Lecture 12 – Cellular Respiration.pdf". Right: "Page 14 / 46" (`.sm` 700) |
| L2 | PDF page (`.pg`) | bg #FFF, radius 8, shadow 0 6px 20px rgba(31,17,71,.12), padding 28, Georgia serif, colour #222, column flex, gap 12 |
| L2a | Kicker | Plus Jakarta Sans 700 11px, #6E6790: "BIO 101 · LECTURE 12" |
| L2b | Title | Georgia 24px 700: "4.2 Glycolysis" |
| L2c | Paragraph 1 | 14px / 1.7, margin 0. "Glycolysis is the first stage of cellular respiration and occurs in the " + highlight span (bg #FFE89A) "cytoplasm" + ". One molecule of glucose (6C) is split into two molecules of pyruvate (3C)." |
| L2d | Flow diagram | Flex, centred, gap 8, wrap, Plus Jakarta Sans 700 12px. Boxes with 1.5px #333 border, radius 6, padding 8px 10px: "Glucose", "2 × G3P", "2 Pyruvate". Arrows "→" (aria-hidden) |
| L2e | Paragraph 2 | 14px / 1.7. Bold "Energy investment phase:" + " 2 ATP are consumed to phosphorylate glucose." |
| L2f | Paragraph 3 | 14px / 1.7. Bold "Energy payoff phase:" + highlight "4 ATP and 2 NADH are produced" (bg #FFE89A) + ", giving a net gain of 2 ATP per glucose." |
| L2g | Paragraph 4 | 14px / 1.7. "Glycolysis does not require oxygen, so it occurs in both aerobic and anaerobic conditions." |
| L3 | Pager (`.r`, centred, gap 8) | `.ib` "Previous page" (chevron left), `.ib` "Zoom out" (minus), "110%" (`.sm` 800), `.ib` "Zoom in" (plus), `.ib` "Next page" (chevron right) |

No skeleton placeholder bars are drawn on this page (the mobile viewer has them).

### Right: study notes panel (`section.notes`, aria-label "Study notes")

| # | Element | Spec |
|---|---|---|
| R1 | Tabs (`.tabs`) | Three buttons: "Summary" (selected `.s`), "Key terms · 12", "Sections · 4" |
| R2 | Summary card | `.card` with bg #F6F2FF, border #E8DEFF, column flex, gap 10. Header row (`.r`, gap 8): Mascot 34, then `b` 15px "In short". Body `p.p` (15px / 1.6, #3E3863): "Cells break down glucose to make ATP in three stages: glycolysis in the cytoplasm, the Krebs cycle in the mitochondrial matrix, and the electron transport chain on the inner mitochondrial membrane. Oxygen is the final electron acceptor; without it, cells fall back on fermentation." |
| R3 | Key points card | `.card`, column flex, gap 10. Heading `h2.h2` "Key points". Three `.bul` rows (flex, gap 10, 15px / 1.55, #2B2550). Each has a 7px circle bullet (bg #8B45F5, margin-top 8) |
| R3a | Bullet 1 | "Glycolysis nets 2 ATP and 2 NADH per glucose, with no oxygen needed." |
| R3b | Bullet 2 | "Each turn of the Krebs cycle yields 3 NADH, 1 FADH₂ and 1 ATP; it turns twice per glucose." |
| R3c | Bullet 3 | "The electron transport chain produces about 26–28 ATP by oxidative phosphorylation." |
| R4 | Key terms grid (`.kt`) | Three tiles shown (of 12). Each tile: `b` 15px term over `.sm` definition |
| R4a | ATP | "Energy currency of the cell." |
| R4b | NADH | "Electron carrier feeding the ETC." |
| R4c | Pyruvate | "3-carbon product of glycolysis." |
| R5 | Podcast mini player (`.mp`) | bg #3D1A9E, radius 24, padding 12px 16px, gap 14, wrap |
| R5a | Play button | `.ib` 44x44, bg #FFF, text #3D1A9E, border 0, filled play icon, `aria-label="Play podcast"` |
| R5b | Title block (`flex: 1 1 160px`, min-width 0) | `b` 14px "Listen: Cellular Respiration, Explained". Sub 12px #D9CCFF: "Podcast · Sam & Jo · 3:42 / 10:15". Progress track 4px, rgba(255,255,255,.25), margin-top 6, fill 36% #F5B81C |
| R5c | Speed chip | "1.25×", 13px 800, bg rgba(255,255,255,.16), padding 6px 12px, radius 999 |

## Interactions

| From | Control | To |
|---|---|---|
| Breadcrumb | Biology 101 | `WebCourse.dc.html` |
| Action row | Flashcards | Not drawn (button) |
| Action row | Quiz me | `WebQuiz.dc.html` |
| Action row | Ask Tutor | `WebTutor.dc.html` |
| PDF pager | Previous, Next page | Page change (not drawn). Page 14 of 46 |
| PDF pager | Zoom out, Zoom in | Zoom (110% shown). Not drawn |
| Tabs | Summary, Key terms, Sections | Switch the notes panel content (not drawn; only Summary is shown) |
| Podcast | Play, speed | Playback (not drawn). Speed chip cycles speed (inferred) |
| Podcast title | | Opens the podcast (not drawn) |

## States shown

- Summary tab selected, PDF at page 14 of 46, zoom 110%, podcast at 3:42 of 10:15 at 1.25x, playing state not shown (play icon).
- No loading, no error, no processing, no empty state for notes. No Key terms or Sections tab content is drawn.
- Sample content is hard-coded in the markup (the PDF page, summary, bullets, key terms, podcast timing).

## Data

| Element | Query / source |
|---|---|
| Breadcrumb | `getStudySet` (`StudySet`) and `getCourse` (`course_name`) |
| Title | `StudySet.title` |
| Source PDF filename, page count | `materials` (`title`, `page_count`), via `getMaterial` and `materialSignedUrl` for the file |
| PDF page content | Not in core types. The page text is document content (see `getMaterial.text_content`) |
| Page number, zoom | Client state |
| Summary, key points, key terms | `getNotes(id)` returns `{ set, content: NotesContent }`. `NotesContent` is in `packages/core/src/types.ts` (line 76). Key term count from `study_set_overview.key_term_count` |
| Key terms count "12" and "Sections · 4" | `study_set_overview.key_term_count`; section count from `NotesContent` (confirm field) |
| Podcast | `Podcast` type (`script`, `PodcastScriptLine[]`), with audio and duration. Title "Listen: …" is `study_sets.title` |
| Podcast position "3:42 / 10:15" | Playback state, not in core types shown |
| "Quiz me" and "Flashcards" | Start a quiz (`getQuiz` or `startQuizAttempt`) and flashcards (`getDeck`, `getDueCards`) for the note's study set |
| Ask Tutor | `sendTutorMessage` with this note as context (`TutorMessage`) |

## Open questions

1. "Ask Tutor" is a `.btn` anchor, so the global link hover turns its label #2B1270 on the #3D1A9E background. Confirm the intended hover (probably keep #FFF) and fix the class colour so it is not overridden.
2. Key term count is 12 and the Sections tab says 4, but only three key terms and three bullets are drawn. Confirm the count rules and whether the Key points card shows all points or a subset.
3. The PDF panel renders a sample page in HTML. Confirm the real renderer (PDF.js, page images, or extracted text) and how "Page 14 / 46" maps to `materials.page_count`.
4. Summary and key points are linked to the page 14 content ("4.2 Glycolysis"). Confirm whether the notes are per page, per section, or per whole document. The title says "Cellular Respiration" while the PDF is "Lecture 12".
5. Tabs: "Key terms" and "Sections" are not drawn. Confirm their layouts.
6. Flashcards button has no link. Confirm whether it creates a deck from the note or opens the flashcards for this note (the Flashcards page is `WebFlashcards.dc.html`).
7. Podcast mini player: the speed control is a chip. Confirm whether it cycles (1x, 1.25x, 1.5x, 2x) or opens a menu, and whether the player is sticky when scrolling.
8. Podcast title "Listen: Cellular Respiration, Explained" and the podcast title in Library ("Cellular Respiration, Explained") differ by the "Listen:" prefix. Confirm the label.
9. Breadcrumb link "Biology 101" goes to the course hub. Confirm the route format (course id).
10. The layout sets the notes panel as the flex-grow winner (1.3 vs 1). Confirm the split ratio the designer intends at wider and narrower widths, and the stacking breakpoint.
11. The page background is flat (#F8F5FF), and the padding is 24px top and 32px bottom. Confirm whether this should match the other pages (gradient, 28px top, 48px bottom).
12. The PDF page uses Georgia, which is not one of the loaded fonts (the page loads Baloo 2 and Plus Jakarta Sans only). Confirm the reading font for notes.
13. Hover and focus: the global link colour is the only hover rule. Tabs, icon buttons, the pager and the podcast controls have no hover or focus style. Confirm the states the designer intends, and the keyboard focus order across the two panels.
14. Zoom: the zoom control shows 110% and steps are not drawn. Confirm the steps and the min and max.
15. Podcast progress and speed are sample values. Confirm which fields the player saves (last position, speed per user) and where they live.
