import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge the custom theme scales in globals.css, so `text-h1` is a font size (not a colour) and
// `rounded-card` / `shadow-card` conflict with other radius / shadow classes.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['h1', 'h2', 'p', 'lbl'],
      radius: ['card', 'panel', 'tile', 'nav'],
      shadow: ['card', 'float', 'cta'],
    },
  },
});

/** Join class names, skipping falsy values. Later classes win over conflicting earlier ones (className overrides). */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return merge(parts.filter(Boolean).join(' '));
}
