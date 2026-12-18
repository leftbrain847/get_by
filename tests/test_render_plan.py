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
    female = sum(1 for l in kokoro for e in files[l["code"]]["phrases"].values() if e.get("tf"))
    assert len(clips) == len(kokoro) * len(phrases["phrases"]) + female
    assert len({c["file"] for c in clips}) == len(clips)
    assert all(c["text"].strip() and c["file"].endswith(".mp3") for c in clips)


def test_hash_changes_with_text_or_voice():
    h = ra.clip_hash("Hola", "ef_dora", 1.0)
    assert h == ra.clip_hash("Hola", "ef_dora", 1.0)
    assert h != ra.clip_hash("Hola!", "ef_dora", 1.0)
    assert h != ra.clip_hash("Hola", "em_alex", 1.0)
