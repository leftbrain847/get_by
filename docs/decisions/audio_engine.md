# Audio engine per language (2026-12-17)

Kokoro-82M covers 8 languages, one of them English (not a target). Its own VOICES.md grades the non-English voices low: Mandarin all D, Hindi and Italian C, Japanese best C+ (jf_alpha), French B- (ff_siwis); Spanish and Portuguese ungraded. So the engine is a per-language field in `data/languages.json`:
- `device`: the phone's own voice via speechSynthesis (day one, all languages)
- `kokoro`: pre-rendered files from a GitHub Actions job (HuggingFace is not reachable from the build workspace)

J picks per language in UAT by listening to both.
