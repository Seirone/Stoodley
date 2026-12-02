# Component spec: Mascot

Source: `design/Mascot.dc.html`. Canvas: "Component · Mascot", frame 240 x 240 at (0, 11070). No design notes for this artboard in `design/canvas.json`.

## Purpose

The Stoodley mascot: a purple, round-eyed creature in a graduation cap with a gold tassel and a small pink mouth. Used as the brand character across the app.

## API

| Prop | Type | Default | Range | Notes |
|---|---|---|---|---|
| `size` | number (px) | 240 | min 16, max 600 | Width and height of the square box. The mascot is square. |

No other props. There are no variants, moods, or pose options. The artwork is one fixed illustration. No `state`, no `tone`.

Usage in the design (for reference): sizes 26, 28, 36, 54, 64, 70, 124 in the mobile screens, and inside the Wordmark at `round(size * 1.45)`.

## Rendering

- Outer box: `width: size px; height: size px; display: flex; flex: none`.
- Inner: SVG with `viewBox="0 -6 160 160"`, width and height 100%. Use `preserveAspectRatio` default. The -6 top offset keeps the cap inside the box.
- Accessibility: `role="img"`, label "Stoodley mascot". In the app, mark decorative uses as hidden from accessibility when the adjacent text already says it.
- Build as react-native-svg (or an SVG asset). The design uses SVG path and shape commands. Confirm react-native-svg is a dependency before using it. It is not verified in this spec.

## Drawing order and values (SVG units, viewBox 0 -6 160 160)

Shapes are listed back to front. Stroke colour for all outlines is #2A0F5C.

| # | Element | Geometry | Fill | Stroke | Other |
|---|---|---|---|---|---|
| 1 | Cheek (left) | ellipse cx 34 cy 126 rx 12 ry 6 | #F59BC4 | none | opacity .75 |
| 2 | Cheek (right) | ellipse cx 126 cy 126 rx 12 ry 6 | #F59BC4 | none | opacity .75 |
| 3 | Mouth | path `M60 118 Q80 146 100 118 Q80 124 60 118 Z` | #E5508F | #2A0F5C, 4 | round join |
| 4 | Tongue | path `M70 131 Q80 137 90 131` | none | #FF9CC6, 3 | round cap |
| 5 | Nose or bow | rect x 74 y 80 w 12 h 8 rx 3 | #7A3FF0 | #2A0F5C, 3 | |
| 6 | Body (left eye outer) | circle cx 48 cy 86 r 31 | #8B45F5 | #2A0F5C, 4 | |
| 7 | Body (right eye outer) | circle cx 112 cy 86 r 31 | #8B45F5 | #2A0F5C, 4 | |
| 8 | Eye white (left) | circle cx 48 cy 86 r 21 | #F1ECFF | #2A0F5C, 3 | |
| 9 | Eye white (right) | circle cx 112 cy 86 r 21 | #F1ECFF | #2A0F5C, 3 | |
| 10 | Pupil (left) | circle cx 53 cy 90 r 11.5 | #2A0F5C | none | |
| 11 | Pupil (right) | circle cx 107 cy 90 r 11.5 | #2A0F5C | none | |
| 12 | Highlight (left, large) | circle cx 57 cy 85 r 4.2 | #FFFFFF | none | |
| 13 | Highlight (right, large) | circle cx 111 cy 85 r 4.2 | #FFFFFF | none | |
| 14 | Highlight (left, small) | circle cx 49 cy 95 r 1.8 | #FFFFFF | none | |
| 15 | Highlight (right, small) | circle cx 103 cy 95 r 1.8 | #FFFFFF | none | |
| 16 | Cap band | path `M56 50 Q84 66 120 46 L118 60 Q86 76 60 62 Z` | #5A2FCF | #2A0F5C, 4 | round join |
| 17 | Cap board (mortarboard) | polygon points "34,40 98,10 150,24 88,58" | #6A3BE0 | #2A0F5C, 4 | round join |
| 18 | Cap highlight | path `M60 34 L98 17` | none | #9C7BFF, 3 | round cap |
| 19 | Tassel cord | path `M94 32 Q56 26 40 50 L38 64` | none | #F5B81C, 4.5 | round cap |
| 20 | Tassel knob | circle cx 94 cy 32 r 5.5 | #F5B81C | #2A0F5C, 2.5 | |
| 21 | Tassel end | path `M31 62 L45 62 L48 84 L28 84 Z` | #F5B81C | #2A0F5C, 3 | round join |
| 22 | Tassel strands | path `M35 68 L34 82 M41 68 L42 82` | none | #C98A00, 2 | round cap |

Key colours for tokens: body purple #8B45F5 (brand Stoodley Purple), cap #6A3BE0 and #5A2FCF, tassel gold #F5B81C (brand Tassel Gold), outline #2A0F5C. Check these against `packages/tokens/src/index.ts`. The token file's "purple" is #8B45F5 and "gold" is #F5B81C. #2A0F5C, #6A3BE0, #5A2FCF and the pinks are not named in the token list I checked. Confirm before naming them.

## States

- One static artwork. No loading, empty, or error state.
- No animation in the design. Any blink or bob is new work and needs a design decision.

## Dos and don'ts for implementation

- Keep the viewBox and offsets exactly. The cap and tassel rely on the -6 top offset.
- Keep stroke widths in SVG units. They scale with `size`, which is the intended look.
- Do not add a background circle. The Wordmark and profile screens place the mascot on their own surfaces.

## Open questions

1. No variants (for example happy, thinking, celebrating, sad). Screens such as "I'm stuck" and "Help" would benefit from them. Confirm whether variants are wanted.
2. No animation spec. Confirm if the mascot should animate on the Tutor or Podcast screens.
3. Default size 240 is only used on the canvas. Confirm the app does not need a default of 240.
4. Stroke widths are in SVG units. At 16 px the 3 to 4 unit outlines become about 0.3 to 0.4 px. Confirm a minimum size (suggest the smallest used size is 26 px) or a simplified version for very small sizes.
5. Accessibility: confirm whether the mascot should be announced (for example "Stoodley mascot") or hidden when the adjacent text is already present.
