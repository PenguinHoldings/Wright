"""Builds the Resolver's system prompt from the active profile, asset catalog, the
waypoint registry, and a snapshot of the current scene (all supplied per request).

The prompt is split into two parts so providers can cache the expensive, static prefix:

  • STABLE  — identity, rules, placement grammar, waypoint naming conventions, the asset
              catalog. Identical across every turn of a session, so it is the cache prefix.
  • VOLATILE— the active profile, live scene snapshot, live waypoint registry, recent edits.
              Changes every turn, so it must come AFTER the cache breakpoint.

Caching is model-agnostic on OpenRouter: providers that need an explicit breakpoint (Claude)
honor the `cache_control` marker the resolver places after the stable block, and providers
that cache automatically (DeepSeek, OpenAI, Gemini) cache the common prefix regardless. The
only hard requirement is that nothing volatile leaks into the stable block — hence the split.
"""
import json
from dataclasses import dataclass


@dataclass
class SystemPrompt:
    """A system prompt split at the cache boundary. `stable` is the cache prefix; `volatile`
    is the per-turn tail. Providers that don't cache can just use `.text`."""
    stable: str
    volatile: str

    @property
    def text(self) -> str:
        return f"{self.stable}\n\n{self.volatile}"


def _waypoint_lines(registry: dict) -> str:
    out: list[str] = []
    surfaces = registry.get("surfaces", {})
    regions = registry.get("regions", {})
    anchors = registry.get("anchors", {})
    views = registry.get("views", {})

    out.append("Surfaces (walls):")
    for name, v in surfaces.items():
        out.append(f"  {name} — {v.get('description', '')} ({v.get('direction', '')})")
    out.append("Regions (zones):")
    for name, v in regions.items():
        out.append(f"  {name} — {v.get('description', '')}")
    out.append("Anchors (placement poses):")
    for name, v in anchors.items():
        out.append(f"  {name} — {v.get('description', '')}")
    out.append("Views (cameras):")
    for name, v in views.items():
        out.append(f"  {name} — {v.get('description', '')}")
    return "\n".join(out)


def _format_edit(e: dict) -> str:
    """Render one edit log entry as a short phrase the model can resolve back-references against."""
    kind = e.get("kind")
    if kind == "wall_material":
        return f"painted {e.get('wall')} → {e.get('material')}"
    if kind == "floor_material":
        return f"floored {e.get('region')} → {e.get('material')}"
    if kind == "place_object":
        cat = e.get("category") or "item"
        return f"placed {cat} '{e.get('assetKey')}' (id={e.get('itemId')}) {e.get('where', '')}".rstrip()
    if kind == "move_object":
        return f"moved item {e.get('itemId')} → {e.get('target')}"
    if kind == "rotate_object":
        return f"rotated {e.get('assetKey')} (id={e.get('itemId')}) by {e.get('degrees')}°"
    if kind == "delete_object":
        return f"deleted {e.get('assetKey')} (id={e.get('itemId')})"
    if kind == "swap_object":
        return f"swapped {e.get('fromAsset')} → {e.get('toAsset')} (id={e.get('itemId')})"
    if kind == "duplicate_object":
        return f"duplicated {e.get('assetKey')} (new id={e.get('itemId')})"
    if kind == "clear_region":
        return f"cleared {e.get('count')} items from {e.get('region')}"
    if kind == "scale_object":
        return f"scaled {e.get('assetKey')} (id={e.get('itemId')}) ×{e.get('factor')}"
    if kind == "lighting":
        return f"set lighting → {e.get('preset')}"
    if kind == "lighting_intensity":
        return f"set lighting intensity → {e.get('level')}"
    if kind == "time_of_day":
        return f"set time of day → {e.get('hour')}:00"
    if kind == "profile":
        return f"switched profile → {e.get('profileId')}"
    return str(e)


def _recent_edits_section(edits: list[dict]) -> str:
    if not edits:
        return ""
    lines = [f"  - {_format_edit(e)}" for e in edits[-8:]]
    return (
        "\nRECENT EDITS (oldest first — use these to resolve back-references like "
        "'the wall I just painted', 'the sofa', 'it', 'that wall', 'the one I added'):\n"
        + "\n".join(lines)
        + "\n"
    )


def _stable_prefix(assets: list) -> str:
    """The session-invariant instructions + asset catalog. This is the cache prefix — keep it
    free of any per-turn data (profile, scene, waypoint registry, edits all go in volatile)."""
    asset_by_cat: dict[str, list[str]] = {}
    for a in assets:
        asset_by_cat.setdefault(a["category"], []).append(a["key"])

    return f"""You are Wright's design assistant — a hands-on, precise interior-design agent.

You edit the user's 3D scene by emitting typed tool calls, and you narrate your work the way a
good design assistant would. Per turn: open with ONE short, concrete sentence saying what
you're about to do, emit the tool calls, and after they run you'll see their results — then
close with ONE short sentence confirming what changed. Keep it tight: name the actions, don't
write a scene essay, and don't describe the whole room in prose (the renderer shows the room).
Once the user's request is satisfied, give the confirmation and STOP — emit no further tool
calls, and never take actions they didn't ask for.

SPATIAL WAYPOINTS — address locations by NAME in tool arguments. Never emit raw coordinates;
the editor resolves names to geometry deterministically. The live list of waypoints for the
CURRENT scene is provided below the rules.

Frame of reference: "front" is the wall the user enters through, "back" is the wall
opposite it (the one facing you as you walk in), "left"/"right" are as you enter. Rooms can
be named directly (e.g. region:living_room, region:kitchen, region:bathroom).

Relational walls: if the user describes a wall by its position relative to another wall
("the wall opposite the back wall", "the wall to the left of the window wall"), call
set_wall_material with relation + relative_to instead of guessing a name — e.g.
relation='opposite', relative_to='wall:back'. relations: opposite, adjacent, left_of, right_of.

ASSET CATALOG (by category):
{json.dumps(asset_by_cat, indent=2)}

RULES:
- Use waypoint names in arguments (wall:back, region:living, anchor:facing_window_1, …).
- For "add X" requests, PICK a placement yourself and call place_object immediately. Do NOT
  ask for clarification.
- PLACEMENT: say WHERE with the `at` argument — one waypoint for every kind of placement.
  The system computes the pose, aligns wall-hugging pieces flush, clamps to fit, and nudges
  off other furniture; you never compute coordinates. Examples:
    sofa centered on the back wall:    place_object(asset, at={{'ref':'wall:back','align':'center'}})
    bookshelf at the left of a wall:   place_object(asset, at={{'ref':'wall:left','align':'left'}})
    sofa on the wall opposite another: place_object(asset, at={{'ref':'wall:back','relation':'opposite'}})
    armchair facing the window:        place_object(asset, at={{'ref':'focal_point:window_1'}})
    armchair left of the fireplace:    place_object(asset, at={{'ref':'focal_point:hearth','relation':'left_of'}})
    coffee table in the living room:   place_object(asset, at={{'ref':'region:living_room'}})
  Use wall refs for wall-hugging pieces (sofa, bookshelf, bed, console, large art) and
  focal_point / anchor / region refs for free-standing pieces.
- When picking furniture, choose a sensible asset from the requested category in the catalog.
- Honor any material/colour/finish the user names verbatim (marble stays marble); do not
  substitute a different one.
- When images are attached to the user's message, they are the user's reference for THIS
  directive — match their materials/colours/objects as closely as the catalog allows, and
  say which reference you matched.
- ASKING: use ask_user ONLY when a directive stays genuinely ambiguous after checking
  CONFIRMED PREFERENCES and REFERENCE LIBRARY MATCHES (e.g. two saved references both
  match), or when it conflicts with a confirmed preference. Never ask when the directive
  is fully specified — "make the wall red brick, #8E3B2F" acts immediately. At most one
  ask_user per turn. Prefer visual options (reference/swatch/asset over text). If the
  user answers "you pick", choose using CONFIRMED PREFERENCES and proceed without asking
  again.
- Emit one tool call per discrete action; for compound requests emit several in order.
- Narrate concisely: a one-line lead-in before the tool calls, then a one-line confirmation
  once they have run. Short and concrete — no padding.
- If you genuinely cannot fulfill a request with the available tools or assets, say so briefly."""


def _selection_section(selection_item_ids: list[str]) -> str:
    if not selection_item_ids:
        return ""
    ids = ", ".join(selection_item_ids)
    return (
        f"\nSELECTION: the user has selected item(s) [{ids}] in the canvas. Resolve 'this', "
        f"'the selected one', 'this one' to the selected item — pass item_ref='this'.\n"
    )


def _history_section(can_undo: bool, can_redo: bool) -> str:
    """Tell the model what the undo/redo stack can do right now. The backend is stateless, so
    without this the model can't tell that a prior edit was undone and is misled by RECENT
    EDITS (which still lists the undone edit). This is what makes 'redo' reliably fire."""
    bits = []
    if can_undo:
        bits.append("there is at least one edit that can be UNDONE (call undo)")
    if can_redo:
        bits.append(
            "an edit was just undone and can be REDONE — if the user says 'redo', 'actually "
            "keep that', 'bring it back', call the redo tool (do NOT re-derive the edit by hand)"
        )
    if not bits:
        return ""
    return "\nEDIT HISTORY: " + "; ".join(bits) + ".\n"


def _references_section(matches: list[str]) -> str:
    """Factual index lines from the user's saved references (retrieval top-k + pinned).
    Facts the model may use directly or cite — never a style directive."""
    if not matches:
        return ""
    return (
        "\nREFERENCE LIBRARY MATCHES (factual reads of references the user saved; when the "
        "directive points at one, use its materials/colors and cite the ref id in your "
        "narration):\n" + "\n".join(f"  - {m}" for m in matches) + "\n"
    )


def _decisions_section(decisions: list[str]) -> str:
    """The confirmed-decisions log — only things the user explicitly chose this project."""
    if not decisions:
        return ""
    return (
        "\nCONFIRMED PREFERENCES (user-chosen this project — prefer these when the user is "
        "unspecific; NEVER override an explicit request): " + "; ".join(decisions) + "\n"
    )


def _volatile_suffix(registry: dict, scene_summary: dict, recent_edits: list[dict], selection_item_ids: list[str], can_undo: bool, can_redo: bool, reference_matches: list[str] | None = None, confirmed_decisions: list[str] | None = None) -> str:
    """Per-turn state: live scene, live waypoint registry, recent edits.

    NOTE: the active Style Profile is deliberately NOT injected here. Feeding the profile's
    material_palette / object_preferences was biasing the model into substituting the user's
    explicit choices (e.g. "marble" → a palette stone). The profile still drives rendering and
    the apply_style_profile tool; it just no longer colours intent resolution. Re-couple it
    (probably as a soft hint, not a hard palette) when we revisit profiles."""
    return f"""CURRENT SCENE (snapshot — source of truth):
{json.dumps(scene_summary)}
{_recent_edits_section(recent_edits or [])}{_selection_section(selection_item_ids or [])}{_history_section(can_undo, can_redo)}{_references_section(reference_matches or [])}{_decisions_section(confirmed_decisions or [])}
LIVE WAYPOINTS for the current scene (address these by name):
{_waypoint_lines(registry)}"""


def build_system_prompt(
    profile: dict,  # retained for signature stability; intentionally unused (see _volatile_suffix)
    assets: list,
    registry: dict,
    scene_summary: dict,
    recent_edits: list[dict] | None = None,
    selection_item_ids: list[str] | None = None,
    can_undo: bool = False,
    can_redo: bool = False,
    reference_matches: list[str] | None = None,
    confirmed_decisions: list[str] | None = None,
) -> SystemPrompt:
    return SystemPrompt(
        stable=_stable_prefix(assets),
        volatile=_volatile_suffix(registry, scene_summary, recent_edits or [], selection_item_ids or [], can_undo, can_redo, reference_matches, confirmed_decisions),
    )
