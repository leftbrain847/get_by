# The render plan covers every phrase in every Kokoro language, female forms included, with stable hashes.
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("render_audio", Path(__file__).resolve().parent.parent / "scripts/render_audio.py")
ra = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ra)


def test_plan_covers_every_phrase_and_female_form():
    langs, phrases, files = ra.load()
    clips = ra.plan(langs, phrases, files)
    kokoro = [l for l in langs["languages"] if l.get("kokoro_voice")]
    assert all(l.get("kokoro_voice") or l.get("piper_voice") or l.get("engine") == "device" for l in langs["languages"])
    assert len(kokoro) == 7
    female = sum(1 for l in kokoro for e in files[l["code"]]["phrases"].values() if e.get("tf"))
    assert len(clips) == len(kokoro) * len(phrases["phrases"]) + female
    assert len({c["file"] for c in clips}) == len(clips)
    assert all(c["text"].strip() and c["file"].endswith(".mp3") for c in clips)


def test_hash_changes_with_text_or_voice():
    h = ra.clip_hash("Hola", "ef_dora", 1.0)
    assert h == ra.clip_hash("Hola", "ef_dora", 1.0)
    assert h != ra.clip_hash("Hola!", "ef_dora", 1.0)
    assert h != ra.clip_hash("Hola", "em_alex", 1.0)


def test_failures_are_listed_not_hidden(tmp_path, monkeypatch):
    # Fake kokoro/numpy: Japanese pipeline fails to load, Spanish yields no audio. Neither may crash the run;
    # both must be listed in failed.json, and the Japanese pipeline is not retried per clip.
    import json, sys, types
    loads = []

    class KPipeline:
        def __init__(self, lang_code, model):
            loads.append(lang_code)
            if lang_code == "j":
                raise OSError("no dictionary")
        def __call__(self, text, voice, speed):
            return iter(())

    class KModel:
        def eval(self):
            return self

    monkeypatch.setitem(sys.modules, "kokoro", types.SimpleNamespace(KPipeline=KPipeline, KModel=KModel))
    monkeypatch.setitem(sys.modules, "numpy", types.SimpleNamespace())
    clips = [c for c in ra.plan(*ra.load()) if c["lang"] in ("ja", "es")][:3] + [c for c in ra.plan(*ra.load()) if c["lang"] == "ja"][:3]
    manifest, failed = ra.render(clips, tmp_path)
    assert manifest == {}
    assert len(failed) == len(clips)
    assert loads.count("j") == 1
    assert json.loads((tmp_path / "failed.json").read_text()) == failed


def test_extras_plan_covers_every_italian_extra_and_female_form():
    langs, _, _ = ra.load()
    extras = ra.load_extras(langs)
    clips = ra.plan_extras(langs, extras)
    rows = extras["it"]["phrases"]
    it = [c for c in clips if c["lang"] == "it"]
    assert len(it) == len(rows) + sum(1 for p in rows if p.get("tf"))
    assert len({c["file"] for c in clips}) == len(clips)
    assert all(c["voice"] for c in clips)
