# Audio engine per language (2026-12-17)

Kokoro-82M covers 8 languages, one of them English (not a target). Its own VOICES.md grades the non-English voices low: Mandarin all D, Hindi and Italian C, Japanese best C+ (jf_alpha), French B- (ff_siwis); Spanish and Portuguese ungraded. So the engine is a per-language field in `data/languages.json`:
- `device`: the phone's own voice via speechSynthesis (day one, all languages)
- `kokoro`: pre-rendered files from a GitHub Actions job (HuggingFace is not reachable from the build workspace)

J picks per language in UAT by listening to both.

## Render job (2026-12-17, superseded by "Audio archive" below: the workflow and the audio-branch fetch are gone)
- Device speech gives no voices inside claude.ai's sandboxed viewer (J's iPhone, app and Safari), so pre-rendered audio is required, not optional.
- `.github/workflows/render_audio.yml` is manual only and pushes clips to the `audio` branch, never `main`.
- J chose: write access for one run, then a follow-up PR sets `contents: read`. Re-rendering later means a reviewed PR that grants write again.
- After review: two jobs. `render` (read-only token) does every install and render; `publish` (write token) only downloads the artifact and pushes. A failing clip or language is skipped and listed in `failed.json`, never hidden.
- Player: `scripts/build.mjs` fetches the `audio` branch and embeds each clip (base64) only if its manifest text and voice match the current phrase; the page plays it through a blob URL (Slow = 0.7× with pitch kept) and falls back to device speech when a clip is missing. Engine `auto` everywhere; set a language to `device` to force the phone's voice.
- 2026-12-17 23:15: J approved Kokoro after listening (all 7 languages). Clips rendered with kokoro-onnx in the build workspace (`scripts/render_local.py`, model from the kokoro-onnx GitHub release), Santa for es/pt. Day snapshot ships the 20-phrase `mvp` set (`data/phrases.json` sets.active), every phrase with audio.
- 2026-12-17 23:39: Vietnamese recorded with Piper `vi_VN-vais1000-medium` (MIT; its phoneme map carries tone symbols, unlike the older GitHub-release voices that drop tones). Kokoro has no Vietnamese. `piper_voice` in languages.json; build.mjs embeds a clip when its manifest voice matches `kokoro_voice || piper_voice`.

## Audio archive (2026-12-18)
- `render_audio` workflow removed: nothing in this repo can write to it from GitHub Actions any more.
- The living version (`live/Get By.html`) is the archive of every recorded clip. `build.mjs` reuses a clip from it while its signature (sha1 of voice|text) still matches, and takes fresh renders from `audio_clips/` (gitignored) first. An edited phrase loses its clip until it is rendered again, so stale audio never plays.
- Rendering: `scripts/render_local.py` (Kokoro via kokoro-onnx, model from its GitHub release) and `scripts/render_piper.py` (Vietnamese, Piper vi_VN-vais1000-medium from HuggingFace, so huggingface.co and us.aws.cdn.hf.co must be allowed while it downloads).
- The `audio` branch is no longer read by anything.
