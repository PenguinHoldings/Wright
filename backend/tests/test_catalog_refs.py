"""Every asset key referenced in the data files must exist in the catalogue.

This exists because the catalogue was replaced wholesale — 112 generated meshes out, 180 real
IKEA products in — and nothing pointed out that `profiles.json` and `looks.json` still named
the old keys. Those are not decoration: `object_preferences` is what the prompt tells the model
to choose from when the user is unspecific, and a look's `decisions` are injected as CONFIRMED
decisions. So a dead key there is an instruction to place something that cannot be placed, and
`place_object` refuses it — visible to the user only as an agent that keeps failing to put
furniture in the room.

It was silent because a key is just a string until something tries to resolve it. This test is
the thing that tries.
"""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"


def _catalog_keys() -> set[str]:
    return {a["key"] for a in json.loads((DATA / "assets.json").read_text(encoding="utf-8"))}


def test_profile_object_preferences_are_real_assets():
    keys = _catalog_keys()
    profiles = json.loads((DATA / "profiles.json").read_text(encoding="utf-8"))
    profiles = profiles if isinstance(profiles, list) else profiles.get("profiles", [])
    assert profiles, "no profiles loaded"

    dead = [
        (p.get("id"), cat, key)
        for p in profiles
        for cat, key in (p.get("object_preferences") or {}).items()
        if key not in keys
    ]
    assert not dead, f"profiles point at assets that do not exist: {dead}"


def test_look_decisions_are_real_assets():
    keys = _catalog_keys()
    looks = json.loads((DATA / "looks.json").read_text(encoding="utf-8"))

    dead = []
    for look in looks:
        for d in look.get("decisions") or []:
            value = d.get("value")
            # Only decisions that NAME an asset are checked; a decision like
            # "wall_material: smooth concrete" is prose and has no key to resolve.
            if isinstance(value, str) and "." in value and value.split(".")[0] in {
                "sofa", "chair", "armchair", "table", "lamp", "floor_lamps", "rug",
                "shelf", "console", "bed", "desk", "wardrobe", "nightstand", "stool",
            } and value not in keys:
                dead.append((look.get("id"), d.get("key"), value))
    assert not dead, f"looks reference assets that do not exist: {dead}"
