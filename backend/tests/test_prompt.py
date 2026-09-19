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


def test_manual_architecture_edits_are_readable():
    from resolver.prompt import _recent_edits_section

    s = _recent_edits_section([
        {"kind": "geometry", "target": "wall_west", "change": "wall endpoints changed", "actor": "user"},
        {"kind": "opening", "target": "door_1", "change": "door added to wall_west", "actor": "user"},
    ])
    assert "[the user, by hand] wall endpoints changed (wall_west)" in s
    assert "[the user, by hand] door added to wall_west (door_1)" in s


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
    assert "Call render_view only when they ask to see a render" in s


def test_the_prompt_matches_how_the_loop_actually_runs():
    # The governed Pascal client intercepts the first mutating round as a proposal. The model
    # must emit a complete mutation instead of waiting for a second mutation round or looking
    # for a nonexistent proposal tool. Read-only inspection may still iterate.
    s = _stable_prefix(load_assets())
    assert "one short, concrete sentence" in s
    assert "only round" not in s
    assert "another round only when something FAILS" not in s
    assert "YOU ITERATE UNTIL IT IS RIGHT" in s
    assert "Every mutating tool call you emit is intercepted" in s
    assert "There is no separate proposal" in s
    assert "The client stops after the first mutating response" in s
    assert ("one place_object call for each requested catalog role" in s) != ("one complete furnish_room call" in s)


def test_the_prompt_forbids_describing_what_was_not_placed():
    # A model shown an empty room replied that it was "genuinely right: seating is composed
    # around the rug and coffee table" — furniture it had never placed. The review message
    # states the inventory as fact; this is the prompt half of the same rule.
    s = _stable_prefix(load_assets())
    assert "Describe only what the scene actually contains" in s


def test_the_prompt_does_not_ban_coordinates():
    # place_object accepts at={'x','y','rotation'}, but the prompt used to say "never emit raw
    # coordinates" and "you never compute coordinates" — a flat ban in the CACHED prefix that
    # outranked the permission in the volatile tail, so models always chose waypoints.
    s = _stable_prefix(load_assets())
    assert "Never emit raw coordinates" not in s
    assert "you never compute coordinates" not in s


def test_the_prompt_permits_a_no_op_turn():
    # Regression: telling the model "assume this is your only round" biased it into acting,
    # and it started adding a SECOND bed to a room that already had one rather than saying so.
    s = _stable_prefix(load_assets())
    assert "DOING NOTHING IS SOMETIMES THE RIGHT MOVE" in s
    assert "emit NO\ntool calls" in s


def test_room_envelope_and_surface_tools_are_exposed_as_typed_operations():
    from resolver.tools import TOOL_SCHEMAS

    by_name = {tool["name"]: tool for tool in TOOL_SCHEMAS}
    for name in (
        "create_zone", "update_zone", "delete_zone", "set_ceiling_material",
        "create_slab", "update_slab", "delete_slab",
        "create_ceiling", "update_ceiling", "delete_ceiling",
    ):
        assert name in by_name
        assert by_name[name]["input_schema"]["type"] == "object"
    assert "polygon" in by_name["create_zone"]["input_schema"]["required"]
    assert "slab_ref" in by_name["delete_slab"]["input_schema"]["required"]
    assert "ceiling_ref" in by_name["delete_ceiling"]["input_schema"]["required"]
