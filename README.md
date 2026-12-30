# Get By

The travel phrases you actually need: 100 core phrases in Spanish, French, Italian, Brazilian Portuguese, Hindi, Japanese, Mandarin and Vietnamese, plus 1,000 more in Italian. Tap to hear it, slow it down, or show it big to a local. Phone-first, one self-contained page.

## Run
```
node scripts/build.mjs          # writes out/get_by.html (clips from audio_clips/ or reused from live/Get By.html)
```

## Test
```
node --test                     # data contract (every phrase in every language) + build smoke test
```

## Data
- `data/phrases.json`: categories and the English master list (id, category, context)
- `data/languages.json`: one object per language (BCP 47 tag, romanization needed, audio engine, Kokoro voice)
- `data/lang/<code>.json`: `t` text, `r` romanization, `tf`/`rf` female-speaker form, `n` usage note
- `data/extra/<code>.json` (optional): phrases and categories only that language has, on top of the core list; `sub` is the heading inside a category. Today: Italian, 1,000 phrases
- Adding a language = one entry in `languages.json` + one file in `data/lang/`

Translations are model-written and not yet checked by native speakers. Audio is recorded: Kokoro for es, fr, it, pt, hi, ja, zh and Piper for vi. The living version keeps every clip; to change a phrase, edit its text, render it (`scripts/render_local.py` or `scripts/render_piper.py` into `audio_clips/`), rebuild and run `snapshot.mjs --live --public`. `render_local.py ... --extras it` renders only the Italian extras.

## Deployed
- Day snapshot: `2026-12-17 - Get By` (public)
- Living version: `live/Get By.html`

## Ship a sprint day
Build, then freeze the day's page:
```
node scripts/build.mjs && node scripts/snapshot.mjs out/get_by.html --public
```
Merge to `main` the same day, before midnight ET. After the day, refresh the living version instead:
```
node scripts/build.mjs && node scripts/snapshot.mjs out/get_by.html --live --public
```
