import localFont from "next/font/local";

/*
 * Fonts are self-hosted (src/assets/fonts, SIL Open Font License) instead of
 * next/font/google: the Google loader downloads at BUILD time and broke CI
 * ("Cannot read properties of null (reading '1')" in next/font's Google loader).
 * Local files make the Docker build offline-safe and identical every time.
 * Source: @fontsource-variable/fraunces + @fontsource-variable/hanken-grotesk (latin).
 */

/**
 * Display face — Fraunces (variable: weight + optical size).
 * A warm, characterful "old-style" serif used only for headings + hero type.
 */
export const fontDisplay = localFont({
  src: [
    { path: "../assets/fonts/fraunces-latin-opsz-wght.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  variable: "--font-display",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

/**
 * Body / UI face — Hanken Grotesk (variable weight).
 * A clean, slightly humanist sans for body copy, navigation and UI.
 */
export const fontSans = localFont({
  src: [
    { path: "../assets/fonts/hanken-grotesk-latin-wght.woff2", weight: "100 900", style: "normal" },
  ],
  display: "swap",
  variable: "--font-sans",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Arial", "sans-serif"],
});
