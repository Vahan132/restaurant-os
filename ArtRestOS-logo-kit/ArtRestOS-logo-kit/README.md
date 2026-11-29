# ArtRestOS — logo kit v1 (Cloche A)

All wordmarks are converted to outlines, so the SVGs render the same everywhere with no fonts installed.

## Folders
- `svg/` — vector logos (use these in web/app code). Transparent background.
- `png/` — high-res transparent PNGs of the same files.
- `app-icons/` — 1024 px sources for iOS/Android/Expo.
- `web/` — favicon + PWA icons + `site.webmanifest`.

Variants: *(none)* = for light backgrounds · `-dark` = for ink/dark backgrounds · `-black` / `-white` = single colour (receipts, stamps, embossing) · `mark-cream` = for terracotta backgrounds.

## Colours
| Name | Hex |
|---|---|
| Terracotta (primary) | `#BE4D2B` |
| Terracotta light (on dark) | `#E8875F` |
| Ink | `#23201A` |
| Cream | `#FAF6EE` |
| Sage | `#7D8B6A` |

Type: Fraunces (display), Hanken Grotesk (UI).

## Web `<head>`
```html
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#BE4D2B">
```
Copy everything in `web/` to your public root (Next.js: `public/`).

## Expo `app.json`
```json
{
  "expo": {
    "icon": "./assets/app-icon-terracotta-1024.png",
    "android": {
      "adaptiveIcon": {
        "foregroundImage": "./assets/adaptive-foreground-terracotta-1024.png",
        "backgroundColor": "#BE4D2B"
      }
    },
    "splash": { "image": "./assets/splash-icon-1024.png", "backgroundColor": "#BE4D2B", "resizeMode": "contain" }
  }
}
```
For staff apps (KDS, admin, POS) use the `-dark` icons with `backgroundColor` `#23201A`.

## Rules
- Clear space: the knob's diameter on every side.
- Minimum size: mark 24 px; horizontal logo 120 px wide. Below 32 px use `favicon.svg`.
- Don't recolour the dome and base in two different accents, stretch, or add effects.
