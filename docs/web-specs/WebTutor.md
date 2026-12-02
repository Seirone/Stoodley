# Web spec: AI Tutor (design file WebTutor)

Source: `design/WebTutor.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Web · AI Tutor" at x 1560, y 3360, 1440x1000, `expand: fill`, interactive). No design note in `canvas.json` for this artboard.

Components referenced: `WebSidebar` (`docs/web-specs/WebSidebar.md`, `active="tutor"`, hint 100% x 1000px), `Mascot` (size 40, see `docs/mobile-specs/Mascot.md`). The mobile counterpart is `docs/mobile-specs/TutorPodcast.md`.

## Page frame and grid

| Item | Value |
|---|---|
| Reference frame | 1440 x 1000. Page is fluid: `.app` has `min-height: 100vh` |
| Root (`.app`) | flex, wrap, min-height 100vh, font `'Plus Jakarta Sans', system-ui, sans-serif`, colour #1F1147, bg #F8F5FF |
| Sidebar wrapper (`.side`) | `flex: 1 1 240px`, bg #EFE8FF, `border-right: 1px solid #E4DAFF`. Holds `WebSidebar` |
| Main (`.main`) | `flex: 999 1 560px`, min-width 0, padding `24px clamp(16px, 3vw, 32px) 32px`, box-sizing border-box, flex wrap, gap 20, `align-items: stretch` |
| Lesson column (`section.les`, aria "Lesson") | `flex: 999 1 480px`, min-width 0, column, gap 18 |
| Chat column (`section.chat`, aria "Tutor chat") | `flex: 1 1 360px`, min-width 0, bg #fff, border 1px #EEE7FF, radius 28, column, shadow `0 8px 24px rgba(74,31,184,.06)`, overflow hidden |
| Max content width | None |

Derived at 1440 (verify in browser): sidebar wrapper about 240px (flex basis 240, grows with 1/1000), main about 1200px, main content about 1136px after 32px side padding, lesson column about 756px, chat column about 360px (its basis). The chat column stretches to the lesson column's height because `align-items: stretch`.

Sidebar width conflict: `WebSidebar.dc.html` is authored at 260px wide (canvas artboard w 260), but the wrapper's basis is 240px. Confirm with the sidebar spec.

## Design tokens (as used on this screen)

| Role | Value |
|---|---|
| Ink (body) | #1F1147 |
| Heading ink | #2B1270 |
| Body copy in lesson | #3E3863 |
| Secondary text | #5F5880 (`.sm`) |
| Ink Violet (primary button, selected chip, user bubble, current plan pill) | #3D1A9E |
| Lavender (assistant bubble, plan-pill number bubble, icon bubble) | #F6F2FF, #F1EBFF |
| Lesson course dot | #B0306F |
| PART eyebrow | #8E2259 |
| Exam tip bg / text / icon | #FFF7E0 / #5A3A00 / #9A5B00 |
| Divider | #F0EAFF (quick-check top border, chat header border) |
| Card border | #EEE7FF |
| Input border | #E2D8FB |
| Chip border | #E6DDFB, text #2B1270 |
| Diagram arrows | #8B45F5 |
| Diagram sub-text (on dark box) | #D9CCFF |
| Source chip | bg #fff, text #3D1A9E |
| Green (done plan pill) | #157A53 |
| Link | #4A1FB8, hover #2B1270 |

Typography: Plus Jakarta Sans. Baloo 2 loaded, unused here.

| Class / role | Spec |
|---|---|
| Lesson title (h1) | 800 30px / 1.15, letter-spacing -0.025em, #2B1270, margin 4px 0 0 |
| Part heading (h2) | 800 26px / 1.2, #2B1270, margin 0 |
| Body (lesson) | 16px / 1.7, #3E3863 |
| Eyebrow line | `.sm` 700, with 10x10 dot |
| Progress text | `.sm` 800 (35%, ~45 min left) |
| Quick-check title | b 15px |
| Chat header title | b 15px; subline `.sm` |
| Chat message | 14px / 1.55 |
| Source chip | 11px 700 |
| Composer input | 500 15px, #1F1147 |
| `.chip` | inline-flex, height 34, padding 0 14px, radius 999, bg #fff, border 1.5px #E6DDFB, 600 13px, #2B1270, nowrap |

Shared primitives (defined in this file's `<style>`):

| Class | Spec |
|---|---|
| `.btn` | inline-flex, centred, gap 8, height 46, padding 0 20px, radius 999, no border, 700 15px, bg #3D1A9E, #fff, nowrap |
| `.btn2` | as `.btn`, border 1.5px #E2D8FB, bg #fff, text #2B1270 |
| `.ib` | 40x40, radius 999, border 1px #EEE7FF, bg #fff, colour #2B1270, padding 0 |
| `.card` | bg #fff, border 1px #EEE7FF, radius 24, padding 20, shadow `0 8px 24px rgba(74,31,184,.05)` |
| `.pp` (plan pill) | flex, centre, gap 8, height 40, padding 0 14px 0 6px, radius 999, bg #fff, border 1.5px #EEE7FF, 13px 700 #5F5880. `span` number bubble 28x28, bg #F1EBFF, text #3D1A9E, 12px 800 |
| `.pp.d` | done: bubble bg #157A53, white; check icon 13px, stroke-width 3 |
| `.pp.c` | current: border #3D1A9E, text #2B1270, bg #F6F2FF; bubble bg #3D1A9E, white |
| `.box` | flex 1 1 120px, border 2px #3D1A9E, radius 18, padding 14px 10px, centred, 14px 800 #2B1270, bg #fff |
| `.me` | user bubble: align-self flex-end, max-width 85%, bg #3D1A9E, #fff, radius 22 22 6 22, padding 12px 16px, 14px / 1.55 |
| `.ai` | assistant bubble: align-self flex-start, max-width 90%, bg #F6F2FF, radius 22 22 22 6, padding 12px 16px, 14px / 1.55, #1F1147, column, gap 8 |
| `.src` | source chip: inline-flex, gap 6, 11px 700 #3D1A9E, bg #fff, radius 999, padding 4px 10px, align-self flex-start |
| `.plan` | flex, gap 8, wrap |
| `.i` icon | 20x20, stroke currentColor, stroke-width 2, round caps and joins |

Hover, focus and active: the only hover rule is `a:hover { color: #2B1270 }`. No hover, focus or active styles for `.btn`, `.btn2`, `.ib`, `.chip`, the composer, or the plan pills. The input has `outline: 0` with no replacement focus style. See open questions.

## Screen: AI Tutor (lesson "How Memory Works" with chat alongside)

### Lesson column (`section.les`)

| Order | Element | Spec |
|---|---|---|
| 1 | Lesson header (`.sb`) | Left block: eyebrow row (`.r.sm`, gap 8, 700): 10x10 square dot radius 4 #B0306F, then "Intro to Psychology · Lesson from 3 sources". Title h1 "How Memory Works" (30px / 1.15, see tokens). Right: "35% · ~45 min left", `.sm` 800 |
| 2 | Part pills (`.plan`) | Five pills: 1 "What is memory?" (`.pp.d`, done), 2 "Multi-store model" (`.pp.c`, current), 3 "Working memory", 4 "Levels of processing", 5 "Forgetting" (default `.pp`) |
| 3 | Lesson card (`.card`, column, gap 16, padding 28) | See rows 3a to 3c |
| 3a | Eyebrow | "PART 2 OF 5", 12px 800, #8E2259, letter-spacing .05em |
| 3b | Heading (h2) | "The multi-store model", 26px / 1.2 |
| 3c | Body paragraph | 16px / 1.7, #3E3863, margin 0: "Atkinson and Shiffrin (1968) proposed that memory moves through three separate stores. Information only passes to the next store if you **pay attention** to it, and only stays in long-term memory if it's **rehearsed**." (bold emphasis at 700) |
| 3d | Diagram row (`.r`, gap 8, wrap) | Box "Sensory memory" + sub "under 1 second" (`.box`). Arrow icon (M5 12h14 / M13 6l6 6-6 6), 20px, #8B45F5. Box "Short-term memory" + sub "~20 s · 7 ± 2 items". Arrow icon. Box "Long-term memory" + sub "unlimited", filled: bg #3D1A9E, text #fff, sub 13px 600 #D9CCFF |
| 3e | Exam tip (`.r`, align flex-start, gap 12, bg #FFF7E0, radius 18, padding 14px 16px) | Bulb icon 20px, #9A5B00, margin-top 2. Text 14px / 1.55, #5A3A00: "**Exam tip from your lecture:** Dr. Chen said to know one strength (clear structure, supported by case studies) and one criticism (too simple; STM isn't a single store)." |
| 3f | Quick check (column, gap 10, border-top 1px #F0EAFF, padding-top 16) | Title b 15px: "Quick check: What moves information from STM into LTM?". Chip row (`.r`, gap 10, wrap), chips height 40: "Rehearsal" (selected: bg #3D1A9E, text #fff, border #3D1A9E), "Sensory input", "Forgetting" (default `.chip`) |
| 4 | Lesson nav (`.sb`) | Left `.btn2` "Part 1" with chevron-left (M15 18l-6-6 6-6). Right `.btn` "Continue to part 3" with chevron-right (M9 18l6-6-6-6) |

### Chat column (`section.chat`)

| Order | Element | Spec |
|---|---|---|
| 5 | Chat header (`.sb`, padding 16px 18px, border-bottom 1px #F0EAFF) | Left (`.r`, gap 10): Mascot 40 (hint 40px,40px), then b 15px "Stoodley Tutor" over `.sm` "Knows your Psychology materials". Right: `.ib` 40x40, aria "New chat", pencil-edit icon 18px |
| 6 | Message list (flex 1, padding 18, column, gap 12) | See rows 6a to 6d |
| 6a | User message (`.me`) | "What's the difference between short-term memory and working memory?" |
| 6b | Assistant message (`.ai`) | Three lines, each a span: "Good question. They're closely linked but not the same:" / "**Short-term memory** is a single, passive store that holds info for about 20 seconds." / "**Working memory** (Baddeley & Hitch) is an active workspace with parts: a phonological loop, a visuospatial sketchpad and a central executive." |
| 6c | Source chip (`.src`, inside 6b) | File icon 13px (M14 3H6a2 2 0 0 0-2 2v14... ), "Lecture 7 slides · p. 12" |
| 6d | Second user + assistant pair | User: "Can you give me an example?". Assistant (`.ai`, no source chip): "Working out 14 × 6 in your head: you hold "14" in the phonological loop while the central executive does the maths. Short-term memory just stores; working memory stores *and* processes." (italic "and") |
| 7 | Suggestion chips (padding 0 18px 10px, gap 8, wrap) | `.chip` default (height 34): "Quiz me on this", "Explain simpler", "Make flashcards" |
| 8 | Composer (margin 0 14px 14px, border 1.5px #E2D8FB, radius 22, padding 12px 12px 10px 16px, column, gap 10) | See rows 8a to 8c |
| 8a | Input label (visually hidden) | `label` for `tutor-q`: "Ask the tutor" (positioned at left -9999px, `.sm`) |
| 8b | Input | `input#tutor-q`, no border, outline 0, transparent bg, font 500 15px, colour #1F1147. Placeholder "Ask anything about Intro to Psychology…" |
| 8c | Composer footer (`.sb`) | Left group (`.r`, gap 6): attach `.ib` 34x34, aria "Attach file", plus icon 16px (M12 5v14 / M5 12h14); chip "Step by step" (height 34). Right group (`.r`, gap 6): voice `.ib` 34x34, border 0, aria "Voice input", mic icon 17px. Send `.ib` 38x38, bg #3D1A9E, border 0, aria "Send", paper-plane icon 17px, colour #fff |

### Interactions

| From | Control | Result |
|---|---|---|
| Part pills | Click (not drawn) | Presumed to jump to part. No markup handler |
| Part 1 | Click | Previous part (presumed) |
| Continue to part 3 | Click | Next part. Label names part 3 while on part 2 (see open questions) |
| Quick-check chip | Click | Select an answer (not drawn as a result state) |
| New chat | Click | Start a new thread |
| Suggestion chips | Click | Send a prefilled prompt (presumed) |
| Step by step | Click | Response style toggle (presumed; no state drawn) |
| Attach file | Click | Attach a file to the message (presumed) |
| Voice input | Click | Speech input (presumed) |
| Send / Enter | Click or Enter | Send the message. Streams the reply |
| Source chip | Click (not drawn as link) | Presumed to open the cited material at the page |

### Data

| UI element | Likely query / type |
|---|---|
| Lesson title, parts, 35% | `getLesson(client, setId)` returns `{ set, parts, percent }`. `parts` are `LessonPart` with `content: LessonContent` (blocks, `exam_tip`, `quick_check`). `percent` from `lessonPercent` |
| Part pills (done / current / todo) | `LessonPart.completed_at` (done), position (current) |
| Diagram and paragraph | `LessonContent.blocks` (block types not named in the markup) |
| Exam tip | `LessonContent.exam_tip` |
| Quick check | `LessonContent.quick_check` (`question`, `options`, `answer_index`) |
| "Continue to part 3" | `completeLessonPart(client, partId)` on continue (presumed) |
| "Lesson from 3 sources", "Knows your Psychology materials" | Course and material count (`listMaterials` / `getCourse`) |
| Thread messages | `listMessages(client, threadId)` returns `TutorMessage[]` with `citations: TutorCitation[]` |
| Source chip "Lecture 7 slides · p. 12" | `TutorCitation` (`label`, `page`, `material_id`, `chunk_id`) |
| Send | `sendTutorMessage(...)` streams, returns `SendTutorMessageResult` (thread_id, assistant_message_id, job_id) |
| New chat, thread list | `listThreads(client, courseId)`, `renameThread`, `deleteThread` (not drawn) |
| "~45 min left" | Not in core types |

### States shown

- Lesson in progress (part 2 of 5) with two completed exchanges in chat.
- Not drawn: empty chat (first message), streaming reply, error or retry, quick-check answered (right or wrong), lesson complete, no materials, loading.

## Open questions

1. Progress "35%" does not match the count-based `lessonPercent` (1 of 5 parts complete gives 20%). Confirm whether progress is weighted by content or time.
2. "Continue to part 3" while the current part is 2 implies the button skips a part, or names the next-next part. Confirm the label.
3. Attach button uses a plus icon, not a paperclip. Confirm the icon, and whether it opens a file picker or a material picker.
4. Chat column has `overflow: hidden` and the message list has no `overflow` rule. A long thread will clip rather than scroll. Confirm the scroll container.
5. Sidebar width: the wrapper is 240px basis, the sidebar artboard is 260px. Confirm.
6. The "Step by step" chip, quick-check selection, and source-chip click have no drawn states. Confirm the expected behaviour.
7. The input label is visually hidden with `left: -9999px` and the parent is not positioned. Confirm the accessible label works, and whether the composer needs a visible label.
8. No focus styles: `input` has `outline: 0` with no replacement. Keyboard users will get no visible focus on the composer. Confirm.
9. The chat has no height constraint, so the lesson and chat columns share the row height. Confirm the page does not grow past 1000px in normal use (long lessons).
10. Button height is 46px here. The Quiz screen uses 52px and the Planner 44px. Confirm one web button size.
