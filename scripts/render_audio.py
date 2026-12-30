#!/usr/bin/env python3
"""Render every phrase to MP3 with Kokoro (PyTorch). Also the shared plan/load/settings for render_local.py and
render_piper.py. There is no render workflow any more (removed 2026-12-18): renders run in a workspace and build.mjs
keeps every clip in the living version.

    python scripts/render_audio.py OUT_DIR

Writes OUT_DIR/<lang>/<id>.mp3 (and <id>_f.mp3 for female-speaker forms) plus OUT_DIR/manifest.json, which maps
each clip to its hash, voice and text, so the build only embeds a clip whose text still matches the phrase.
Settings come from data/languages.json (kokoro_lang, kokoro_voice per language) and AUDIO below.
"""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO = {"sample_rate": 24000, "bitrate": "32k", "speed": 1.0}


def load():
    langs = json.loads((ROOT / "data/languages.json").read_text(encoding="utf-8"))
    phrases = json.loads((ROOT / "data/phrases.json").read_text(encoding="utf-8"))
    files = {l["code"]: json.loads((ROOT / f"data/lang/{l['code']}.json").read_text(encoding="utf-8")) for l in langs["languages"]}
    return langs, phrases, files


def clip_hash(text, voice, speed):
    return hashlib.sha256(f"{voice}|{speed}|{text}".encode("utf-8")).hexdigest()[:16]


def plan(langs, phrases, files):
    """Every clip to render: one per phrase per language, plus one per female-speaker form."""
    clips = []
    for l in langs["languages"]:
        if not l.get("kokoro_voice"):
            continue
        entries = files[l["code"]]["phrases"]
        for p in phrases["phrases"]:
            e = entries[p["id"]]
            for suffix, text in (("", e["t"]), ("_f", e.get("tf"))):
                if text:
                    clips.append({
                        "lang": l["code"], "kokoro_lang": l["kokoro_lang"], "voice": l["kokoro_voice"],
                        "file": f"{l['code']}/{p['id']}{suffix}.mp3", "text": text,
                        "hash": clip_hash(text, l["kokoro_voice"], AUDIO["speed"]),
                    })
    return clips


def load_extras(langs):
    """Phrases only one language has (data/extra/<code>.json), keyed by language code."""
    paths = {l["code"]: ROOT / f"data/extra/{l['code']}.json" for l in langs["languages"]}
    return {code: json.loads(p.read_text(encoding="utf-8")) for code, p in paths.items() if p.exists()}


def plan_extras(langs, extras):
    """Clips for the extra phrases, in the same shape as plan()."""
    clips = []
    for l in langs["languages"]:
        if l["code"] in extras:
            rows = extras[l["code"]]["phrases"]
            clips += plan({"languages": [l]}, {"phrases": rows}, {l["code"]: {"phrases": {p["id"]: p for p in rows}}})
    return clips


def render(clips, out):
    """Render each clip. A clip (or a whole language whose pipeline won't load) that fails is skipped and listed in
    failed.json, so one bad language can't sink the rest; the run summary says exactly what is missing."""
    import numpy as np  # only on the runner
    from kokoro import KModel, KPipeline

    pipes, manifest, failed = {}, {}, []
    model = None  # one model shared by every language pipeline
    for c in clips:
        try:
            if c["kokoro_lang"] not in pipes:
                model = model or KModel().eval()
                pipes[c["kokoro_lang"]] = KPipeline(lang_code=c["kokoro_lang"], model=model)
            pipe = pipes[c["kokoro_lang"]]
            if pipe is None:
                raise RuntimeError(f"pipeline for lang_code {c['kokoro_lang']} failed to load (see its first clip)")
            parts = [a.numpy() if hasattr(a, "numpy") else a for _, _, a in pipe(c["text"], voice=c["voice"], speed=AUDIO["speed"])]
            if not parts:
                raise ValueError("no audio produced (empty phonemes)")
            audio = np.concatenate(parts)
            pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
            dest = out / c["file"]
            dest.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(AUDIO["sample_rate"]), "-ac", "1", "-i", "-",
                            "-codec:a", "libmp3lame", "-b:a", AUDIO["bitrate"], str(dest)], input=pcm, check=True)
            manifest[c["file"]] = {"hash": c["hash"], "voice": c["voice"], "text": c["text"]}
            print(f"ok {c['file']}", flush=True)
        except Exception as e:  # noqa: BLE001 - reported per clip, never hidden
            if c["kokoro_lang"] not in pipes:
                pipes[c["kokoro_lang"]] = None  # pipeline failed to load: don't retry it for every clip
            failed.append({"file": c["file"], "error": f"{type(e).__name__}: {e}"[:300]})
            print(f"FAILED {c['file']}: {type(e).__name__}: {e}", flush=True)
    out.mkdir(parents=True, exist_ok=True)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "failed.json").write_text(json.dumps(failed, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"rendered {len(manifest)}, failed {len(failed)}", flush=True)
    return manifest, failed


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: render_audio.py OUT_DIR")
    data = load()
    clips = plan(*data) + plan_extras(data[0], load_extras(data[0]))
    print(f"{len(clips)} clips", flush=True)
    if not clips:
        sys.exit("no clips planned: no language has a kokoro_voice")
    _, failed = render(clips, Path(sys.argv[1]))
    if len(failed) == len(clips):
        sys.exit("every clip failed; nothing to publish")
