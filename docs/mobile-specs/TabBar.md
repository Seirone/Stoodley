# Component spec: TabBar

Source: `design/TabBar.dc.html`. Canvas: "Component · Tab bar", frame 390 x 88 at (320, 11070). No design notes for this artboard in `design/canvas.json`.

Used on Planner and Profile screens (PlannerProfile file, screens 40, 41, 42). Drawn there as absolute at the bottom of the screen.

## API

| Prop | Type | Default | Values | Notes |
|---|---|---|---|---|
| `active` | enum | `home` | `home`, `courses`, `library`, `profile` | Which tab is selected. The Create button has no active state. |

No other props in the design. The design has no badges, no per-tab counts, and no `onPress` in the file (navigation is handled by the app).

Recommended app props (not in the design, to be added when wiring up): `onTabPress(tab)`, `onCreatePress()`. Both are needed for the Create button and tabs.

## Layout

- Overall: width 390 (flex to screen width in the app), height 88 including the top padding. Use `boxSizing: border-box`.
- Background: #FFFFFF.
- Top border: 1px solid #EEE7FF.
- Row: `display: flex; align-items: flex-start; justify-content: space-around`.
- Padding: 10px top, 6px left and right, 0 bottom.
- Font family: Plus Jakarta Sans.
- Text colour default: #1E1838 (nav container). Per item colour overrides this.

Bottom inset: the design is 88 px with no home-indicator allowance. In the app, add the bottom safe-area inset below the 88 px row (see open questions).

## Items

Order (left to right): Home, Courses, [Create], Library, Profile.

| Item | Label | Icon (24 x 24, stroke 2, round caps and joins, fill none) | Width | Colour inactive | Colour active |
|---|---|---|---|---|---|
| Home | Home | house: path `M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z` | 64 | #6E6790 | #3D1A9E |
| Courses | Courses | open book: two paths, `M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z` and `M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5` | 64 | #6E6790 | #3D1A9E |
| Create | (none, aria-label "Create") | plus: `M12 5v14M5 12h14`, stroke 2.5 | 58 | n/a (always the same) | n/a |
| Library | Library | layers: three paths (diamond stack) | 64 | #6E6790 | #3D1A9E |
| Profile | Profile | user: `M20 21a8 8 0 0 0-16 0` and circle cx 12 cy 9 r 4 | 64 | #6E6790 | #3D1A9E |

Tab item (`button`):
- Width 64, no border, transparent background.
- Column, centred, gap 4.
- Padding 4px top and bottom.
- Label: font 600 11px Plus Jakarta Sans.
- Icon: 24 x 24.

## Create button (centre)

- Size 58 x 58, radius 999 (circle).
- `margin-top: -20px`: it overlaps above the bar.
- Border 4px solid #FFFFFF (creates a ring against the screen).
- Background #3D1A9E (Ink Violet).
- Icon: plus, 26 x 26, stroke 2.5, colour #FFFFFF.
- Shadow: `0 6px 16px rgba(61,26,158,.35)`.
- Padding 0.
- aria-label "Create".
- It has no active state. Its colour does not change with `active`.

## States

- `active` changes only the colour of the four tab items (#3D1A9E for the active tab, #6E6790 for the rest). The icon and label change colour with the same value.
- Not designed: pressed (ripple or opacity), focus ring, disabled, badge (unread count), tab with notification dot, label hidden on small text scale.

## Interactions

- Tap Home, Courses, Library, Profile: switch tab (route to that tab root).
- Tap Create: open the create entry point (not designed; see open questions).

## Data

No data. The Tab Bar is presentational. Counts or badges, if added later, come from the screen's data (for example `getDashboard` or notifications).

## Implementation notes

- In Expo Router, prefer the platform tabs navigator or a custom `tabBar` on `Tabs`. Check the versioned expo-router docs for SDK 58 before implementing (AGENTS.md note). The Create button is not a route. It needs an action (modal or sheet) and cannot be a standard tab screen unless the navigator supports a centre action.
- Icons: use the same line-icon set as the rest of the app. The paths above are Feather-style. Confirm the icon library before coding.
- Font: Plus Jakarta Sans 600 at 11px. Make sure the weight is loaded (see Wordmark spec for font notes).

## Open questions

1. Planner and Progress are not tabs. Planner screen shows Home active, Progress shows Profile active. Decide the navigation structure.
2. Create button behaviour is not designed: a sheet, a modal, or a route. The "Create" action set (what to create) is not in this file.
3. Bottom safe area: the 88 px bar may need extra padding on devices with a home indicator. Confirm whether the 88 px includes the inset.
4. Pressed, focus, disabled and badge states are not designed.
5. Icon for Library is three stacked layers. Confirm it reads as "Library" (vs. "Layers" or "Study sets") with the team.
6. Label text is 11px. Confirm accessibility text scaling behaviour (labels may need to wrap or hide).
7. Tab order: Create is in the middle. Confirm it sits between Courses and Library, as drawn, and not at the far left or right.
