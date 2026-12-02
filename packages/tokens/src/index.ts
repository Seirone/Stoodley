/**
 * Stoodley design tokens, taken from the design file "1 · Brand, splash & welcome".
 * Shared by the Expo app and the Next.js app so both stay on-brand.
 */

export const brand = {
  purple: '#8B45F5', // Stoodley Purple – primary actions, links
  inkViolet: '#3D1A9E', // Ink Violet – headings on light backgrounds
  outline: '#2A0F5C', // Outline – logo stroke, darkest text
  lavender: '#EDE4FF', // Lavender – soft surfaces
  lavenderBorder: '#DCCFFB',
  gold: '#F5B81C', // Tassel Gold – streaks, rewards
  pink: '#E5508F', // Smile Pink – highlights, badges
} as const;

/** Splash/hero background gradient (top → bottom). */
export const splashGradient = ['#F4EEFF', '#E4D6FF'] as const;

export const fonts = {
  /** Logo and playful headings. Weight 800. */
  display: 'Baloo 2',
  /** All UI text. Headings 800, body 500, labels 700. */
  ui: 'Plus Jakarta Sans',
} as const;

export const fontWeights = { body: '500', label: '700', heading: '800' } as const;

export const radius = { card: 24, pill: 999, md: 16, sm: 10 } as const;

// Half steps (xxs, s6, s10, s14) are used throughout the designs; those keys are named by pixel value.
export const spacing = { xxs: 2, xs: 4, s6: 6, sm: 8, s10: 10, md: 12, s14: 14, lg: 16, xl: 24, xxl: 32 } as const;
