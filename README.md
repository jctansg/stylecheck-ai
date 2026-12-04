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

## Run locally
Any static server from the repo root or this folder:
```bash
python3 -m http.server 8000
# → http://localhost:8000/stylecheck-ai/index.html
```
