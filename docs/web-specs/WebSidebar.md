# Web spec: WebSidebar (component)

Source: `design/WebSidebar.dc.html` (canvas: `design/canvas.json`, page "web", artboard "Component · Web sidebar" at x 3120, y 0, 260x1000). No design note exists for this artboard in `canvas.json`. The file is also imported by every web page (`WebDashboard`, `WebCourse`, `WebCreate`, `WebLibrary`, `WebNotes`) via `<dc-import name="WebSidebar" active="...">` inside a `.side` wrapper.

Components referenced: `Wordmark` (size 30, hint 150x56; spec lives in `docs/mobile-specs/Wordmark.md`), `Mascot` (size 76, hint 76x76, used inside the Pro card; spec in `docs/mobile-specs/Mascot.md`). Icons are inline SVG (no icon names declared in the file; names below are inferred from path shapes).

## Frame and layout

| Item | Value |
|---|---|
| Artboard | 260 x 1000 (`$preview` width 260, height 1000) |
| Host column (in the pages, `.side`) | `flex: 1 1 240px`, bg `#EFE8FF`, `border-right: 1px solid #E4DAFF` (set by the page, not by this component) |
| Component width | Not set. The `<nav>` has no width or max-width and fills its host. The artboard is 260 wide, the host basis is 240. See open questions |
| Height | Fills the host. `hint-size="100%,1000px"` on the import. Not `position: sticky` or `fixed` in the markup |
| Nav padding | 22px 16px |
| Nav gap (between sections) | 18px |
| Font | Plus Jakarta Sans, system-ui fallback. Text colour #1F1147 |
| Vertical sections | 1. Wordmark and Create button 2. Primary nav (6 items) 3. My courses list 4. Pro card 5. Account row |

## Shared chrome and tokens

| Role | Hex / value | In `@stoodley/tokens`? |
|---|---|---|
| Ink Violet (Create button, active text, avatar text, countdown numbers) | #3D1A9E | Yes, `brand.inkViolet` |
| Stoodley Purple | not used in this component | `brand.purple` (#8B45F5) |
| Tassel Gold (PRO label) | #F5B81C | Yes, `brand.gold` |
| Text ink (labels, item text) | #1F1147 | No (Main.md "body ink" h2) |
| Inactive nav text | #4A4468 | No |
| Section label (MY COURSES) | #6E6790 | No |
| Account subtitle, chevron | #5F5880 | No (Main.md label ink) |
| Active item bg | #FFFFFF | n/a |
| Avatar bg | #F1EBFF | No |
| Pro card bg | #3D1A9E | Yes (Ink Violet) |
| Pro card sub text | #D9CCFF | No |
| Create shadow | 0 8px 20px rgba(61,26,158,.25) | No |
| Course dots | #2560CC, #157A53, #B0306F, #B8452B | No. Per-course data (`courses.color`) |

Typography: all text Plus Jakarta Sans. Weights used: 800 (section label, countdown badge, PRO label, avatar initials), 700 (Create, nav items, Pro title, account name), 600 (course names, "University"), 500 not used here. Tokens say labels 700; this file uses 800 for labels (see open questions).

## Elements (top to bottom)

| # | Element | Spec |
|---|---|---|
| 1 | `<nav aria-label="Main">` | Padding 22px 16px, flex column, gap 18px, box-sizing border-box |
| 2 | Wordmark wrapper | Padding 0 6px. `Wordmark` size 30 |
| 3 | Create button (`<a href="WebCreate.dc.html">`) | Flex, centred, gap 8, height 48, radius 999, bg #3D1A9E, text #FFFFFF, 700 15px, no underline, shadow 0 8px 20px rgba(61,26,158,.25). Icon: plus, 20x20, stroke-width 2.4, round caps. Label "Create" |
| 4 | Primary nav group | Flex column, gap 4. Six anchors, each: flex, centred, gap 12, height 44, padding 0 12px, radius 14, no underline, 700 14px, icon 20x20 stroke-width 2 (round caps and joins) |
| 4a | Home (`WebDashboard.dc.html`) | Icon: house. Prop value `dashboard` |
| 4b | Courses (`WebCourse.dc.html`) | Icon: open book. Prop value `courses` |
| 4c | Library (`WebLibrary.dc.html`) | Icon: stacked layers. Prop value `library` |
| 4d | AI Tutor (`WebTutor.dc.html`) | Icon: speech bubble. Prop value `tutor` |
| 4e | Lectures (`WebLecture.dc.html`) | Icon: microphone. Prop value `lectures` |
| 4f | Planner & progress (`WebPlanner.dc.html`) | Icon: calendar. Prop value `planner` |
| 4g | Active item style | bg #FFFFFF, text #3D1A9E |
| 4h | Inactive item style | bg transparent, text #4A4468 |
| 5 | Course group | Flex column, gap 4 |
| 5a | Section label | "MY COURSES" (literal uppercase), 11px 800, letter-spacing .06em, #6E6790, padding 0 12px 4px |
| 5b | Course row (`<a href="WebCourse.dc.html">`) | Flex, centred, gap 10, height 38, padding 0 12px, radius 12, 600 14px, #1F1147, no underline |
| 5c | Course colour dot | 10x10, radius 4, bg = course colour |
| 5d | Course name | Flex 1 |
| 5e | Countdown | 11px 800 #3D1A9E, format "Nd" (e.g. "9d") |
| 5f | Rows, in order | Calculus I (#2560CC, 9d) · Biology 101 (#157A53, 13d) · Intro to Psychology (#B0306F, 16d) · World History (#B8452B, 18d) |
| 6 | Pro card | Div, bg #3D1A9E, radius 22, padding 16, flex column, gap 8, text #FFFFFF, relative, overflow hidden |
| 6a | Mascot | Absolute, right -14, bottom -14, size 76 |
| 6b | "STOODLEY PRO" | 11px 800, #F5B81C |
| 6c | "Unlimited uploads, podcasts & tutor" | 14px 700, line-height 1.35, max-width 140px |
| 6d | "Active until Jan 12, 2027" | 12px, #D9CCFF |
| 7 | Account row | Flex, centred, gap 10, padding 6px. Not an interactive element in the markup |
| 7a | Avatar | 38x38 circle, bg #F1EBFF, text #3D1A9E, 800 13px, initials "MR" |
| 7b | Name block | Flex 1. "Maya Reyes" 14px 700 #1F1147, line break, "University" 12px 600 #5F5880 |
| 7c | Chevron | Down chevron, 18x18, stroke #5F5880, stroke-width 2 |

## Hover, focus and active states in the CSS

- No `:hover` or `:focus` rules exist in this file. Nav anchors have inline colours, so the host page rule `a:hover { color: #2B1270 }` (set in each page's `<style>`) does not change them.
- Active item is set by the `active` prop only (`dashboard`, `courses`, `library`, `tutor`, `lectures`, `planner`; default `dashboard`). Active = white bg and #3D1A9E text. There is no pressed or focus-visible style.
- The Create button, course rows, Pro card and account row have no hover state drawn.

## Responsive and fixed elements

- Responsive by parent: the nav width follows its host column. The host wraps above the main column at narrow widths (see the Dashboard spec).
- Fixed: nav item height 44, course row height 38, Create height 48, Mascot 76, avatar 38, dot 10, chevron 18, icon sizes.
- Pro title is capped at `max-width: 140px` and will wrap inside it.

## States shown

- Active prop, six variants implied by the enum. Only `dashboard` (Dashboard, Create) and `courses`, `library` (other pages) appear in the pages.
- Pro account only. No free-plan, trial or expired state drawn.
- Course list populated (four items). No empty or zero-course state.

## Interactions

| From | Control | To |
|---|---|---|
| Any page | Create | `WebCreate.dc.html` |
| Any page | Home | `WebDashboard.dc.html` |
| Any page | Courses | `WebCourse.dc.html` |
| Any page | Library | `WebLibrary.dc.html` |
| Any page | AI Tutor | `WebTutor.dc.html` |
| Any page | Lectures | `WebLecture.dc.html` |
| Any page | Planner & progress | `WebPlanner.dc.html` |
| Any page | Course row (each) | `WebCourse.dc.html` (no course id in the link) |
| Any page | Account row chevron | Not drawn (no menu, no link) |

## Data

- Course rows: `listCourses` (`CourseOverview`: `name`, `color`, `next_exam_at`). Countdown "Nd" is derived from `next_exam_at` (the `course_overview` view has `next_exam_at`, `color`, `name`).
- Pro card: entitlement and subscription (`getEntitlement`, `listBillingSubscriptions`, `summarizeSubscription` in `packages/core/src/queries/billing.ts`). The "Active until" date is not in `profiles`.
- Account row: `getProfile` (`profiles.full_name`, avatar via `avatarSignedUrl` if an avatar exists). Initials are derived from the name.
- "University" subtitle: no matching field in `profiles` (the table has `study_level` and `subjects`, no school). See open questions.
- Nav and Create: static.

## Open questions

1. Active value for Create. `WebCreate.dc.html` passes `active="dashboard"`, so no nav item is marked as Create (Create is the button). Confirm that Create keeps Home active, or add a Create active state.
2. Nav label "Home" points to the page titled "Dashboard" in `canvas.json`. Confirm the label.
3. Account subtitle "University" has no source in `profiles`. Confirm whether it is the study level (`study_level`), a school field to add, or placeholder copy.
4. Pro card: only the Pro state is drawn. Confirm whether free users see an upgrade card in the same slot, and whether the "Active until" date is shown for monthly and annual plans alike.
5. Course rows link to `WebCourse.dc.html` without a course id. The real route needs `courseId`. Confirm the URL pattern.
6. Course row order and the "Nd" format. The four rows are ordered by days left (9, 13, 16, 18). Confirm the rule (soonest exam, or manual order) and whether the list is capped (`listCourses` has an `archived` filter; the web design does not show a full course list page).
7. Width: the artboard is 260 wide, but the host column basis is 240, and the component sets no width. Confirm the sidebar width token (240 or 260).
8. Scroll and sticky: the design does not say whether the sidebar stays visible when the main column scrolls. Confirm.
9. Narrow widths: no collapsed or drawer state is drawn. Confirm what happens below the flex-wrap threshold (sidebar stacks above content in the current CSS).
10. Account row: the chevron implies a menu (profile, settings, sign out). No menu is drawn. Confirm the destination.
11. Icons: names are inferred from SVG path shapes (house, book-open, layers, message-square, mic, calendar, plus, chevron-down). Confirm the icon set used by the app.
12. Labels use weight 800 here (section label, countdown, PRO) where the tokens say labels 700. Confirm which weight to use.
13. Inactive nav colour #4A4468 and course-row ink #1F1147 are not in `@stoodley/tokens`. Confirm whether to add web tokens.
