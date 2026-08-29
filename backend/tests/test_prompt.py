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


def test_fitout_turns_are_detected_and_styling_turns_are_not():
    from resolver.prompt import is_fitout_turn

    for t in ["design my apartment for 400k", "add sockets to the living room",
              "knock down the kitchen wall", "I need the electrical drawings"]:
        assert is_fitout_turn(t), t
    for t in ["move the lamp left", "add a white sofa", "make the back wall red brick",
              "turn the bedroom into a garden"]:
        assert not is_fitout_turn(t), t


def test_the_construction_sequence_is_gated_to_fitout_turns():
    # It used to sit in the cached prefix and cost ~1,200 tokens on EVERY turn, including
    # "move the lamp". Gated into the volatile tail, an ordinary styling turn pays nothing.
    from config import get_profile
    args = (get_profile("japandi"), load_assets(), {}, {"zones": [], "walls": [], "items": []})
    off = build_system_prompt(*args, fitout=False)
    on = build_system_prompt(*args, fitout=True)

    assert "FIT-OUT SEQUENCE" not in off.volatile
    assert "FIT-OUT SEQUENCE" in on.volatile
    assert "design_services" in on.volatile
    assert len(on.volatile) > len(off.volatile)


def test_the_capability_stays_discoverable_even_on_a_styling_turn():
    # Gating the SEQUENCE must not hide the FEATURES -- otherwise the model never offers
    # construction work and the Drawings tab quietly stops being fed.
    s = _stable_prefix(load_assets())
    for tool in ("design_apartment", "design_services", "annotate_construction"):
        assert tool in s, tool
    assert "Drawings tab" in s


def test_the_fitout_essay_is_no_longer_in_the_cached_prefix():
    s = _stable_prefix(load_assets())
    assert "FIT-OUT SEQUENCE" not in s
    assert "ask_user EXACTLY TWICE" not in s


def test_the_prompt_forbids_an_unprompted_render():
    # Observed: "that sofa is too dark" produced swap_object > render_view. A render bills
    # the user per call, so it is never a flourish to append to an edit.
    s = _stable_prefix(load_assets())
    assert "RENDERING COSTS MONEY" in s
    assert "render_view ONLY when they explicitly ask" in s


def test_the_prompt_tells_the_model_it_gets_one_round():
    # The client now ends a turn as soon as a round succeeds and the model has spoken, so a
    # prompt promising a separate closing sentence would describe a round that never runs.
    s = _stable_prefix(load_assets())
    assert "SAME BREATH" in s
    assert "only round" in s
    assert "another round only when something FAILS" in s


def test_the_prompt_permits_a_no_op_turn():
    # Regression: telling the model "assume this is your only round" biased it into acting,
    # and it started adding a SECOND bed to a room that already had one rather than saying so.
    s = _stable_prefix(load_assets())
    assert "DOING NOTHING IS SOMETIMES THE RIGHT MOVE" in s
    assert "emit NO tool calls" in s
