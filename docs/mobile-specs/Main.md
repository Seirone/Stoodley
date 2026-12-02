# Mobile spec: Main (design file 1 · Brand, splash & welcome)

Source: `design/Main.dc.html` (canvas: `design/canvas.json`, page "mobile", artboard at x 0, y 0, 2402x1110). No design note exists for this artboard in `canvas.json` (the artboard entry has no `notes` field).

Components referenced (specs live in their own files, not here): `Wordmark` (sizes used in this file: 62, 66, 30), `Mascot` (sizes used: 64, 128, 62, 38, 140, 96, 78), `TabBar` (not used on this file).

## Shared screen chrome (all 390x844 phone frames in this file)

| Element | Value |
|---|---|
| Phone device frame (`.ph`) | 410x864, padding 10, radius 60, bg #D7C9FB, inset shadow 0 0 0 2px #EDE6FF, outer shadow 0 30px 60px rgba(74,31,184,.18) |
| Screen (`.sc`) | 390x844, radius 50, overflow hidden, default bg linear-gradient(180deg,#ECE3FF 0%,#F8F5FF 34%,#FFFFFF 100%) |
| Dynamic island (`.isl`) | 120x34, top 11, left 135, radius 20, bg #120A2E, z-index 9 |
| Body padding (`.bd`) | absolute fill, padding 62px 20px 104px (welcome 1 and 2 override bottom to 34px), column flex, gap 16px, overflow hidden |

Design-level tokens found in the file (not yet in `@stoodley/tokens`; check against `packages/tokens/src/index.ts` before reuse):

| Role | Hex |
|---|---|
| Stoodley Purple (brand) | #8B45F5 |
| Ink Violet (primary button, active dot) | #3D1A9E |
| Outline (logo ink) | #2A0F5C |
| Lavender (surface) | #EDE4FF, border #DCCFFB |
| Tassel Gold (accent) | #F5B81C |
| Smile Pink (accent) | #E5508F |
| Heading ink | #2B1270 |
| Body ink | #1F1147 (h2), #5F5880 (body, sm, labels), #4A3A80 (splash tagline) |
| Card border | #EEE7FF |
| Secondary button border | #E2D8FB (btn2 border is 1.5px #E2D8FB, chips use #E6DDFB) |
| Arrow circle | #7A4DF0 |
| Inactive dot | #D5C8F7 |
| Link colour | #4A1FB8, hover #2B1270 |
| Sparkle (splash) | #F5B81C fill, stroke #2A0F5C 1.2; two sparkles use #A57BFF fill |

Typography (Plus Jakarta Sans unless noted; Google Fonts URL in file: Baloo 2 800; Plus Jakarta Sans 500/600/700/800):

| Class | Spec |
|---|---|
| `.h1` | 800 28px / 1.15, letter-spacing -0.025em, #2B1270 (some screens override size to 32px) |
| `.h2` | 700 17px / 1.3, #1F1147 |
| `.p` | 14px / 1.5, #5F5880 (some overrides to 15px) |
| `.sm` | 12px, #5F5880 |
| `.lbl` | 12px 700, uppercase, letter-spacing .06em, #5F5880 |
| Brand Baloo sample | Baloo 2 800 30px / 1, #8B45F5 (brand sheet only) |
| Brand UI sample | Plus Jakarta Sans 800 22px / 1.2, #2B1270 (brand sheet only) |

Shared components within the file:

| Component | Spec |
|---|---|
| `.btn` primary | height 54, width 100%, radius 999, bg #3D1A9E, text #fff, font 700 16px Plus Jakarta Sans, flex centred, gap 10, padding 0 6px |
| `.btn2` secondary | height 54, radius 999, border 1.5px solid #E2D8FB, bg #fff, text #2B1270, font 700 16px |
| `.chip` | inline-flex, height 36, padding 0 14px, radius 999, bg #fff, border 1px #E6DDFB, font 600 13px, text #2B1270, nowrap |
| `.card` | bg #fff, border 1px #EEE7FF, radius 24, padding 16, shadow 0 8px 24px rgba(74,31,184,.06) |
| `.ib` icon button | 44x44, radius 999, border 1px #EEE7FF, bg #fff, icon colour #2B1270 |
| `.arr` arrow | 42x42 circle, bg #7A4DF0, white chevron-right icon |
| Dots (`.dot`) | 8x8, radius 8, bg #D5C8F7; active `.dot.act` 24x8, bg #3D1A9E |
| `.fl` floating tag | absolute, inline-flex, gap 8, bg #fff, border 1px #EEE7FF, radius 999, padding 8px 14px 8px 8px, 13px 700 #2B1270, shadow 0 10px 24px rgba(74,31,184,.12). Holds a 30x30 circular coloured icon bubble (`.ft`) |
| Icons (`.i`) | 20x20 SVG, fill none, stroke currentColor, stroke-width 2, round caps and joins. Icon names are not declared in the HTML; see open questions |

## Screen 00 · Brand & app icon (not a phone screen)

Purpose: brand sheet (logo, app icon sizes, colour, type). Not a runtime screen. Spec it as a Storybook-style reference, not a mobile route.

Layout top to bottom, column 410 wide, radius 44, bg #F6F1FF, border 2px #FFFFFF, padding 32, gap 26:
1. Wordmark centred, padding-top 8, size 62 (hint 300x110).
2. Icon row (centred, align flex-end, gap 20):
   - 150x150 tile, radius 36, bg linear-gradient(160deg,#F3ECFF,#CDB6FF), shadow 0 14px 30px rgba(74,31,184,.25) + inset 0 0 0 2px rgba(255,255,255,.7), Mascot size 128. Caption "iOS / Android" (`.sm`).
   - 72x72 tile, radius 18, same gradient, Mascot 62. Caption "72".
   - 44x44 tile, radius 12, same gradient, Mascot 38. Caption "44".
3. Colour section, label "Colour" (`.lbl`), 3-column grid, gap 10. Swatch height 52, radius 16, label 12px 700, hex 12px `.sm`:

| Name | Hex | Notes |
|---|---|---|
| Stoodley Purple | #8B45F5 | |
| Ink Violet | #3D1A9E | |
| Outline | #2A0F5C | |
| Lavender | #EDE4FF | 1px border #DCCFFB |
| Tassel Gold | #F5B81C | |
| Smile Pink | #E5508F | |

4. Type section, label "Type":
   - "Baloo 2 · logo & fun", Baloo 2 800 30px/1, #8B45F5.
   - "Plus Jakarta Sans · UI", Plus Jakarta Sans 800 22px/1.2, #2B1270.
   - Paragraph (`.p`): "Headings 800, body 500, labels 700. Pill buttons, 24px cards, soft lavender glass."

Data: none. Interactions: none.

## Screen 01 · Splash (phone frame)

Purpose: first-launch splash with brand name and tagline.

Screen background override: linear-gradient(180deg,#F4EEFF 0%,#E4D6FF 100%) (replaces default).

| Element | Spec |
|---|---|
| Sparkles (SVG four-point star path) | (a) left 62, top 210, 26x26, fill #A57BFF; (b) right 52, top 250, 40x40, fill #F5B81C (class default), stroke #2A0F5C 1.2; (c) right 96, top 520, 22x22, fill #A57BFF. All absolute |
| Centre stack | absolute fill, flex column, centred both axes, gap 18 |
| Wordmark | size 66 (hint 320x120) |
| Tagline | "Study smarter, stress less." 17px 600, colour #4A3A80, margin 0 |
| Page dots | absolute, bottom 70, centred, gap 8. Three dots; first active (`.dot.act`) |

States: only one state shown (splash). Interactions: none drawn. Implied: auto-advance to welcome after splash (not specified).

## Screen 02 · Welcome 1 of 3 (phone frame)

Padding-bottom override 34px.

| Order | Element | Spec |
|---|---|---|
| 1 | Wordmark | centred, size 30 (hint 150x56) |
| 2 | Illustration panel | height 380, radius 32, background radial-gradient(circle at 50% 50%, #FFFFFF 0%, #EDE4FF 60%, #E2D3FF 100%), border 1px #FFFFFF, position relative |
| 2a | Mascot | absolute left 105, top 110, size 140 |
| 2b | Float tag "Lecture 12.pdf" | left 14, top 30. Icon bubble bg #FDE3EE, icon colour #B0306F, document icon (file-text) |
| 2c | Float tag "YouTube link" | right 14, top 76. Bubble bg #E1EBFD, colour #2560CC, video/play icon |
| 2d | Float tag "Lecture audio" | left 22, top 272. Bubble bg #DDF3EA, colour #157A53, microphone icon |
| 2e | Float tag "30 flashcards" | right 18, top 318. Tag bg #3D1A9E, text #fff, border #3D1A9E. Bubble bg #7A4DF0, sparkle icon (white) |
| 3 | Page dots | gap 6; dot 1 active |
| 4 | Headline (`.h1`, size 32) | "Drop in your notes," `<br>` "get a " + highlight "study kit". Highlight `.hl`: inline-block, bg #3D1A9E, text #fff, radius 14, padding 0 10px |
| 5 | Body (`.p`, 15px) | "Upload slides, PDFs, recordings or YouTube links. Stoodley turns them into flashcards, quizzes, notes and more." |
| 6 | Spacer | flex 1 |
| 7 | Button row | gap 12: "Skip" (`.btn2`, width 108) and "Next" (`.btn`, justify space-between, arrow circle left, label centred, 42px spacer right) |

Interactions: Skip goes to sign-up/onboarding (destination not drawn; assumed the Onboarding flow start). Next goes to Welcome 2 of 3.

## Screen 03 · Welcome 2 of 3 (phone frame)

Same header and illustration panel as Welcome 1, with the panel's content changed to a 2-column card grid.

Panel: height 380, radius 32, same radial gradient and white border, padding 22, box-sizing border-box, display grid, 2 columns (minmax(0,1fr)), gap 12.

Cards (`.card` overridden to padding 14, radius 20, flex column, gap 8):

| Card | Icon bubble (38x38, radius 999 via `.ft`) | Bubble bg / icon colour | Title (b, 14px) | Subtitle (`.sm`) |
|---|---|---|---|---|
| 1 | cards icon | #FDE3EE / #B0306F | Flashcards | Flip, mark, repeat |
| 2 | check-circle icon | #E1EBFD / #2560CC | Practice quiz | With explanations |
| 3 | headphones icon | #DDF3EA / #157A53 | AI podcast | Two hosts, your notes |
| 4 | message-square icon | #FFF0C7 / #8A5A00 | AI Tutor | Ask when stuck |

- Mascot absolute at right -6, bottom -10, size 96 (overlaps the grid corner).
- Page dots: dot 2 active.
- Headline (32px): "Every way to study," `<br>` highlight "built for you".
- Body (15px): "Flashcards, quizzes, written tests, podcasts and a tutor that knows your course material."
- Buttons: Skip (108 wide) and Next, same as Welcome 1.

Note: the card's title uses `<b>` at 14px; the card text colour inherits #2B1270 / #5F5880 for subtitle.

## Screen 04 · Welcome 3 of 3 (phone frame)

Panel: height 380, radius 32, same gradient, padding 22, flex column, gap 12.

| Element | Spec |
|---|---|
| Countdown card | radius 22, bg #3D1A9E, border #3D1A9E, text #fff, flex row space-between. Left column: "BIOLOGY 101 · FINAL" (12px 700, #D9CCFF); "13 days" (Plus Jakarta Sans 800 34px/1.1); "Mon, Dec 14 · 9:00 AM" (13px, #D9CCFF). Right: Mascot size 78 |
| Today's plan card | `.card` radius 22, flex column, gap 10. Header row: "Today's plan" (b 14px) and right "3 of 4 done" (`.sm`). Three rows (see below) |
| Streak row | centred, gap 8, weight 800, #2B1270. Flame icon 22x22, colour #F59E0B, then "12-day study streak" |

Today's plan rows (gap 10, icon 22x22 check/box, 13px text):

| Row | State | Icon spec | Text spec |
|---|---|---|---|
| Flashcards · Glycolysis | done | filled #3D1A9E circle with white check | 13px, #5F5880, line-through |
| Quiz · Derivatives | done | filled circle with white check | 13px, #5F5880, line-through |
| Written test · Krebs cycle | pending | empty 2px border #C9B8F5 circle | 13px 600, not struck |

Page dots: dot 3 active.
Headline (32px): "Count down to exams," `<br>` highlight "never cram".
Body (15px): "Set your exam dates and get a daily plan that keeps you on track, plus streaks to keep you going."
Button: "Get started" (`.btn`, full width, no Skip). Destination not drawn.

Data mapping (illustrative sample, not live data): exam = `Exam` (`listExams`, `getDashboard`); daily plan = `getStudyPlan` / `getPlannerDay` (plan items done or pending); streak = `getProgress` (or `getDashboard`). These are the closest matches in `@stoodley/core/queries`; confirm which field carries streak.

## Interactions summary

| From | Control | To |
|---|---|---|
| Splash | (none drawn, timed) | Welcome 1 (assumed) |
| Welcome 1 | Skip | Onboarding start (assumed, see `Onboarding.md`) |
| Welcome 1 | Next | Welcome 2 |
| Welcome 2 | Skip | Onboarding start (assumed) |
| Welcome 2 | Next | Welcome 3 |
| Welcome 3 | Get started | Sign-up or home (destination not drawn) |

## States shown

- Splash: default only.
- Welcome 1-3: default only; no empty or loading states.
- Welcome 3: plan rows in done and pending states.

## Open questions

1. Splash duration and whether it auto-advances or is tap-through is not drawn.
2. Skip destination and whether Skip and Next share the same route is not specified.
3. Icon names: the SVG paths are inline without names. Names used above (file-text, video, microphone, sparkle, cards, check-circle, headphones, message-square, flame, arrow-right) are inferred from path shapes, approx.
4. Brand sheet colours and Baloo 2 usage: confirm whether these tokens belong in `@stoodley/tokens`. Tokens package currently not checked in this spec.
5. The "Today's plan" and streak values on Welcome 3 are sample data (Biology 101 Final, 12-day streak). No empty-plan state is shown.
6. Welcome slides have no shown state for error or offline.
