# Extra phrases for one language (2026-12-30)

J asked for 1,000 more Italian phrases. The core list is a contract (every phrase in every language), so these live apart:
- `data/extra/<code>.json` holds that language's own phrases and categories. The core list and the other languages are unchanged. Another language can get extras by adding its file, except Vietnamese: `render_piper.py` does not read extras yet, so they would have no recording.
- The page adds them only while that language is picked: 13 extra categories for Italian, with headings (`sub`) inside each. Switching to a language without the open category falls back to the first one.
- Same voice as the core Italian (Kokoro `if_sara`), female-speaker forms included. Clips are archived in the living version like the rest.
- Cost: the living version is one self-contained file, so every visitor downloads the Italian clips too. If more languages get extras, split audio per language first.
- Register: formal Lei by default; tu in Friends and dating, and when talking to children.
- The Italian is model-written, with a second model pass as proofreader. No native speaker has checked it.
