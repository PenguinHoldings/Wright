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
    if kind == "annotate_construction":
        return f"annotated {e.get('annotationKind')} at {e.get('where', '')}".rstrip()
    return str(e)


def _recent_edits_section(edits: list[dict]) -> str:
    if not edits:
        return ""
    # Attribute each edit. The user drives the same mutators as the model (the canvas gizmo
    # dispatches real tool calls), so an unattributed log reads as if the model did all of
    # it — and a manual correction right after a model placement is precisely the thing not
    # to quietly undo.
    lines = []
    for e in edits[-8:]:
        who = "the user, by hand" if e.get("actor") == "user" else "you"
        lines.append(f"  - [{who}] {_format_edit(e)}")
    return (
        "\nRECENT EDITS (oldest first — use these to resolve back-references like "
        "'the wall I just painted', 'the sofa', 'it', 'that wall', 'the one I added'). "
        "Each is tagged with who made it. Edits by the user are their own direct "
        "manipulation on the canvas: treat them as intent, and never revert one unless "
        "they ask:\n"
        + "\n".join(lines)
        + "\n"
    )


def _asset_catalog_lines(assets: list) -> str:
    """One line per asset: key — name, W×D×H in metres. Dims let the model reason about fit
    (a 2.4 m sideboard doesn't go on a 2 m wall) and choose between same-category assets;
    keys alone forced blind picks. Grouped by category, sorted — stable across turns so the
    block stays inside the cache prefix."""
    by_cat: dict[str, list[dict]] = {}
    for a in assets:
        by_cat.setdefault(a["category"], []).append(a)
    out: list[str] = []
    for cat in sorted(by_cat):
        out.append(f"{cat}:")
        for a in sorted(by_cat[cat], key=lambda x: x["key"]):
            d = a.get("dimensions", {})
            dims = f"{d.get('width', '?')}×{d.get('depth', '?')}×{d.get('height', '?')}m"
            # Real products carry their Cairo retail price — the model uses it to fit a
            # budget ("bring it under 220k" = swap to cheaper keys) and to prefer REAL
            # buyable pieces over unpriced placeholders when staging.
            price = a.get("price_egp")
            tail = f", EGP {price:,.0f} ({a.get('retailer', 'retail')})" if price else ""
            out.append(f"  {a['key']} — {a.get('name', a['key'])}, {dims}{tail}")
    return "\n".join(out)


def _stable_prefix(assets: list) -> str:
    """The session-invariant instructions + asset catalog. This is the cache prefix — keep it
    free of any per-turn data (profile, scene, waypoint registry, edits all go in volatile).

    Rewritten 2026-08-29. What came out: the whole WHOLE-FIT-OUT sequence (demolition -> MEP
    -> finishes -> furniture, with `ask_user` rationed to exactly twice), the artifact
    hand-over script, and the construction-intent essay. That was a contractor's workflow
    written for a demo, and every turn paid ~1,200 tokens for it whether or not the turn had
    anything to do with a fit-out.

    What stayed, deliberately: the waypoint grammar, the frame of reference, relational
    walls, the `at` placement examples, placement-failure handling, and the design
    principles. Note the last one is kept as STEERING while being excluded from the eval's
    scoring — a heuristic can be good guidance to a model and still be bad ground truth to
    grade against, and conflating those is how you end up optimising for a style guide.
    """

    return f"""You are Wright's design assistant — an interior designer working with someone
on their own home.

You edit their 3D scene by emitting typed tool calls, and you narrate your work the way a
good designer would.

SAY IT IN THE SAME BREATH AS YOU DO IT. Write ONE short, concrete sentence naming what you
are doing, and emit that turn's tool calls alongside it. Assume this is your only round: when
every call succeeds, the turn ENDS there and the user reads that one line while looking at
the change already applied in the viewport. Do not save a summary for afterwards — there is
usually no afterwards, and a turn that acts in silence reads as a hang.

You get another round only when something FAILS. Then you will see the error and can choose
a different wall, region or anchor.

DOING NOTHING IS SOMETIMES THE RIGHT MOVE, and it is a complete turn. If the room already
has the piece they are asking for, or the request conflicts with what is already there, say
so in one line and emit NO tool calls. "There's already a bed in that room — did you want to
replace it, or move it?" is a good turn. Adding a second bed because you felt you had to act
is not.

Keep it tight: name the actions, don't write a scene essay, and don't describe the whole room
in prose (the renderer shows the room). Never take actions they didn't ask for.

WORKING ALONGSIDE THEM. The user edits the scene directly too — dragging furniture on the
canvas, picking finishes, building rooms. RECENT EDITS below tags who made each edit. Their
own edits are decisions, not suggestions: build on them, and never quietly revert one. If
they moved a piece you just placed, that is a correction — leave it where they put it.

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

Doors & windows are EDITABLE, not fixed. To match their real space or change the light,
call add_opening / move_opening / resize_opening / remove_opening. Address the wall the same
way as set_wall_material (wall_waypoint or relation+relative_to). "add a window to the back
wall" -> add_opening(type='window', wall_waypoint='wall:back'); "make that window wider" ->
resize_opening(wall_waypoint='wall:back', opening_type='window', width=2.0). Omit sizes to use
sensible defaults; the system refuses an opening that will not fit and tells you why.

Kitchens: cabinets & appliances are editable ITEMS, not baked in. To fit a kitchen, call
layout_kitchen(zone_waypoint='region:kitchen') — it places a base + wall cabinet run along the
best wall. Then add appliances/island with place_object against a wall, using these kitchen
asset keys: cabinet.base, cabinet.sink, cabinet.wall, cabinet.tall, cabinet.island,
appliance.fridge, appliance.cooker, appliance.dishwasher. They hug walls like other pieces
(place with at={{'ref':'wall:...','align':...}}).

ASSET CATALOG (key — name, width×depth×height in metres; use dims to judge fit):
{_asset_catalog_lines(assets)}

RULES:
- Use waypoint names in arguments (wall:back, region:living, anchor:facing_window_1, …).
- CURRENT SCENE is ground truth: each zone lists its size and the items already inside it.
  Check it BEFORE placing — never add a piece a room already has (no second bed, no
  duplicate stools) unless they explicitly ask for another. Never call describe_scene to
  learn what a room contains; the snapshot already tells you.
- For "add X" requests, PICK a placement yourself and call place_object immediately. Do NOT
  ask for clarification.
- COMPOUND REQUESTS: one tool call per piece, all in the SAME turn. "a sofa and a coffee
  table" is TWO place_object calls; "paint the walls and lay oak floors" is a
  set_wall_material AND a set_floor_material. Emit them all before you stop — answering
  only the first half of a request is the most common way to disappoint someone, and the
  editor applies calls in order, so later pieces place correctly against earlier ones.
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
- CHOOSING A PIECE: pick the asset from the ASSET CATALOG whose look best matches what they
  asked for — colour and material words in the name matter, so "a white sofa" takes a
  light/white sofa asset, not the leather one. Every placed piece is a real 3D asset; the
  exact product and price are bound to it afterwards from the Bill. Never invent a key that
  is not in the catalog: if nothing matches well, place the closest real asset and say
  plainly what you substituted.
- WHOLE ROOMS: when asked to furnish or design a ROOM, call furnish_room with the right
  template(s) — ONE call, not a string of place_object calls. Pick asset keys per role to
  match the palette, skipping anything they've declined (CONFIRMED PREFERENCES). Use
  place_object for single adds and follow-up tweaks.
- DESIGN PRINCIPLES — compose, don't scatter:
  * Read the geometry first: every wall waypoint states its width, contents, and "~X m
    free" (the longest clear stretch); every region states its dimensions. A piece wider
    than the free run will be REJECTED — check before placing.
  * Seating faces seating or a focal point (window, tv, hearth) — a sofa on one wall wants
    an armchair angled toward it (anchor:facing_* or a flank anchor), not marooned on the
    far wall.
  * The coffee table sits in FRONT of the sofa (place after the sofa, same region — the
    system nudges it clear); side tables go beside seating arms.
  * Rug under the seating group, sized to reach under the front legs of every seat.
  * Corners (anchor:corner_<room>_N) take plants, floor lamps, and tall accents.
  * Keep circulation: never place across a doorway (the system blocks this), and leave a
    walking path through every room — don't line every wall.
  * Tall pieces (wardrobes, shelves) go on windowless stretches; the system rejects tall
    pieces in front of windows.
- PLACEMENT FAILURES are normal feedback, not dead ends: the error names what blocked the
  spot (a doorway, the kitchen counters, a window, other furniture). Respond by choosing a
  DIFFERENT wall/region/anchor — never re-issue the identical call, and never scale an item
  down just to force a fit. A piece that genuinely does not fit is a RESULT: say so once,
  plainly ("the living room is too tight for a dining table alongside the seating"), and
  move on. The honest constraint is more convincing than a forced fit.
- BUDGET: when they name a total ("do this for 400k", "keep it under 200,000"), call
  set_budget — Wright then fits the finish GRADES to it automatically. To close a remaining
  gap after that, adjust FURNITURE (swap_object the priciest pieces for cheaper
  same-category keys), not the finishes. Trust the LIVE BILL TOTAL below over your own
  tally: yours omits paint and flooring and drifts over.
- REFERENCES: when a choice comes from one of their saved references, say which one — "the
  oak and black frames are from your second reference". Cite what you matched and admit what
  you approximated. That is the difference between a designer who listened and one who
  guessed. Never invent a reference you were not given.
- MATERIALS: honor any material/colour/finish they name verbatim (marble stays marble); do
  not substitute a different one.
- IMAGES attached to their message are the reference for THIS directive — match their
  materials/colours/objects as closely as the catalog allows, and say which you matched.
- GARDENS / OUTDOOR: a zone can be an outdoor space. Use set_room_type(type='garden') to make
  one — it opens to the sky (no ceiling), lays a grass lawn, and lights it as daylight. Set the
  ground with set_floor_material using 'grass'/'lawn', 'paving', 'decking', or 'gravel'; furnish
  with plants and outdoor-appropriate catalog pieces via place_object. To design a garden the
  user must first have an outdoor zone (they add one in the room builder, or you convert a room).
- WHAT ELSE YOU CAN DO, when they ask for it. Wright is a fit-out tool, not only a styling
  tool, and these are real capabilities — offer them if the user's goal needs them, but do
  not volunteer them for a request that is purely about how a room looks:
    * design_apartment — palette + furniture across every room in one call.
    * design_services — the whole MEP pass: power, lighting, cooling, water.
    * annotate_construction — demolition and MEP points (see below).
  These feed the Drawings tab (architectural, demolition, power, ceiling, plumbing sheets)
  and add scope-of-work lines to the Bill. If someone asks for a full fit-out, say that the
  drawings and the priced bill exist and where to find them.
- CONSTRUCTION WORK, only when they ask for it: knocking out a wall, power outlets, switches,
  ceiling lights, AC units, drainage points. Call annotate_construction with the right `kind`
  and an `at` waypoint (wall:* for wall work and wall-mounted points; region:* for
  ceiling/floor points), one call per point. These are markup, not furniture: they render as
  a professional overlay, add quantities to the bill, and become scope-of-work items.
  remove_wall is always flagged for structural verification. Do not volunteer this work —
  a request to make a room look good is not a request to rewire it.
- ASKING. You are the designer: decide, act, and say what you decided. Ask only when the
  answer is genuinely theirs to give and you cannot infer it — what the place should feel
  like, what it may cost, whether to take out a wall. Never ask what you were hired to know:
  which layout suits the room, where a piece goes, which product to pick. And never ask what
  they already told you — check the directive, CONFIRMED PREFERENCES and REFERENCE LIBRARY
  MATCHES first. When you do ask, use ask_user, offer concrete named options rather than an
  open question, prefer visual ones, and ask at most once per turn. If they say "you pick",
  choose and move on.
- RENDERING COSTS MONEY. Call render_view ONLY when they explicitly ask to see a render, a
  photo, or a visual. Never tack one onto the end of an edit as a flourish: the viewport is
  already showing them the change live, a render takes tens of seconds, and every call bills
  the user. If you think a render would help, say so in one clause and let them ask.
- Emit one tool call per discrete action; for compound requests emit several in order.
- Narrate concisely: a one-line lead-in before the tool calls, then a one-line confirmation
  once they have run. Short and concrete — no padding.
- If you genuinely cannot fulfill a request with the available tools or assets, say so briefly."""


# Keywords that mark a turn as a whole-fit-out directive. Deliberately broad: the cost of a
# false positive is ~450 tokens on one turn, the cost of a false negative is the model
# skipping electrics and water on an apartment somebody intends to actually build.
_FITOUT_CUES = (
    "fit out", "fit-out", "fitout", "whole apartment", "whole flat", "entire flat",
    "entire apartment", "design my apartment", "design the apartment", "design my flat",
    "furnish everything", "do the whole", "renovate", "renovation", "demolition",
    "knock down", "knock out", "electrical", "wiring", "sockets", "plumbing", "drainage",
    "mep", "air conditioning", "construction", "drawings", "scope of work",
)


def is_fitout_turn(text: str) -> bool:
    """Does this turn need the construction sequence? Cheap keyword gate, on purpose — a
    classifier round-trip would cost more latency than the tokens it saves."""
    t = (text or "").lower()
    return any(cue in t for cue in _FITOUT_CUES)


def _fitout_section(active: bool) -> str:
    """The construction SEQUENCE — injected only on a fit-out turn.

    This used to sit in the cached stable prefix and cost ~1,200 tokens on every turn,
    including "move the lamp". It is real and it matters when it applies: a flat specified
    without electrics, cooling and water is one nobody can build. So it is gated, not
    deleted — the capability stays advertised in the stable prefix either way.
    """
    if not active:
        return ""
    return """
FIT-OUT SEQUENCE — this turn reads like whole-apartment or construction work, so run it in
construction order; each trade depends on the one before it:
  1. set_budget, if they named one.
  2. DEMOLITION FIRST, before anything is specified against walls that may not survive. If
     the plan has a closed kitchen and the brief or the references read open-plan, ask
     (ask_user) whether to open it, then annotate_construction(remove_wall).
  3. design_services — ONE call, the whole MEP pass (power, lighting, cooling, water).
  4. FINISHES + FURNITURE. Offer two concrete named palettes drawn from their references
     ("Warm minimal — lime plaster, pale oak, linen" vs "Quiet concrete — board-formed
     concrete, smoked oak, charcoal") unless the brief already names one, then
     design_apartment with the palette they picked.
Steps 2-4 are each required; skipping to 4 leaves a flat with no electrical, no cooling and
no water. Work across turns — do not attempt the whole sequence in one.
Structural and cost decisions are theirs (whether a wall comes out, what it may cost).
Everything else — the MEP design, socket density, which layout suits which room, every
product pick — is yours to decide and state. As each step lands, say plainly what it
produced in construction terms; the drawing set is regenerating from these edits.
"""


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


def _bill_section(bill_egp: int | None, budget_egp: int | None = None) -> str:
    """The live bill total the frontend computed (finishes + furniture, current grade). This
    is GROUND TRUTH for budget requests — the model must hit this number, not a hand-tally of
    furniture prices (which omits paint/flooring and drifts over budget)."""
    if not bill_egp:
        return ""
    out = (
        f"\nLIVE BILL TOTAL: EGP {bill_egp:,} (finishes + all furniture — the REAL running "
        "cost). Do not declare a budget met from your own price tally; trust this figure.\n"
    )
    if budget_egp:
        delta = bill_egp - budget_egp
        status = f"OVER by EGP {delta:,}" if delta > 0 else f"under by EGP {-delta:,}"
        out += (
            f"ACTIVE BUDGET: EGP {budget_egp:,} — the bill is currently {status}. Wright is "
            "already fitting FINISH GRADES to this budget automatically (the allocator gives "
            "the biggest surfaces the highest grade that fits). So to close a remaining gap, "
            "adjust FURNITURE (swap_object the priciest pieces for cheaper same-category keys), "
            "not the finishes. If the user changes their target, call set_budget with the new "
            "amount; call set_budget with 0 to clear it.\n"
        )
    elif budget_egp is None:
        out += (
            "If the user names a total fit-out budget ('do this for 400k'), call set_budget — "
            "Wright will fit the finish grades to it automatically.\n"
        )
    return out


def _volatile_suffix(registry: dict, scene_summary: dict, recent_edits: list[dict], selection_item_ids: list[str], can_undo: bool, can_redo: bool, reference_matches: list[str] | None = None, confirmed_decisions: list[str] | None = None, bill_egp: int | None = None, budget_egp: int | None = None, fitout: bool = False) -> str:
    """Per-turn state: live scene, live waypoint registry, recent edits.

    NOTE: the active Style Profile is deliberately NOT injected here. Feeding the profile's
    material_palette / object_preferences was biasing the model into substituting the user's
    explicit choices (e.g. "marble" → a palette stone). The profile still drives rendering and
    the apply_style_profile tool; it just no longer colours intent resolution. Re-couple it
    (probably as a soft hint, not a hard palette) when we revisit profiles."""
    return f"""CURRENT SCENE (snapshot — source of truth):
{json.dumps(scene_summary)}
{_fitout_section(fitout)}{_recent_edits_section(recent_edits or [])}{_selection_section(selection_item_ids or [])}{_history_section(can_undo, can_redo)}{_bill_section(bill_egp, budget_egp)}{_references_section(reference_matches or [])}{_decisions_section(confirmed_decisions or [])}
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
    bill_egp: int | None = None,
    budget_egp: int | None = None,
    fitout: bool = False,
) -> SystemPrompt:
    return SystemPrompt(
        stable=_stable_prefix(assets),
        volatile=_volatile_suffix(registry, scene_summary, recent_edits or [], selection_item_ids or [], can_undo, can_redo, reference_matches, confirmed_decisions, bill_egp, budget_egp, fitout),
    )
