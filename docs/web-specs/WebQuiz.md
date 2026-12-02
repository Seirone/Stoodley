# Web spec: Practice quiz (design file WebQuiz)

Source: `design/WebQuiz.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · Practice quiz" at x 0, y 3360, 1440x1000, `expand: fill`, interactive). No design note in `canvas.json` for this artboard.

Components referenced: `Mascot` (sizes 56 in the feedback card and see `docs/mobile-specs/Mascot.md`). No sidebar: this is a focus mode, so `WebSidebar` (see `docs/web-specs/WebSidebar.md`) is not drawn. Quit goes back to the course hub. The mobile equivalent is `docs/mobile-specs/QuizTest.md` (artboard 26, Question answered correct). Differences from mobile are listed below.

## Page frame and grid

| Item | Value |
|---|---|
| Reference frame | 1440 x 1000 (preview size from `data-props`). Page is fluid: root `min-height: 100vh`, no fixed width |
| Root | `min-height: 100vh`, font `'Plus Jakarta Sans', system-ui, sans-serif`, colour #1F1147, box-sizing border-box, column, gap 24 |
| Root padding | `24px clamp(16px, 4vw, 56px) 48px`. At 1440 the side gutter is 56px, content width 1328px |
| Root background | `linear-gradient(180deg, #EEE6FF 0, #F8F5FF 380px)` (lavender fades to near-white over the top 380px) |
| Top bar | `.sb` (flex, space-between, gap 12, wrap): exit + title, progress, timer |
| Study area | flex row, wrap, gap 28, align flex-start |
| Left column | `flex: 999 1 540px`, min-width 0, column, gap 18, `max-width: 880px` |
| Right column (aside) | `flex: 1 1 280px`, min-width 0, column, gap 16 |
| Max content width | Left column 880px. Progress group 480px |

Derived at 1440 (verify in browser): the left column is capped at 880px, so the aside takes the remaining space, about 420px. Confirm in the browser, because flex-grow on the aside will absorb the spare width.

## Design tokens (as used on this screen)

| Role | Value |
|---|---|
| Ink (body) | #1F1147 |
| Heading ink | #2B1270 |
| Ink Violet (primary button, progress fill, current question cell) | #3D1A9E |
| Lavender (topic chip bg, icon bubble) | #F1EBFF, chip bg #E1EBFD |
| Topic chip text | #1D4FA8 |
| Card border | #EEE7FF; shadow `0 8px 24px rgba(74,31,184,.05)` |
| Option border (default) | #EEE7FF |
| Correct (green) | border #157A53, bg #EAF7F1, letter circle #157A53 (white text), check #157A53 |
| Correct feedback card | bg #EAF7F1, border #C9EBDB, title #0F4F36, body #24453A |
| Answered-correct nav cell | bg #DDF3EA, text #0F4F36 |
| Wrong nav cell | bg #FDE4E4, text #9A1F1F |
| Unanswered nav cell | bg #fff, border 1.5px #E2D8FB, text #5F5880 |
| Live score ring | #3D1A9E on #E2D8FB track |
| Written test card | bg #F6F2FF, border #E8DEFF |
| Timer pill | bg #fff, border 1.5px #E2D8FB |
| Secondary button border | #E2D8FB, text #2B1270 |
| Link | #4A1FB8, hover #2B1270, weight 700, no underline |

Typography: Plus Jakarta Sans. Google Fonts URL in file: Baloo 2 800; Plus Jakarta Sans 500/600/700/800. Baloo 2 is loaded but unused here.

| Class / role | Spec |
|---|---|
| Deck title | "Derivatives & chain rule", 800 22px / 1.2, #2B1270 (a `div`) |
| Eyebrow | `.sm` 700 13px #5F5880: "Calculus I · Practice quiz · Medium" |
| Topic chip | 13px 800, padding 6px 14px, radius 999 |
| Question (h1) | 800 clamp(26px, 3vw, 34px) / 1.3, #2B1270 |
| Option text | 600 17px, #1F1147 |
| Option letter | 800 14px |
| Feedback title | b 18px, #0F4F36 |
| Feedback body | 15px / 1.6, #24453A |
| Panel titles | b 16px (Questions, Live score); b 15px (Written test next?) |
| Score number | 800 20px, #2B1270 |

Shared primitives (defined in this file's `<style>`):

| Class | Spec |
|---|---|
| `.i` icon | 20x20, fill none, stroke currentColor, stroke-width 2, round caps and joins, flex none |
| `.ib` | 44x44, radius 999, border 1px #EEE7FF, bg #fff, colour #2B1270, padding 0 |
| `.btn` | inline-flex, centred, gap 8, height 52, padding 0 24px, radius 999, no border, 700 16px, bg #3D1A9E, text #fff, nowrap |
| `.btn2` | as `.btn`, padding 0 22px, border 1.5px #E2D8FB, bg #fff, text #2B1270 |
| `.card` | bg #fff, border 1px #EEE7FF, radius 24, padding 22, shadow as above |
| `.ans` | flex, centre, gap 14, width 100%, text-align left, padding 16px 18px, radius 20, border 1.5px #EEE7FF, bg #fff, 600 17px, #1F1147, box-sizing border-box |
| `.lt` | 36x36 circle, bg #F1EBFF, text #3D1A9E, 800 14px, flex centred, flex none |
| `.ok` | border #157A53, bg #EAF7F1; `.ok .lt` bg #157A53, text #fff |
| `.nav` | grid, 5 equal columns (`repeat(5, minmax(0, 1fr))`), gap 8. Cells: height 40, radius 12, 800 14px, centred |
| `.g` / `.w` / `.c` / `.e` | answered correct / answered wrong / current / unanswered (see tokens) |

Hover, focus and active: the only hover rule in the file is `a:hover { color: #2B1270 }`. No hover, focus or active styles are defined for `.ans`, `.nav` cells, `.ib`, `.btn`, or `.btn2`. See open questions.

## Screen: Practice quiz (question 7 of 15, answered correct)

### Top bar (`.sb`)

| Order | Element | Spec |
|---|---|---|
| 1 | Quit link (`a.ib`, href `WebCourse.dc.html`, aria "Quit quiz") | 44x44 `.ib`, X icon (M18 6 6 18 / M6 6 l12 12) |
| 1a | Title block | Line 1: "Calculus I · Practice quiz · Medium", `.sm` 700. Line 2: "Derivatives & chain rule", 800 22px / 1.2, #2B1270 |
| 2 | Progress group (`.r`, flex 1 1 300px, max-width 480px) | Track: flex 1, height 10, radius 10, bg #fff, overflow hidden. Fill: width 46%, bg #3D1A9E, radius 10. Label "7 / 15", b 15px |
| 3 | Timer pill (`span.r`, gap 8) | 15px 800, bg #fff, border 1.5px #E2D8FB, radius 999, padding 10px 16px. Clock icon (circle r 9, hands M12 7v5l3 2). Text "06:18" |

### Body, left column

| Order | Element | Spec |
|---|---|---|
| 4 | Topic chip (span, align-self flex-start) | "Question 7 · Chain rule". 13px 800, #1D4FA8, bg #E1EBFD, padding 6px 14px, radius 999 |
| 5 | Question (h1, margin 0) | "What is the derivative of f(x) = sin(3x²)?" 800 clamp(26px, 3vw, 34px) / 1.3, #2B1270 |
| 6 | Options grid | `repeat(auto-fit, minmax(300px, 1fr))`, gap 12. Four `button.ans` (see table) |
| 7 | Feedback card (`.card`, bg #EAF7F1, border #C9EBDB, row, gap 16, align flex-start) | Mascot 56 (hint 56px,56px). Column (gap 8, min-width 0): title, body, source line |
| 7a | Feedback title | b 18px #0F4F36: "Correct! Nice work." |
| 7b | Feedback body | p, margin 0, 15px / 1.6, #24453A: "Use the chain rule: the derivative of the outer function, cos(u), is multiplied by the derivative of the inner function u = 3x², which is 6x. So f′(x) = 6x · cos(3x²)." |
| 7c | Source line | `.sm` 700: "Source: Lecture 10 slides, p. 8 · " followed by link "Ask the tutor about this" (href `WebTutor.dc.html`, link style) |
| 8 | Action row (`.sb`) | Left: `.btn2` "Flag question" with flag icon (M4 22V4M4 4h13l-2 4 2 4H4). Right: `.btn` "Next question" with chevron-right (M9 18l6-6-6-6) |

Options:

| Letter | Text | State |
|---|---|---|
| A | cos(3x²) | default `.ans` |
| B | 6x · cos(3x²) | `.ans.ok`, letter circle green, check icon (#157A53) at right (text in `span` flex 1) |
| C | 3x² · cos(3x²) | default |
| D | −6x · sin(3x²) | default |

Option text style: 600 17px, #1F1147, gap 14 between letter and text. Buttons have no onClick in the markup.

### Right column (aside)

| Order | Element | Spec |
|---|---|---|
| 9 | Questions card (`.card`, column, gap 14) | Header row `.sb`: b 16px "Questions", and `.sm` 800 "5 right · 1 wrong". Nav grid (`.nav`) of 15 spans, 40px tall, radius 12: 1 `.g`, 2 `.g`, 3 `.g`, 4 `.w`, 5 `.g`, 6 `.g`, 7 `.c`, 8 to 15 `.e` |
| 10 | Live score card (`.card`, column, gap 12) | Title b 16px "Live score". Row (`.r`): ring 84x84 circle, `conic-gradient(#3D1A9E 0 86%, #E2D8FB 86% 100%)`, inner white circle 66x66 with "86%" 800 20px #2B1270. Caption `.sm` line-height 1.5: "6 of 7 answered correctly. Your best on this quiz is 80%." |
| 11 | Written test card (`.card`, bg #F6F2FF, border #E8DEFF, column, gap 10) | Title b 15px "Written test next?". `.sm` line-height 1.5: "Practise explaining answers in your own words. The AI checks what you got right and what you missed." Link (14px) "Create a written test" (href "#") |

### Interactions

| From | Control | Result |
|---|---|---|
| Quit | Click | `WebCourse.dc.html` (course hub). No confirm drawn (mobile spec asks for one) |
| Option A to D | Click | No onClick in markup. Post-answer state is drawn statically |
| Flag question | Click | No state drawn. Expected toggle of flagged state |
| Next question | Click | Next question (8). After Q15, results (not drawn) |
| Ask the tutor about this | Click | `WebTutor.dc.html` |
| Nav cells | Click | Spans, not links. No behaviour drawn |
| Create a written test | Click | `href="#"`. Destination not defined |

### Data

| UI element | Likely query / type |
|---|---|
| Quiz set, title, difficulty ("Medium") | `getQuiz(client, setId)` returns `{ set, questions }` (`StudySet`, `QuizQuestion[]`) |
| Question text, options | `QuizQuestion` (`choices: string[]`). Confirm the correct-answer field name in `database.types.ts` |
| Topic chip "Chain rule" | `QuizQuestion` topic reference, joined to `listTopics(client, courseId)` |
| Correct / explanation / source "Lecture 10 slides, p. 8" | `answerQuizQuestion` result (correct, explanation, source). Source label and page from chunk match data (`ChunkMatch`, `matchChunks`) |
| Question counter, nav cells | `startQuizAttempt` attempt state, plus `QuizAnswer` rows |
| "5 right · 1 wrong", "86%", "6 of 7" | Derived from answers. Live score is `QuizResult.by_topic` (correct / total) or the attempt score (confirm) |
| "Your best on this quiz is 80%" | `listQuizAttempts(client, setId)`, best score |
| Timer "06:18" | Not in core types. Confirm where it comes from |
| Written test link | Route to test creation (not in core as a query here) |

### States shown

- One state: question 7, answered correct, feedback visible. Live score and nav populated.
- Not drawn: unanswered question, wrong-answer state, flagged question, the user's own selected option, timer expired, quiz finished (results), loading, empty set.

## Differences from the mobile quiz (`docs/mobile-specs/QuizTest.md`)

| Item | Mobile (artboard 26) | Web |
|---|---|---|
| Question counter | "Question 7 of 15" with a 46% bar | "7 / 15" with a 46% bar in the top bar |
| Timer | Timed mode off on setup. No timer on question screen | Timer pill "06:18" in the top bar |
| Options | Four `.ans` rows, 14px padding, 15px text | Four `.ans` in a 2-column grid, 16px 18px padding, 17px text |
| Explanation | "...the outer derivative cos(u) is multiplied by the inner derivative u′ = 6x, so f′(x) = 6x · cos(3x²)." | "...the derivative of the inner function u = 3x², which is 6x. So f′(x) = 6x · cos(3x²)." (different wording) |
| Navigation | Quit, flag, next | Same, plus a question-status grid and a live score panel |

## Open questions

1. Count mismatch: the header says "5 right · 1 wrong", but the live score says "6 of 7 answered correctly" (86%). The grid shows five green cells (1, 2, 3, 5, 6), one red (4), and question 7 as current. Question 7 is correct per the feedback card, so "5 right" seems to exclude it. Confirm the rule.
2. Timer: the web shows "06:18", while mobile quiz setup has timed mode off. Confirm whether the web quiz is timed, the time per question or total, and what happens at zero.
3. The selected option is not marked. Option B is correct and shows the check, but the user's own choice is not drawn. The wrong-answer state (red border, correct option highlighted) is not drawn at all.
4. Question-status grid cells are spans with no link or button role. Confirm whether they are clickable to jump questions.
5. Explanation copy differs from the mobile file (see table above). Pick one.
6. Option and action buttons have no hover, focus, or active styles. Confirm the focus ring for keyboard users, since the options are `button` elements.
7. Flag question has no drawn state, and there is no way to see flagged questions in the grid. Confirm.
8. "Create a written test" has `href="#"`. Confirm the route.
9. Button height is 52px here, against 46px on the Tutor and Lecture screens and 44px on the Planner screen. Confirm one web button size.
10. The score ring "86%" and the ring conic-gradient use 86%. The live score figure should come from the same value as the header count (see question 1).
11. Confirm the source line format ("Lecture 10 slides, p. 8") and whether the "Ask the tutor about this" link should pass the question as context.
