# Mobile spec: Onboarding (design file 2 · Sign up, questions & paywall)

Source: `design/Onboarding.dc.html`. Canvas: page "mobile", artboard at x 0, y 1230, 2868x1110. No design note in `canvas.json` for this artboard (no `notes` field).

Artboards in this file (10): 05 Sign up, 06 Log in, 07 Question 1 School level, 08 Question 2 Subjects, 09 Question 3 Goals, 10 Paywall Free vs Pro.

Phone frame, screen chrome, tokens, `.h1`, `.h2`, `.p`, `.sm`, `.lbl`, `.card`, `.btn` and `.ib` are the same as `Main.md` (see that file for the full table). Differences specific to this file are listed below.

## Shared styles specific to this file

| Class | Spec |
|---|---|
| Body padding `.bd` | padding 62px 20px 34px (bottom 34, not 104; no tab bar here) |
| `.btn` | height 54, primary #3D1A9E, 700 16px. Paywall CTA identical |
| `.btn2` | height 52 (not 54), border 1.5px #E2D8FB, bg #fff, text #2B1270, 700 15px |
| `.chip` | height 40 (not 36), padding 0 16px, border 1.5px #E6DDFB, font 600 14px. `.on` = bg #3D1A9E, text #fff, border #3D1A9E |
| `.fld` | flex column, gap 6. Label 13px 700 #2B1270 |
| `.in` (text input) | height 52, radius 16, border 1.5px #E2D8FB, bg #fff, padding 0 16px, font 500 15px Plus Jakarta Sans, text #1F1147, width 100%, box-sizing border-box |
| `.or` divider | flex row, gap 12, 13px 600, text #6E6790. Pseudo-elements `::before`/`::after` are 1px #E2D8FB lines, flex 1 |
| `.prog` (progress bar) | flex row, gap 6, flex 1. Each segment height 6, radius 6, bg #E2D8FB, flex 1. `.d` = filled #3D1A9E |
| `.opt` (option card) | flex row, gap 14, bg #fff, border 1.5px #EEE7FF, radius 20, padding 14px 16px, font 600 15px, text #1F1147, text-align left, width 100%. `.sel`: border #3D1A9E, bg #F4EFFF, box-shadow 0 0 0 3px rgba(122,77,240,.15) |
| `.oi` (option icon tile) | 42x42, radius 14, bg #F1EBFF, icon #4A1FB8. Selected variant: bg #3D1A9E, icon #fff |
| `.rad` (radio) | 22x22 circle, border 2px #D2C5F5, margin-left auto. Selected `.rad.y`: border 7px #3D1A9E |
| `.chk` (checkbox) | 24x24, radius 8, bg #3D1A9E, icon #fff, margin-left auto. `.chk.n` (unchecked): bg #fff, border 2px #D2C5F5 |
| `.tr` (paywall table row) | grid columns 1.6fr 1fr 1fr, align center, padding 10px 0, border-top 1px #F0EAFF, 13px. Columns 2 and 3 centred |
| Link `a` | #4A1FB8, weight 700, no underline |

## 05 · Sign up

Purpose: create an account (Apple, Google or email).

| Order | Element | Spec |
|---|---|---|
| 1 | Top bar (`.sb`) | Back icon button (`.ib`, chevron-left icon, aria "Back") · Wordmark size 24 (hint 120x46) · 44px spacer |
| 2 | Heading block | `.h1` "Create your account"; `.p` "Free forever. Upgrade any time." margin-top 6 |
| 3 | Apple button | `.btn2` with Apple logo icon, label "Continue with Apple" |
| 4 | Google button | `.btn2` with circle-plus-style icon (see open questions), label "Continue with Google" |
| 5 | Divider | `.or` text "or with email" |
| 6 | Full name field | label "Full name", input value sample "Maya Reyes" |
| 7 | Email field | label "Email", sample "maya.reyes@university.edu" |
| 8 | Password field | label "Password", input type password, sample value (masked) |
| 9 | Primary button | `.btn` "Create account", margin-top 4 |
| 10 | Switch line | `.p` 13px centred: "Already have an account? " + link "Log in" |
| 11 | Legal line | `.sm` centred, margin 0: "By continuing you agree to our " + link "Terms" + " and " + link "Privacy Policy" + "." |

Interactions: Back goes to previous screen (Welcome 3 or Splash, not drawn). Apple and Google: OAuth (not specified). Create account: creates account, then Question 1 (assumed). Log in: Log in screen (06). Terms and Privacy: legal pages (not drawn).

Data: Supabase auth, see `apps/mobile/src/lib/supabase.ts`. Not a `@stoodley/core` query. `isSupabaseConfigured` may be false, so the screen must handle the unconfigured state (not drawn).

States: default with sample values filled in. No error, loading or validation states shown.

## 06 · Log in

| Order | Element | Spec |
|---|---|---|
| 1 | Mascot | size 120, centred, padding-top 24 |
| 2 | Heading | `.h1` centred "Welcome back!"; `.p` centred margin-top 6: "Your streak missed you. Let's keep it going." |
| 3 | Email field | label "Email", sample "maya.reyes@university.edu" |
| 4 | Password field | label "Password", type password |
| 5 | Forgot link | right aligned, 13px, link "Forgot password?" |
| 6 | Primary button | `.btn` "Log in" |
| 7 | Divider | `.or` text "or" |
| 8 | Social row | gap 12, two `.btn2`: "Apple" and "Google". Note: text only, no icons (differs from Sign up) |
| 9 | Spacer | flex 1 |
| 10 | Footer | `.p` 13px centred: "New to Stoodley? " + link "Create an account" |

Interactions: Forgot password opens reset flow (not drawn). Log in submits. Create an account goes to Sign up (05).

States: default only. No error state (wrong password) drawn.

## 07 · Question 1 of 3 · School level

Top row (`.r`): Back icon button · progress bar `.prog` (3 segments, first `.d`) · "1/3" (`.sm` 700).

| Element | Spec |
|---|---|
| Chat bubble row | align flex-end, gap 12. Mascot size 72 · card bubble padding 12px 14px, radius 18px 18px 18px 4px, font 600 14px. Copy: "Hi Maya! A few quick questions so I can build your plan." |
| Heading | `.h1` "Where are you studying?" |
| Options (flex column, gap 10) | see table |
| Spacer | flex 1 |
| CTA | `.btn` "Continue" |

Options:

| Label | Icon (inferred) | State |
|---|---|---|
| High school | school/building icon | default, radio empty |
| College / University | graduation-cap icon | selected: `.sel`, icon tile #3D1A9E/#fff, radio `.rad.y` |
| Graduate school | book icon | default |
| Professional certification | award/badge icon | default |
| Something else | info icon | default |

Interactions: Continue goes to Question 2 (08). Back goes to previous (Sign up or Log in, not drawn). Only one option selectable (radio semantics, inferred from radio styling).

Data: the chat bubble's "Maya" is the account's name. School level is an onboarding answer (see Open questions for where it is stored).

## 08 · Question 2 of 3 · Subjects

Top row: Back · progress 3 segments with first 2 `.d` · "2/3".

| Element | Spec |
|---|---|
| Heading | `.h1` "Which subjects are you taking?" |
| Sub | `.p` margin-top 6: "Pick all that apply. You can add courses later." |
| Search field (static, looks like input) | height 48, radius 999, bg #fff, border 1.5px #E2D8FB, padding 0 16px, text colour #6E6790, 14px. Magnifier icon, placeholder "Search subjects" |
| Chip list (`.wrap`, flex wrap, gap 8) | see table |
| Spacer | flex 1 |
| Count | `.sm` centred, margin 0, 600: "4 subjects selected" |
| CTA | `.btn` "Continue" |

Chips (height 40, border 1.5px #E6DDFB; selected `.on` = #3D1A9E bg, white text and border, with a 16px check icon):

| Label | State |
|---|---|
| Biology | selected |
| Calculus | selected |
| Chemistry | default |
| Physics | default |
| Psychology | selected |
| World History | selected |
| Economics | default |
| Computer Science | default |
| Statistics | default |
| Literature | default |
| Nursing | default |
| Spanish | default |
| Philosophy | default |
| Accounting | default |
| Law | default |
| Add another | dashed border, text #4A1FB8, plus icon |

Note: the count shows "4 subjects selected", which matches the 4 `.on` chips.

Interactions: tapping a chip toggles selection (inferred). "Add another" opens a free-text add (not drawn). Search filters the chip list (inferred). Continue goes to Question 3 (09).

## 09 · Question 3 of 3 · Goals

Top row: Back · progress 3 segments all `.d` · "3/3".

| Element | Spec |
|---|---|
| Heading | `.h1` "What are your goals?" |
| Sub | `.p`: "We'll tune your study plan around them." |
| Goal options (`.opt`, gap 10) | see table |
| Sub-heading | margin 6 0 0, 15px 800, #2B1270: "Daily study goal" |
| Segmented control | flex row, bg #EFE9FF, radius 999, padding 4, gap 4. Options: 15 min, 30 min (selected), 45 min, 1 hr. Each button flex 1, height 42, 700 14px. Selected: bg #3D1A9E, text #fff. Others: transparent bg, #5F5880 text |
| Spacer | flex 1 |
| CTA | `.btn` "Build my plan" |

Goal options (multi-select, checkbox `.chk` on the right):

| Label | Icon (inferred) | State |
|---|---|---|
| Ace my upcoming exams | target icon | selected (`.sel`, `.chk` checked) |
| Keep up with lectures | mic icon | selected |
| Understand tough topics | lightbulb icon | unselected, `.chk.n` |
| Build a daily study habit | flame icon | unselected |

Interactions: goal options toggle (checkbox semantics, inferred from `.chk` styling). Segmented control: single select. Build my plan: saves the goals and minutes, generates the plan, then goes to Paywall (10) or Home (assumed; not drawn).

Data: goals map to `goalSchema` in `packages/core/src/schemas.ts`. Daily minutes is a study setting (`lessonSettingsSchema` / profile). Confirm exact field names before wiring. `completeOnboarding` (queries) is the write step.

## 10 · Paywall · Free vs Pro

Background override: linear-gradient(180deg,#D9C8FF 0%,#EFE8FF 36%,#FFFFFF 100%). `.bd` gap 14.

| Order | Element | Spec |
|---|---|---|
| 1 | Top row (`.sb`) | 44px spacer · pill "STOODLEY PRO" (bg #F5B81C, text #2A0F5C, 12px 800, padding 6px 12px, radius 999) · Close icon button (`.ib`, X icon, aria "Close") |
| 2 | Hero (centred, gap 6) | Mascot size 92 · `.h1` "Study without limits" · `.p` "Unlimited uploads, podcasts and an always-on tutor." |
| 3 | Comparison card | `.card`, padding 6px 16px 4px |
| 4 | Table | `.tr` rows, see below |
| 5 | Plan cards (flex row, gap 10) | Yearly and Monthly, see below |
| 6 | CTA | `.btn` "Continue with Pro" |
| 7 | Footer links (`.sb`, centred, gap 18, 12px) | "Stay on Free" · "Restore" · "Terms" (all links) |

Comparison table (columns: feature, Free, Pro):

| Feature (header row blank) | Free (800, #2B1270) | Pro (800, #4A1FB8) |
|---|---|---|
| Courses | 2 | Unlimited (700) |
| Uploads / month | 5 | Unlimited |
| Flashcards & quizzes | Basic | Unlimited |
| AI Tutor chat | 10 / day | Unlimited |
| Podcasts & written tests | "—" (aria "Not included") | Included (700, #157A53) |
| Lecture recording | 30 min | Unlimited |

Plan cards:

| Card | Style | Copy |
|---|---|---|
| Yearly | flex 1, border 2.5px #3D1A9E, bg #F4EFFF, radius 20, padding 12px 14px, position relative. Badge "BEST VALUE" (absolute top -11, left 12, bg #3D1A9E, #fff, 11px 800, padding 3px 8px, radius 999) | "Yearly" 800 15px / "[YOUR PRICE] / year" (sm 600) |
| Monthly | flex 1, border 1.5px #E2D8FB, bg #fff, radius 20, padding 12px 14px | "Monthly" 800 15px / "[YOUR PRICE] / month" |

Yearly is the selected/highlighted plan (style only; selection state not shown as a separate state).

Interactions: Continue with Pro starts checkout (`startCheckout`). Stay on Free dismisses to Home on the Free plan (assumed). Restore restores purchases (store-level, not drawn). Terms opens terms. Close dismisses the paywall.

Data: entitlement via `getEntitlement`; plan limits via `listPlanLimits` / `plan.ts`; checkout via `startCheckout`; usage via `getUsage`. Free limits shown (2 courses, 5 uploads/month, 10 tutor chats/day, 30 min lecture) should be checked against `docs/product-logic.md` (Phase 3 wins on conflicts) and `listPlanLimits`. Not verified in this spec.

States: default, Yearly highlighted. No loading, purchase-pending, error, or already-Pro state shown.

## Open questions

1. Prices are placeholders: "[YOUR PRICE] / year" and "[YOUR PRICE] / month". Real price strings and currency handling are not defined.
2. Free-tier limit values (2 courses, 5 uploads, 10 tutor chats/day, 30 min lecture) need checking against `docs/product-logic.md` and `listPlanLimits`.
3. Sign-up social buttons: Sign up uses icons, Log in uses text-only Apple/Google buttons. Confirm which is intended.
4. Sign-up pre-filled values ("Maya Reyes", email, password) are sample data. Real screens should start empty.
5. No error, validation, loading or "account exists" states are drawn for sign-up, log-in or purchase.
6. Where onboarding answers are stored (school level, subjects, goals, daily minutes) is not stated. `completeOnboarding` and `goalSchema` are the candidates; subjects may create `Course` rows (`createCourse`) or be stored on profile. Decide before building.
7. Destination after Question 3 "Build my plan": Paywall or Home is not drawn. Also not drawn: whether the paywall is shown to Free users only and whether Skip exists on it.
8. "Stay on Free" destination not drawn.
9. Question 2 "Add another" custom subject flow not drawn.
10. Icon names are inferred from SVG paths (approx). The Google icon in sign-up is a plain circle with a line and is not a real Google logo; confirm the brand asset to use.
11. Paywall shows a Free/Pro table; the Yearly plan appears pre-selected. Confirm whether tapping the Monthly card switches selection (not drawn).
