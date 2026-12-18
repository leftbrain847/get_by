#!/usr/bin/env python3
"""Render clips for languages recorded with Piper (piper_voice in data/languages.json; today: Vietnamese).
Writes OUT_DIR/<lang>/<id>.mp3 and merges entries into OUT_DIR/manifest.json, the same layout build.mjs reads.
Only phrases whose text or voice changed since the clip in the living version need rendering; build.mjs reuses the rest.

    pip install piper-tts==1.8.0
    python scripts/render_piper.py OUT_DIR MODEL_DIR [--only ID,ID]

MODEL_DIR holds <piper_voice>.onnx and .onnx.json (from huggingface.co/rhasspy/piper-voices).
"""
import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from render_audio import AUDIO, load  # noqa: E402


def main(argv):
    out, models = Path(argv[0]), Path(argv[1])
    only = set(argv[argv.index("--only") + 1].split(",")) if "--only" in argv else None
    from piper import PiperVoice
    langs, phrases, files = load()
    mf = out / "manifest.json"
    manifest = json.loads(mf.read_text(encoding="utf-8")) if mf.exists() else {}
    failed = []
    for l in langs["languages"]:
        voice = l.get("piper_voice")
        if not voice:
            continue
        v = PiperVoice.load(str(models / f"{voice}.onnx"))
        for p in phrases["phrases"]:
            if only and p["id"] not in only:
                continue
            e = files[l["code"]]["phrases"][p["id"]]
            for suffix, text in (("", e["t"]), ("_f", e.get("tf"))):
                if not text:
                    continue
                file = f"{l['code']}/{p['id']}{suffix}.mp3"
                try:
                    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
                        with wave.open(tmp.name, "wb") as w:
                            v.synthesize_wav(text, w)
                        dest = out / file
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", tmp.name, "-ac", "1", "-b:a", AUDIO["bitrate"], str(dest)], check=True)
                    manifest[file] = {"voice": voice, "text": text}
                    print(f"ok {file}", flush=True)
                except Exception as ex:  # noqa: BLE001 - listed, never hidden
                    failed.append(file)
                    print(f"FAILED {file}: {ex}", flush=True)
    out.mkdir(parents=True, exist_ok=True)
    mf.write_text(json.dumps(manifest, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"failed {len(failed)}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
