# Mobile spec: Quiz & written test (design file 6)

Source: `design/QuizTest.dc.html`. Canvas: page "mobile", artboard at x 0, y 6150, 2402x1110. No design note in `canvas.json` for this artboard.

Artboards (5): 25 Quiz setup, 26 Question (answered), 27 Quiz results & review, 28 Written test answer, 29 Written test feedback.

Phone frame, screen chrome, `.h1`, `.h2`, `.p`, `.sm`, `.lbl`, `.card`, `.btn`, `.btn2`, `.chip`, `.ib`, `.r`, `.sb`, `.tile`, `.bar`/`.fill`, `.wrap`, `.fld`/`.in` follow `Main.md`, `Onboarding.md`, `HomeCreate.md`, `Courses.md` and `LibraryNotes.md`. Only differences are listed.

## Shared styles specific to this file

| Class | Spec |
|---|---|
| `.seg` (segmented) | flex row, bg #EFE9FF, radius 999, padding 4, gap 4. Buttons flex 1, height 38, 700 14px, #5F5880, transparent. `.s` selected: bg #3D1A9E, text #fff |
| `.tg` (toggle) | 50x30, radius 999, bg #3D1A9E, relative, border 0. Knob `span`: absolute top 3, right 3, 24x24 circle #fff. `.tg.off`: bg #D6CDEE, knob at left 3 (right auto) |
| `.ans` (answer option) | flex row, align centre, gap 12, width 100%, text-align left, padding 14px, radius 20, border 1.5px #EEE7FF, bg #fff, 600 15px Plus Jakarta Sans, text #1F1147 |
| `.lt` (letter) | 32x32 circle, bg #F1EBFF, text #3D1A9E, 800 13px, flex none |
| `.ans.ok` (correct) | border #157A53, bg #EAF7F1. `.lt` inside becomes bg #157A53, text #fff |
| `.ck` (topic check) | 24x24, radius 8, bg #3D1A9E, icon #fff. `.ck.n` unchecked: bg #fff, border 2px #D2C5F5, box-sizing border-box |
| `.tp` (topic row) | flex row, align centre, gap 12, padding 10px 0, border-top 1px #F0EAFF, 14px 600 |
| `.fb` (feedback block) | radius 20, padding 14, flex column, gap 8. Background set inline |
| `.fbi` (feedback item) | flex row, gap 8, 13px / 1.5 |
| `.tb` | not used in this file (no tab bar on quiz or test screens) |

## 25 · Quiz setup

Padding-bottom 104 (`.bd` default); no tab bar drawn. Gap default 16.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` (aria "Back") · `.h2` "New quiz" · 44px spacer |
| 2 | Course card | `.card.r` bg #3D1A9E, border #3D1A9E, text #fff. Left column: "CALCULUS I" (12px 700 #D9CCFF) · "Practice quiz" (Plus Jakarta Sans 800 22px / 1.2) · "Final in 9 days" (13px #D9CCFF). Right: Mascot 72 |
| 3 | Source label | `.lbl` "Source material" |
| 4 | Source chips (`.wrap`) | "Lecture 9 slides" (`.chip.on`), "Lecture 10 slides" (`.chip.on`), "Ch. 3 PDF" (`.chip.on`), "Lecture 14 audio" (`.chip`), "+ Add" (`.chip`) |
| 5 | Topics label | `.lbl` "Topics" |
| 6 | Topic card | `.card` padding 4px 16px. Four `.tp` rows: "Limits & continuity" (checked), "Derivative rules" (checked), "Chain rule" (checked), "Related rates" (unchecked). First row has no top border. Checked uses `.ck` with check icon; unchecked uses `.ck.n` |
| 7 | Questions label | `.lbl` "Questions" |
| 8 | Count segmented | `.seg`: "10", "15" (`.s` selected), "20", "30" |
| 9 | Difficulty label | `.lbl` "Difficulty" |
| 10 | Difficulty segmented | `.seg`: "Easy", "Medium" (`.s` selected), "Hard" |
| 11 | Timed mode row (`.sb`) | left: b 14px "Timed mode" over sm "1 minute per question". Right: `.tg.off` (aria "Timed mode, off") |
| 12 | Spacer | flex 1 |
| 13 | CTA | `.btn` "Start quiz" |

Interactions: Back → previous screen (Library or Course hub). Source chips toggle (three selected). "+ Add" → source picker (not drawn). Topic rows toggle (three checked). Count and difficulty segments: single select. Timed mode toggle (off). Start quiz → Question (26).

Data: `listMaterials` / `listCourses` (source chips, scoped to course), `listTopics` (topic rows), `startQuizAttempt` (count, difficulty, timed flag, topics, sources), `getQuiz`. "Final in 9 days" from `listExams`.

Note on timed mode: the 1-minute-per-question rule is shown as a sub-label. It is a presentation rule, not a stored field.

States: default setup with three sources and three topics selected. No empty source list, no "generating quiz" state drawn.

## 26 · Question (answered, correct)

Padding default (62 top, 104 bottom), gap 16.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Quit `.ib` (X, aria "Quit quiz") · "Question 7 of 15" (b 15px) · Flag `.ib` (flag icon, aria "Flag question") |
| 2 | Progress bar | `.bar` flex none, fill 46% #3D1A9E |
| 3 | Topic chip | `.chip`, align-self flex-start, height 30, bg #E1EBFD, border #E1EBFD, text #1D4FA8: "Chain rule" |
| 4 | Question | `.h1` override 23px, line-height 1.3: "What is the derivative of f(x) = sin(3x²)?" |
| 5 | Options (flex column, gap 10) | four `.ans` buttons (see table) |
| 6 | Feedback card | `.card` bg #EAF7F1, border #C9EBDB, flex column, gap 6. Header row (gap 8): Mascot 30 + b 15px colour #0F4F36 "Correct! Nice work." Paragraph `.p` 13px: explanation. Source line `.sm` 700: "Source: Lecture 10 slides, p. 8" |
| 7 | Spacer | flex 1 |
| 8 | CTA | `.btn` "Next question" |

Options:

| Letter | Text | State |
|---|---|---|
| A | cos(3x²) | default |
| B | 6x · cos(3x²) | correct (`.ans.ok`, check icon at right, letter circle green) |
| C | 3x² · cos(3x²) | default |
| D | −6x · sin(3x²) | default |

Explanation text: "Use the chain rule: the outer derivative cos(u) is multiplied by the inner derivative u′ = 6x, so f′(x) = 6x · cos(3x²)."

Note: this artboard shows the correct answer only. The user's own choice is not marked. A wrong-answer state is not drawn (the results screen shows wrong answers in review). The user chose B (since feedback says "Correct!") but the selection is not drawn separately.

Interactions: Quit → confirm, then Quiz setup (25) or Results (27) (assumed). Flag → toggles flagged state (not drawn). Option tap → answer check (inferred; after answer, feedback card appears). Next question → next question, or Results (27) after question 15.

Data: `startQuizAttempt`, `answerQuizQuestion` (returns correct, explanation, source), `finishQuizAttempt`, `getQuiz`. Source reference (`Lecture 10 slides, p. 8`) comes from the chunk/match data (`ChunkMatch`, `matchChunks`).

States: answered, correct. Wrong-answer state, unanswered state and flagged state are not drawn.

## 27 · Quiz results & review

Padding default, gap 14.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Close `.ib` (X, aria "Close") · `.h2` "Results" · Share `.ib` (aria "Share") |
| 2 | Score block (`.r`, centred, gap 18) | Ring: 132x132 circle, background conic-gradient(#3D1A9E 0 80%, #E2D8FB 80% 100%). Inner 104x104 white circle with "80%" (Plus Jakarta Sans 800 32px / 1, #2B1270) over "12 / 15" (sm 700). Mascot 96 to the right |
| 3 | Title block (centred) | `.h1` 22px "Great job, Maya!" · `.p` margin-top 2: "+6% on last attempt · 9 min 42 s" |
| 4 | Topic stats (`.r`, gap 8) | three `.card` tiles, flex 1, padding 10, centred: "100%" (16px 800 #157A53) over "Limits" (sm); "83%" #157A53 over "Derivatives"; "60%" #B8452B over "Chain rule" |
| 5 | Review header (`.sb`) | `.lbl` "Review wrong answers · 3" |
| 6 | Review card 1 | `.card` flex column gap 8, padding 14. Question b 14px "Q4. lim (x→0) sin(x) / x = ?". Row (gap 6, 13px, #B42318, cross icon): "Your answer: 0". Row (13px, #0F7048, bold, check icon): "Correct: 1". Explanation `.sm` line-height 1.5: "A standard limit: as x → 0, sin(x) and x shrink at the same rate, so the ratio approaches 1." |
| 7 | Review card 2 | `.card` flex column gap 8, padding 14. Question b 14px "Q11. d/dx [e^(2x) · x]". Row (13px, #B42318, cross icon): "Your answer: 2e^(2x)". No correct-answer row and no explanation shown (inconsistent with card 1) |
| 8 | Actions (`.r`, gap 10) | `.btn2` "Retake" · `.btn` "Practice chain rule" |

Note: the review header says "3" wrong answers, but only two review cards are drawn. The third is not shown (see open questions).

Interactions: Close → Quiz setup or Home. Share → share sheet (not drawn). Review card → question detail (inferred). Retake → Quiz setup with same settings (or restart with same settings; confirm). Practice chain rule → new quiz scoped to the weakest topic (inferred from label).

Data: `getQuizResult`, `listQuizAttempts` (previous attempt delta "+6%"), per-topic scores (`getQuizResult`), review rows from `QuizAttempt` answers. Time taken from attempt start and finish (`finishQuizAttempt`).

States: results populated with 80%. No empty result, no first-attempt (no delta) state.

## 28 · Written test · answer

Padding default, gap 16 (textarea flexes to fill).

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Quit `.ib` (X, aria "Quit test") · centred title block: b 15px "Question 2 of 5" over sm "Biology 101 · Written test" · timer chip `.chip` height 32, padding 0 10px, clock icon, "14:20" |
| 2 | Progress segments (`.r`, gap 6) | five flex-1 bars, height 6, radius 6. Segment 1 #3D1A9E (done), segment 2 #8B45F5 (current), segments 3-5 #E2D8FB |
| 3 | Question card | `.card` flex column gap 8. Points line: sm 800 #8E2259 "10 POINTS". Question h2 19px, line-height 1.4: "Explain why the electron transport chain stops if oxygen is not available." |
| 4 | Answer block | flex column, gap 6, flex 1. Label (13px 700, #2B1270) "Your answer". Textarea (see table) |
| 5 | Answer footer (`.sb`) | sm "54 words · autosaved" · `.chip` height 32 with microphone icon: "Dictate" |
| 6 | Actions (`.r`, gap 10) | `.btn2` width 130 with lightbulb icon: "Hint" · `.btn` "Submit answer" |

Textarea spec: flex 1, resize none, radius 22, border 2px #8B45F5, bg #fff, padding 16, font 500 15px / 1.6 Plus Jakarta Sans, text #1F1147, box-shadow 0 0 0 4px rgba(139,69,245,.12). Pre-filled sample answer: "Oxygen is the final electron acceptor at the end of the chain. Without it, electrons can't leave the last complex so the chain backs up. Then NADH can't drop off its electrons and the proton gradient isn't maintained, so ATP synthase stops making ATP."

Interactions: Quit → confirm, then Test list or Home. Textarea → free text, autosave (label says "autosaved"). Dictate → speech-to-text (not drawn). Hint → hint (costs points or not: not specified). Submit answer → Feedback (29).

Data: `startTestAttempt`, `submitTestAnswer`, `saveTestDraft` (autosave), `watchTestAttempt`, `getTest`. Timer: attempt time limit (not defined in core types; confirm). Word count is client-side.

States: answering, populated draft. No empty answer, no submitted-pending (grading) state, no timer-expired state.

## 29 · Written test · feedback

Padding default, gap 12.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | Back `.ib` (aria "Back") · b 15px "Feedback · Q2" · 44px spacer |
| 2 | Score card | `.card.r` gap 14. Ring: 76x76 circle, conic-gradient(#157A53 0 80%, #E2D8FB 80% 100%), inner 60x60 white circle "8/10" (Plus Jakarta Sans 800 20px, #0F4F36). Right column: b 16px "Strong answer!" over sm (line-height 1.5, margin 2px 0 0): "You explained the mechanism well. Add the role of water and NAD⁺ for full marks." |
| 3 | "What you got right" block | `.fb` bg #EAF7F1. Header row (gap 8, 14px 800, #0F4F36, check-circle icon): "What you got right". Three `.fbi` items with bullet "•" in #157A53: "Oxygen is the final electron acceptor." · "Electrons back up and the chain stalls." · "Proton gradient collapses, so ATP synthase stops." |
| 4 | "What you missed" block | `.fb` bg #FFF3E0. Header (14px 800, #8A4B00, alert-circle icon): "What you missed". Two `.fbi` items, bullet "•" in #B86A00: "Oxygen combines with electrons and H⁺ to form water." · "NAD⁺ isn't regenerated, so glycolysis and Krebs slow too." |
| 5 | Model answer card | `.card` flex column gap 6, padding 14, bg #F6F2FF, border #E8DEFF. Title b 14px #2B1270 "Model answer". Paragraph sm, line-height 1.55, 13px, colour #3E3863: "O₂ accepts electrons at Complex IV and forms H₂O. Without O₂, electrons can't be passed on, the carriers stay reduced and proton pumping stops. The H⁺ gradient dissipates, ATP synthase halts, and NADH can't be oxidised back to NAD⁺, so earlier stages slow down as well." |
| 6 | Spacer | flex 1 |
| 7 | CTA | `.btn` "Next question" |

Interactions: Back → Written test answer (28) for this question. Next question → next test question (28 for Q3), or results after Q5 (not drawn).

Data: `submitTestAnswer` returns score (8/10), strengths and gaps, model answer. `getTestResult` for final results. Sub-points ("What you got right / missed") are structured feedback, not a core type yet; check `tests.ts` return shape.

Note: "Oxygen ... form water" and "NAD⁺" points appear in the missed list as the gaps. Confirm the grading output fields.

States: feedback populated for score 8/10. No pending-grading state, no low-score state, no retry.

## Interactions summary

| From | Control | To |
|---|---|---|
| Quiz setup (25) | Start quiz | Question (26) |
| Question (26) | Option tap | Feedback card (inline, inferred) |
| Question (26) | Next question | Next question, or Results (27) |
| Results (27) | Retake | Quiz setup (25) or restart |
| Results (27) | Practice chain rule | New quiz on weak topic |
| Written test (28) | Submit answer | Feedback (29) |
| Feedback (29) | Next question | Written test (28) for next question |
| Written test (28) | Hint | Hint sheet (not drawn) |

Entry points from other files: Notes viewer "Quiz me" (`LibraryNotes.md` 22) prefills quiz setup; Material viewer "Quiz" (`Courses.md` 20) prefills quiz setup; Library quiz and test rows (`LibraryNotes.md` 21) open results or test.

## Open questions

1. Results review: header says "Review wrong answers · 3" but only two review cards are drawn. Confirm list behaviour and the third item.
2. Review card 2 has no "Correct" row or explanation, unlike card 1. Confirm whether the review shows the correct answer for every wrong item.
3. Question (26) does not show a wrong-answer state, unanswered state, or the user's own selected option when correct. Spec the "wrong" state (red border, correct highlighted).
4. Timed mode: the timer is in the setup screen (off) but no timed question screen is drawn. Confirm how time limit shows on question screens (the test uses a timer chip, the quiz does not).
5. Written test timer "14:20": confirm total duration and what happens on expiry.
6. Hint: cost and effect on score are not defined.
7. "Practice chain rule" button label implies a weakest-topic practice quiz. Confirm the rule.
8. Feedback point scoring (8/10) and strengths/gaps structure: confirm the grading output shape from `tests.ts` / `submitTestAnswer`.
9. Written test progress shows five segments, colours implying current and done. Confirm pending/current/done colour meanings. The quiz uses a continuous bar instead.
10. Question card topic chip colour (#E1EBFD) is not a fixed topic colour. Confirm.
11. No empty, loading, grading-pending, or error states are drawn for any quiz or test screen.
12. Dictate button: speech input is not in core; confirm platform API.
13. Icon names are inferred from SVG paths (approx). Note the two `.ck` checks in topic rows use a check icon; the `.fbi` bullets are text "•".
14. Label colour in written test answer block: the design uses #2B1270 on the label. Confirm.
