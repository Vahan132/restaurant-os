/** @type {import('tailwindcss').Config} */
// Design tokens (dark-first, brand-neutral). Keep in sync with src/theme/theme.ts.
//
// Brand: ArtRestOS logo kit v1. `accent` (terracotta light) is the single primary
// used for CTAs and active states. See src/theme/theme.ts.
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Surfaces
        bg: '#1B1914', // app background — near-black, slightly warm
        surface: '#23201A', // cards — one step lighter
        surfaceAlt: '#2F2B23', // inputs / bottom sheets
        border: '#3D382E', // subtle hairline

        // Text
        text: '#FAF6EE',
        textMuted: '#B8B0A2',
        textFaint: '#7A7366',

        // Accent — SINGLE coral/salmon primary. ArtRestOS terracotta (light, for dark UI).
        accent: '#E8875F',
        accentText: '#23201A', // on-accent foreground (dark text on coral)
        accentMuted: '#E8875F33', // 20% — outline/active-tint variant
      },
      borderRadius: {
        xl: '16px',
        '2xl': '20px',
      },
    },
  },
  plugins: [],
};
