import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // NAV-2: ArtRestOS terracotta (logo) replaces the old teal.
        brand: {
          DEFAULT: '#BE4D2B',
          fg: '#ffffff',
          dark: '#9E3D20',
          soft: '#F8E6DE',
        },
        ink: {
          DEFAULT: '#23201A',
          muted: '#6B6257',
          faint: '#978D80',
        },
        canvas: '#F6F3EF',
        line: {
          DEFAULT: '#E5DED4',
          strong: '#CFC6BA',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'var(--font-armenian)', 'system-ui', 'sans-serif'],
        display: ['var(--font-archivo)', 'var(--font-armenian)', 'Arial', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        pop: '0 1px 2px rgba(35,32,26,.06), 0 18px 40px -16px rgba(35,32,26,.3)',
      },
    },
  },
  plugins: [],
};

export default config;
