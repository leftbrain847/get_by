#!/usr/bin/env python3
"""Render clips with kokoro-onnx in any workspace that can reach GitHub (model files come from the kokoro-onnx
GitHub release, not HuggingFace). Same plan, file names and manifest as render_audio.py, so build.mjs embeds them.

    pip install kokoro-onnx soundfile
    python scripts/render_local.py OUT_DIR MODEL.onnx VOICES.bin [--set mvp] [--extras it]

--extras CODE renders only that language's data/extra/<code>.json; build.mjs reuses every other clip from the living version.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from render_audio import AUDIO, load, load_extras, plan, plan_extras  # noqa: E402


def main(argv):
    out, model, voices = Path(argv[0]), argv[1], argv[2]
    langs, phrases, files = load()
    only = None
    if "--set" in argv:
        only = set(phrases["sets"][argv[argv.index("--set") + 1]])
    onnx = {l["code"]: l["onnx_lang"] for l in langs["languages"] if l.get("onnx_lang")}  # Piper languages have none
    if "--extras" in argv:
        code = argv[argv.index("--extras") + 1]
        if only is not None:
            sys.exit("--extras and --set can't be combined")
        if code not in load_extras(langs) or code not in onnx:
            sys.exit(f"no extras to render with Kokoro for {code!r}")
        clips = plan_extras(langs, {code: load_extras(langs)[code]})
    else:
        clips = [c for c in plan(langs, phrases, files) + plan_extras(langs, load_extras(langs)) if only is None or c["file"].split("/")[1].removesuffix(".mp3").removesuffix("_f") in only]
    import numpy as np
    from kokoro_onnx import Kokoro
    k = Kokoro(model, voices)
    mf = out / "manifest.json"
    manifest = json.loads(mf.read_text(encoding="utf-8")) if mf.exists() else {}
    failed = []
    for c in clips:
        if manifest.get(c["file"], {}).get("hash") == c["hash"] and (out / c["file"]).is_file():
            continue
        try:
            s, sr = k.create(c["text"], voice=c["voice"], speed=AUDIO["speed"], lang=onnx[c["lang"]])
            pcm = (np.clip(s, -1, 1) * 32767).astype("<i2").tobytes()
            dest = out / c["file"]
            dest.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "-",
                            "-codec:a", "libmp3lame", "-b:a", AUDIO["bitrate"], str(dest)], input=pcm, check=True)
            manifest[c["file"]] = {"hash": c["hash"], "voice": c["voice"], "text": c["text"]}
            print(f"ok {c['file']}", flush=True)
        except Exception as e:  # noqa: BLE001 - listed, never hidden
            failed.append({"file": c["file"], "error": f"{type(e).__name__}: {e}"[:300]})
            print(f"FAILED {c['file']}: {e}", flush=True)
    out.mkdir(parents=True, exist_ok=True)
    mf.write_text(json.dumps(manifest, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "failed.json").write_text(json.dumps(failed, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"clips {len(clips)}, in manifest {len(manifest)}, failed {len(failed)}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
