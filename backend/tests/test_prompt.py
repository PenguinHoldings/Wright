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
