#!/usr/bin/env python3
"""Render every phrase to MP3 with Kokoro. Runs on GitHub Actions (render_audio workflow).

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


def render(clips, out):
    import numpy as np  # only on the runner
    from kokoro import KPipeline

    pipes = {}
    manifest = {}
    for c in clips:
        pipe = pipes.get(c["kokoro_lang"]) or pipes.setdefault(c["kokoro_lang"], KPipeline(lang_code=c["kokoro_lang"]))
        audio = np.concatenate([a.numpy() if hasattr(a, "numpy") else a for _, _, a in pipe(c["text"], voice=c["voice"], speed=AUDIO["speed"])])
        pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
        dest = out / c["file"]
        dest.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(AUDIO["sample_rate"]), "-ac", "1", "-i", "-",
                        "-codec:a", "libmp3lame", "-b:a", AUDIO["bitrate"], str(dest)], input=pcm, check=True)
        manifest[c["file"]] = {"hash": c["hash"], "voice": c["voice"], "text": c["text"]}
        print(f"ok {c['file']}", flush=True)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: render_audio.py OUT_DIR")
    clips = plan(*load())
    print(f"{len(clips)} clips", flush=True)
    render(clips, Path(sys.argv[1]))
