/**
 * Theme tokens — dark, tokenized, brand-neutral.
 *
 * Brand: ArtRestOS logo kit v1 — Ink #23201A, Terracotta #BE4D2B, Terracotta
 * light (on dark) #E8875F, Cream #FAF6EE. `accent` is the single CTA/active
 * token; keep it in sync with tailwind.config.js.
 *
 * These constants mirror tailwind.config.js so non-className code (status bar,
 * navigator options, vector icons) can reference the same values. Prefer NativeWind
 * classNames in components; use this object where a raw color string is required.
 */
export const colors = {
  // Surfaces
  bg: '#1B1914',
  surface: '#23201A',
  surfaceAlt: '#2F2B23',
  border: '#3D382E',

  // Text
  text: '#FAF6EE',
  textMuted: '#B8B0A2',
  textFaint: '#7A7366',

  // Accent — SINGLE primary. ArtRestOS terracotta (light, for dark UI).
  accent: '#E8875F',
  accentText: '#23201A',
  accentMuted: '#E8875F33',
} as const;

export const radii = {
  md: 10,
  lg: 12,
  xl: 16,
  '2xl': 20,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
} as const;

/** Status bar is light-on-dark across the app. */
export const statusBarStyle = 'light' as const;

export type ThemeColors = typeof colors;
