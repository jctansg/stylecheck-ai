# StyleCheck AI

Upload a full-body photo and get an honest AI read on your outfit — colour harmony, fit, occasion match and overall coherence, with a scored report, a wardrobe that learns your style, and side-by-side comparison of two looks.

**Live:** https://jctansg.github.io/stylecheck-ai/

## Features
- Scored outfit report: overall rating, occasion match, what works, prioritised improvements, colour palette, fit and coherence notes, spotted garments and alternatives
- Compare two outfit photos for an occasion and get a winner with reasoning, per-option scores and a swap tip
- Wardrobe: save looks you like and the app learns your colours, fits and vibes, feeding them into future feedback
- Six occasions — casual, business, date, formal, interview, or your own "Other" — plus an optional live weather check via geolocation and Open-Meteo
- Photo overlays for garments, palette and score badges; dark/light theme; installable PWA
- BYOK settings panel: any OpenAI-compatible `/chat/completions` vision endpoint
- Twelve UI languages (Arabic is RTL)

## Languages
English, 中文, हिन्दी, Español, Français, Bahasa Indonesia, Português, Русский, العربية, 日本語, 한국어, Tiếng Việt — pick a language in the topbar.

## How it works
- Runs entirely in the browser; no backend of its own
- Bring your own key: point it at any OpenAI-compatible `/chat/completions` vision endpoint — the API key stays in localStorage (`stylecheck-ai`) and requests go straight from your browser to your endpoint
- Photos are resized on-device and sent to your configured endpoint only when you analyse; nothing is stored on any server
- Reports are parsed from the model's JSON reply and rendered as meters, badges and ranked comparisons


## Requirements
- Node.js `>=22.23.4`
- npm

## Commands
Run these from the project root:

```sh
npm install
npm run dev       # local dev server at localhost:4321/stylecheck-ai/
npm run build     # production build into dist/
npm run preview   # preview dist/ locally
npm run astro ... # run Astro CLI commands
```

The deployable site is the `dist/` directory. It is deployed at `https://jctansg.github.io/stylecheck-ai/`, so `astro.config.mjs` sets `site` and `base`.

## Languages
English lives at `/`; the other 11 languages get their own routes (`/zh/`, `/hi/`, `/es/`, `/fr/`, `/id/`, `/pt/`, `/ru/`, `/ar/`, `/ja/`, `/ko/`, `/vi/`). `vn` is the internal code; it maps to the ISO `vi` prefix. Pick a language in the topbar to switch.

## AI configuration (BYOK)
- OpenAI-compatible chat-completions endpoint; enter base URL, API key and model in AI settings
- Key stays in this browser's localStorage (`stylecheck-ai`); requests go only to your endpoint
- The full story lives locally — each new page is generated from your recent choices, keeping established details consistent

## Project structure
```text
src/
├── pageComponents/   StyleCheck AI page body
├── layouts/          Base HTML document and head metadata
├── lib/              i18n dictionaries, locale helpers, SEO, sitemap
├── pages/            Routes (/ and /[locale]/), 404 and sitemap.xml endpoint
├── scripts/          Vanilla client entrypoint (app.js)
└── styles/           Global CSS
public/
├── icon.svg
├── og-image.png
├── manifest.webmanifest
└── sw.js             Service worker (PWA offline cache)
```

## Updating content
- Site identity and canonical URL: `SITE` in `src/content.js`
- Languages and URL prefixes: `src/lib/locales.js`
- Translations: `STR` in `src/lib/i18n.js`
- Page copy and markup: `src/pageComponents/Stylecheck.astro`
- AI prompt and app logic: `src/scripts/app.js`

## Deployment
1. Run `npm run build`.
2. Upload the contents of `dist/` to the static host.
3. Confirm `SITE.url` in `src/content.js` and `base` in `astro.config.mjs` match the final public URL.

## License
MIT
