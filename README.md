# StyleCheck AI

An AI outfit checker: upload one full-body photo and get honest feedback on
colour harmony, fit, occasion match and coherence — plus side-by-side
comparison of two outfits and a wardrobe that learns your style profile.

## Features

- **Check a look** — one photo in, a scored report out: overall rating,
  occasion match, what works, prioritised improvements, colour palette and
  harmony, fit/coherence notes, spotted garments, alternatives, and an
  optional weather check.
- **Compare** — upload two outfit photos, pick the occasion, get a winner
  with reasoning, per-option scores, highlights and a swap tip.
- **Wardrobe** — save looks you like; the app learns your colours, fits and
  vibes and feeds them back into future feedback.
- **Occasions** — Casual, Business, Date, Formal, Interview, or a custom
  "Other" occasion you describe yourself. Optional live weather via
  geolocation + Open-Meteo.
- **Overlays** — toggle garment, palette and score badges on the photo.
- **BYOK** — bring your own OpenAI-compatible chat-completions endpoint with
  vision (OpenAI, OpenRouter, Google, LM Studio, Ollama…).
- **Private by default** — no backend, no analytics; photos are resized on
  device and sent only to your endpoint when you analyse.

## Stack

Static site — `index.html` + 11 language shells, `app.js` (ES module),
`i18n.js` (12 locales), `style.css`, `sw.js` (PWA), `manifest.webmanifest`.

## Deploy

Sync this directory into `jctansg.github.io/stylecheck-ai/` for production.
