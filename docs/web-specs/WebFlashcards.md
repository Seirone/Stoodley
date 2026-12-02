# Web spec: Flashcard study (design file WebFlashcards)

Source: `design/WebFlashcards.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Flashcard study" at x 1560, y 2240, 1440x1000, `expand: fill`, interactive). No design note in `canvas.json` for this artboard.

Components referenced: `Mascot` (size 60, see `docs/mobile-specs/Mascot.md`). No sidebar: this is a full-bleed study mode, so `WebSidebar` (see `docs/web-specs/WebSidebar.md`) is not drawn. Exit goes to the Library.

## Page frame and grid

| Item | Value |
|---|---|
| Reference frame | 1440 x 1000 (preview size from `data-props`). Page is fluid: root `min-height: 100vh`, no fixed width |
| Root | `min-height: 100vh`, font `'Plus Jakarta Sans', system-ui, sans-serif`, colour #1F1147, box-sizing border-box, flex column, gap 24 |
| Root padding | `24px clamp(16px, 4vw, 56px) 48px`. At 1440 the side gutter is 56px, so content width is 1328px |
| Root background | `linear-gradient(180deg, #E4D6FF 0, #F6F1FF 420px, #FBFAFF 100%)` |
| Body | `margin: 0` |
| Top bar | `.sb` (flex, space-between, gap 12, wrap). Three groups: exit + title, progress, icon buttons |
| Study area | flex row, wrap, gap 28, align flex-start |
| Left column (card stack) | `flex: 999 1 520px`, min-width 0, column, gap 22, centred items. Contents capped at `max-width: 760px` |
| Right column (`.side2`) | `flex: 1 1 280px`, min-width 0, column, gap 16. Wraps under the left column when the row is too narrow |
| Max content width | None on the page. Card stack 760px, progress group 520px |

Derived at 1440 (verify in browser): left column about 1020px, right column about 280px, card 760px centred inside the left column.

## Design tokens (as used on this screen)

| Role | Value |
|---|---|
| Ink (body) | #1F1147 |
| Heading ink | #2B1270 |
| Secondary text | #5F5880 (`.sm`), #3E3863 (answer body) |
| Ink Violet (progress fill, QUESTION badge text, card fill accents) | #3D1A9E |
| Lavender chip / badge bg | #F1EBFF |
| Card border | #EEE7FF |
| Card shadow | `0 8px 24px rgba(74,31,184,.05)` |
| Flip card shadow | `0 30px 60px rgba(74,31,184,.16)` |
| Learning (amber) | dot #F5A524, "Still learning" text #8A4B00, bg #FFF7E8, border #F7D9A6 |
| Known (green) | dot and button #157A53, "Known" text #0F4F36, ANSWER badge bg #DDF3EA |
| New / unseen | #E2D8FB |
| Memory tip | bg #FFF7E0, text #5A3A00 |
| Outline button border | #E2D8FB, text #2B1270 |
| Mascot card | bg #F1EBFF, border #E4DAFF |
| Link | #4A1FB8, hover #2B1270, weight 700, no underline |

Typography: Plus Jakarta Sans. Google Fonts URL in file: Baloo 2 800; Plus Jakarta Sans 500/600/700/800. Baloo 2 is loaded but not used on this screen.

| Class / role | Spec |
|---|---|
| Deck title | 800 22px / 1.2, #2B1270 |
| Eyebrow (deck line) | `.sm` 13px 700, #5F5880 |
| Card question | 800 clamp(24px, 3vw, 34px) / 1.3, #2B1270 |
| Card answer figure | 800 48px / 1.1, #2B1270 |
| `.sm` | 13px, #5F5880 |
| Card headings (`b`) | 16px (panel titles), 15px (Shortcuts, mascot card title) |

Shared primitives (defined in this file's `<style>`):

| Class | Spec |
|---|---|
| `.i` icon | 20x20, fill none, stroke currentColor, stroke-width 2, round caps and joins, flex none |
| `.ib` icon button | 44x44, radius 999, border 1px #EEE7FF, bg #fff, colour #2B1270, padding 0 |
| `.r` | flex, align centre, gap 12 |
| `.sb` | flex, align centre, space-between, gap 12, wrap |
| `.card` | bg #fff, border 1px #EEE7FF, radius 24, padding 20, shadow as above |
| `.kbd` | 11px 800, padding 3px 7px, radius 6, border 1.5px currentColor, opacity .8 |
| `.dot` | 10x10, radius 999, flex none |
| `.side2` | flex 1 1 280px, min-width 0, column, gap 16 |

Hover, focus and active: the only hover rule in the file is `a:hover { color: #2B1270 }`. No hover, focus or active styles are defined for the `.ib` buttons, the flip card, or the action buttons. No `transition` is used. See open questions.

## Screen: Flashcard study (single state: front face, then back face via flip)

### Top bar (`.sb`)

| Order | Element | Spec |
|---|---|---|
| 1 | Exit link (`a.ib`, href `WebLibrary.dc.html`, aria "Exit study") | 44x44 `.ib`, X icon (path M18 6 6 18 / M6 6 l12 12) |
| 1a | Title block (next to exit) | Line 1: "Biology 101 · Flashcards", `.sm` 700. Line 2: "Krebs Cycle", 800 22px / 1.2, #2B1270 (a div, not a heading) |
| 2 | Progress group (`.r`, flex 1 1 320px, max-width 520px) | Track: flex 1, height 10, radius 10, bg #fff, overflow hidden. Fill: width 47%, height 100%, bg #3D1A9E, radius 10. Label: "19 / 40", b 15px |
| 3 | Shuffle (`button.ib`, aria "Shuffle") | 44x44 `.ib`, shuffle icon |
| 4 | Settings (`button.ib`, aria "Settings") | 44x44 `.ib`, sliders icon. Group gap 8 |

### Body, left column

| Order | Element | Spec |
|---|---|---|
| 5 | Counter row (`.sb`, width 100%, max-width 760) | Left: dot #F5A524 + "Still learning · 7", 14px 800, #8A4B00, gap 8. Right: "Known · 11" 14px 800 #0F4F36 + dot #157A53 (dot trails the label). Justify space-between |
| 6 | Flip card (`button`, aria "Flip card", onClick flip) | width 100%, max-width 760px, min-height 400px, radius 36, border 1px #EEE7FF, bg #fff, shadow `0 30px 60px rgba(74,31,184,.16)`, padding `40px clamp(20px, 5vw, 56px)`, column, gap 18, text-align left, font inherit, colour #1F1147, cursor pointer, box-sizing border-box |
| 6a | Front: "QUESTION" badge | align-self flex-start, 12px 800, #3D1A9E, bg #F1EBFF, padding 5px 12px, radius 999 |
| 6b | Front: question text | "What is the net ATP yield of glycolysis per glucose molecule?" 800 clamp(24px, 3vw, 34px) / 1.3, #2B1270, margin auto 0 (sits centred in the free space) |
| 6c | Front: hint | `.sm` 700, align-self centre: "Click the card or press Space to reveal the answer" |
| 6d | Back: "ANSWER" badge | align-self flex-start, 12px 800, #0F4F36, bg #DDF3EA, padding 5px 12px, radius 999 |
| 6e | Back: question restated | `.sm` overridden to 15px 600: "What is the net ATP yield of glycolysis per glucose molecule?" |
| 6f | Back: answer figure | "2 ATP", 800 48px / 1.1, #2B1270 |
| 6g | Back: explanation | 17px / 1.6, #3E3863: "4 ATP are produced but 2 are invested in the first steps. Glycolysis also produces 2 NADH." |
| 6h | Back: memory tip | `span` flex, align centre, gap 10, bg #FFF7E0, radius 16, padding 12px 16px, 14px 600, #5A3A00, margin-top auto: "Memory tip: "Spend 2, earn 4."" |
| 7 | Action row (`.r`, width 100%, max-width 760, gap 14, wrap) | Three buttons, all height 60, radius 999, font 700 16px Plus Jakarta Sans, flex centred, gap 10 (see below) |
| 7a | "Still learning" | flex 1 1 200px. bg #FFF7E8, border 1.5px #F7D9A6, text #8A4B00. Icon: rotate-ccw (path M3 12a9 9 0 1 0 3-6.7L3 8 / M3 3v5h5). Key hint `.kbd` "1". No onClick in markup |
| 7b | "Flip" | flex 0 1 160px. bg #fff, border 1.5px #E2D8FB, text #2B1270. Key hint `.kbd` "Space". onClick flip |
| 7c | "Know it" | flex 1 1 200px. bg #157A53, border 0, text #fff. Check icon (path M20 6 9 17l-5-5). Key hint `.kbd` "2". No onClick in markup |

### Right column (`aside.side2`)

| Order | Element | Spec |
|---|---|---|
| 8 | Deck progress card (`.card`, column, gap 14) | Title "Deck progress", b 16px. Stacked bar: height 12, radius 12, overflow hidden, gap 3. Segments: Known 45% #157A53; Learning 30% #F5A524; New 25% #E2D8FB. Legend rows (column, gap 8, 14px): dot #157A53 "Known" with b "18"; dot #F5A524 "Learning" with b "12"; dot #E2D8FB "New" with b "10". Each row `.sb` (label left, count right) |
| 9 | Mascot card (bg #F1EBFF, border #E4DAFF, row, gap 12, align centre) | Mascot size 60 (hint 60px,60px). Text: "You're on a roll!" b 15px #2B1270, then `.sm` "5 right in a row. 21 cards to go." |
| 10 | Shortcuts card (`.card`, column, gap 8) | Title "Shortcuts", b 15px. Four rows (`.sb sm`): "Flip card" / kbd "Space"; "Still learning" / kbd "1"; "Know it" / kbd "2"; "Undo" / kbd "Z". Kbd colour #2B1270 |

### Interactions

| From | Control | Result |
|---|---|---|
| Flip card | Click or Space | Toggles `flipped`. Front and back faces swap (`sc-if` on `front` / `back`) |
| Flip button | Click | Same as clicking the card |
| Still learning / Know it | Click, keys 1 / 2 | Not wired in the markup. Intended to record a review and advance (see open questions) |
| Undo | Key Z | Shortcut listed; no button drawn |
| Exit | Click | `WebLibrary.dc.html` |
| Shuffle, Settings | Click | No handler in markup |

Component state: `flipped` (boolean, default false). Derived: `front = !flipped`, `back = flipped`.

### Data

| UI element | Likely query / type |
|---|---|
| Deck title, set | `getDeck(client, setId)` returns `{ set, cards, counts }` (`StudySet`, `Flashcard[]`, `DeckCounts`) |
| Progress 19 / 40, Deck progress 18 / 12 / 10 | `DeckCounts` from `countCards(cards)` (New = `state` 0, per `getDueCards`) |
| Card question and answer | `Flashcard` row (front / back fields, memory tip field; confirm names in `database.types.ts`) |
| Shuffle | `getReviewQueue(client, setId, { mode, shuffle: true })` |
| Still learning / Know it | `reviewCard` (ts-fsrs schedule, `recordCardReview`); returns `{ stale, card }` |
| Session counters (Still learning 7, Known 11, streak "5 right in a row") | Not in core types. Session-local state, or a new field |

### States shown

- Front face (question) and back face (answer), both populated.
- Not drawn: empty deck, deck finished ("all reviewed"), loading, review rejected as stale, undo in use, no cards due.

## Open questions

1. Session counters versus deck counters: the top counter shows "Still learning · 7" and "Known · 11", while the Deck progress card shows Known 18, Learning 12, New 10 (total 40). Confirm whether the top counts are this session only and what the "5 right in a row" streak is based on.
2. "Still learning" and "Know it" have no `onClick` in the markup, and no Undo button is drawn for key Z. Confirm the review-rating mapping (ts-fsrs ratings 1 to 4 in `recordCardReview`) and whether "Know it" maps to Good or Easy.
3. Button heights: the flashcard action buttons are 60px. Other web screens use 44 to 52px (see the other web specs). Confirm whether 60px is intentional for this study mode.
4. No hover, focus, active or disabled styles exist in the file. Confirm the keyboard focus ring for the flip card (a `button`) and the `.ib` buttons.
5. Flip-card height is `min-height: 400px` only. Confirm behaviour when the answer text is longer (card grows, or scrolls).
6. The shuffle and settings buttons have no drawn behaviour. Confirm what Settings contains (for example, daily new-card limit, FSRS settings).
7. The title "Krebs Cycle" is a `div`. Confirm whether it should be the page heading (`h1`) for accessibility.
