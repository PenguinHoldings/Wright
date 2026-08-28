"""System-prompt assembly. The prefix is an f-string with literal braces in placement examples
(at={{'ref':...}}); an unescaped single brace compiles fine but raises ValueError only when the
prefix is actually built (per chat). This suite builds it, so that class of bug fails in CI, not
in prod."""
from config import load_assets
from resolver.prompt import _stable_prefix, build_system_prompt


def test_stable_prefix_builds():
    s = _stable_prefix(load_assets())
    assert isinstance(s, str) and len(s) > 1000
    assert "ASSET CATALOG" in s


def test_full_prompt_builds_with_minimal_inputs():
    # A smoke build with empty per-turn inputs — must not raise (regression guard for the
    # unescaped-brace ValueError that broke /api/chat/stream).
    from config import get_profile
    p = build_system_prompt(
        get_profile("japandi"), load_assets(), {}, {"zones": [], "walls": [], "items": []},
        [], [], False, False, [], [], 0, None,
    )
    assert p.stable and p.volatile is not None


def test_furniture_is_placed_from_the_real_asset_catalog():
    # Placement is constrained to real 3D assets — no proxy/add_to_room path. The prompt must
    # steer place_object off the ASSET CATALOG, not invent products.
    s = _stable_prefix(load_assets())
    assert "add_to_room" not in s
    assert "ASSET CATALOG" in s
    assert "place_object" in s


def test_recent_edits_are_attributed_to_who_made_them():
    # The user drives the same mutators as the model (the canvas gizmo dispatches real tool
    # calls), so the log must distinguish them -- an unattributed log reads as if the model
    # did everything, and a manual correction is exactly what must not be reverted.
    from resolver.prompt import _recent_edits_section

    s = _recent_edits_section([
        {"kind": "place_object", "itemId": "i1", "assetKey": "sofa.white_linen",
         "category": "sofa", "where": "on wall:back", "actor": "agent"},
        {"kind": "move_object", "itemId": "i1", "target": "2.1,3.4", "actor": "user"},
    ])
    assert "[you] placed sofa" in s
    assert "[the user, by hand] moved item i1" in s
    assert "never revert one unless" in s


def test_unattributed_edits_default_to_the_model():
    # Entries persisted before the actor field existed carry no `actor` key.
    from resolver.prompt import _recent_edits_section

    s = _recent_edits_section([{"kind": "lighting", "preset": "soft_diffuse"}])
    assert "[you] set lighting" in s
