# Component spec: Wordmark

Source: `design/Wordmark.dc.html`. Canvas: "Component · Wordmark", frame 520 x 160 at (790, 11070). No design notes for this artboard in `design/canvas.json`.

## Purpose

The Stoodley logo: "St" + the mascot standing in for the "oo", then "dley", in Baloo 2 ExtraBold with a dark outline. The mascot is sized relative to the text.

## API

| Prop | Type | Default | Range | Notes |
|---|---|---|---|---|
| `size` | number (px) | 96 | min 16, max 300 | Font size in px. Everything else scales from this value. |

Preview size on the canvas is 520 x 160. The size used in the actual app is not stated in the design.

No variants (no light/dark, no mono). The colours are fixed.

## Structure

Inline row, `display: inline-flex; align-items: center`.

1. Span "St" (aria-hidden).
2. Mascot wrapper (aria-hidden), flex, with a negative margin (see below). Contains `Mascot` at size `ms`.
3. Span "dley" (aria-hidden).

Container has `role="img"` and `aria-label="Stoodley"`. In the app, use one accessible label "Stoodley" on the whole row, and hide the parts.

## Derived values (from `renderVals` in the file)

With `s = size` (round values to whole px where the design rounds):

| Value | Formula | Example at s = 96 |
|---|---|---|
| Font size | `s` px | 96 px |
| Line height | 1 | 96 px |
| Mascot size `ms` | `round(s * 1.45)` | 139 px |
| Text stroke width | `max(1, round(s / 32))` | 3 px |
| Mascot margin | top `-round(s * 0.32)`, left and right `-round(s * 0.06)`, bottom 0 | top -31 px, left and right -6 px |
| Wrapper padding | top `round(s * 0.3)`, left and right 0, bottom 0 | top 29 px |

The negative top margin on the mascot pulls it up into the cap height of the letters. The negative left and right margins tuck it between "St" and "dley".

Sizes below use the same formulas. Compute in code, not by hand.

## Text styling

| Property | Value |
|---|---|
| Font family | Baloo 2 (fallback system-ui, sans-serif) |
| Weight | 800 (ExtraBold) |
| Colour (fill) | #8B45F5 (Stoodley Purple) |
| Outline | #2A0F5C, width `max(1, round(s/32))` px, outside the glyph |
| Letter spacing | -0.01em |

The HTML uses `-webkit-text-stroke`. React Native `Text` has no stroke property. See implementation notes.

Font loading: the design loads Baloo 2 at weight 800 only from Google Fonts. In the app, load Baloo 2 ExtraBold through `expo-font` (or the Expo Google Fonts package). Confirm the font is in the app's font list, because the tokens name Baloo 2 as the display font.

## States

- Single static logo. No loading or error states.
- No pressed or link state in the design. If the wordmark is tappable (for example on the splash, or to go home), that is a new behaviour and needs a spec.

## Implementation notes

- The text outline is the main risk. `Text` in React Native has no stroke. Options to check:
  1. Render the wordmark as an SVG (react-native-svg `<Text>` or path outlines) with stroke and fill. Convert text to paths for consistent results.
  2. Stack two `Text` layers: a stroked layer behind (offset in 8 directions by the stroke width) and the fill layer on top. This approximates the outline but gives rounded artefacts at large sizes.
  3. Export the logo as an SVG or PNG asset at the sizes needed, if the logo is fixed.
  Choose one with the team. Option 1 or 3 is the most faithful.
- The mascot inside the logo is the `Mascot` component (see `docs/mobile-specs/Mascot.md`) at `round(size * 1.45)`.
- Padding and negative margins are layout details. Recreate them with explicit styles, not with a fixed frame.

## Open questions

1. Outline method: confirm whether the logo is a fixed asset (SVG or PNG) or live text. Live text needs the stroke option decided (see implementation notes).
2. Sizes used in the app are not stated. Confirm the common sizes (for example splash, header, and small in-app use).
3. Mascot inside the wordmark: confirm this is the same mascot as the standalone component, with no pose change.
4. Dark mode: no dark variant is defined. Confirm whether the outline (#2A0F5C) and fill (#8B45F5) work on dark backgrounds.
5. Accessibility label: confirm "Stoodley" is the only announcement.
6. Baloo 2 is only loaded at weight 800 in the design. Confirm no other weights are needed for the wordmark (for example in headers).
