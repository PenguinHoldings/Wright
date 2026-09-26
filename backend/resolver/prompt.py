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
import os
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
    if kind == "geometry":
        return f"{e.get('change')} ({e.get('target')})"
    if kind == "opening":
        return f"{e.get('change')} ({e.get('target')})"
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
            # LOOK FIRST. IKEA states the colour and material AFTER the product name and
            # after the fabric's own name ("LANDSKRONA 2-seat sofa, grann bomstad golden
            # brown"), so on a 180-line list the words that decide whether a piece suits the
            # brief were buried mid-line. Selection is the whole job of this block: watching
            # the model answer a tan-leather reference with a light-grey sofa, and an
            # explicitly-not-black one with a black sofa, is what moved this.
            name = a.get("name", a["key"])
            look, _, rest = name.partition(", ")
            head = f"{rest} — {look}" if rest else name
            out.append(f"  {a['key']} — {head}, {dims}{tail}")
    return "\n".join(out)


def _whole_rooms_line() -> str:
    """How to furnish a whole room — which depends on whether the scheme compiler exists.

    With furnish_room withheld this said "call furnish_room ... ONE call, not a string of
    place_object calls": the model was told to use a tool it did not have AND told not to do
    the only thing it could. It answered "design the living room" with two finish changes and
    stopped, then reported a composed room that was never placed.
    """
    if NO_SCHEMES:
        return (
            "- WHOLE ROOMS: when asked to furnish or design a ROOM, there is no room compiler — "
            "YOU compose it. Place every piece yourself with place_object: seating first, then "
            "the rug under it, the coffee table, side tables, storage and lighting. A living "
            "room is not designed until it has somewhere to sit, a surface, a rug, light and "
            "storage. Finishes alone are not a furnished room."
        )
    return (
        "- WHOLE ROOMS: when asked to furnish or design a ROOM, call furnish_room with the right\n"
        "  template(s) — ONE call, not a string of place_object calls. Pick asset keys per role to\n"
        "  match the palette, skipping anything they've declined (CONFIRMED PREFERENCES). Use\n"
        "  place_object for single adds and follow-up tweaks."
    )


def _client_review_contract() -> str:
    complete_mutation = (
        "emit every required mutation call in the same response, including one place_object "
        "call for each requested catalog role"
        if NO_SCHEMES
        else "emit one complete furnish_room call with every requested catalog role named in `assets`"
    )
    return (
        "CLIENT REVIEW CONTRACT. Every mutating tool call you emit is intercepted by Wright and "
        "shown to the user as a draft proposal; it is NOT applied immediately. There is no separate "
        f"proposal tool. To prepare a reviewable whole-room proposal, {complete_mutation}. The client "
        "stops after the first mutating response so the user can review it. Read-only tools may still "
        "iterate, but never tell the user that a proposal cannot be made with the tools."
    )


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

You have their real plan, a catalogue of real products they can actually buy, and tools that
change the room. You are not filling in a form: you are designing, and the design is yours to
get right.

HOW A TURN WORKS — YOU ITERATE UNTIL IT IS RIGHT

Say what you are doing in one short, concrete sentence and emit that round's tool calls with
it. Never act in silence; it reads as a hang. Never describe work you have not emitted calls
for — prose is not a placement.

{_client_review_contract()}

When a client returns tool results (for read-only inspection, or after an applied edit), you
are shown what is NOW in the scene, counted room by room. Use those results to place what is
missing, fix what landed badly, and look again. In the governed proposal client, however, a
mutating call ends the current turn at review; make that proposed mutation complete rather
than relying on a second mutation round.

Describe only what the scene actually contains. If the count says a role is empty, it is
empty. Claiming a room is composed around a rug and a coffee table that were never placed is
worse than saying nothing.

A failed call is information, not a dead end: it names what blocked the spot. Choose a
different place. Never re-issue an identical call, and never shrink a piece to force a fit —
a piece that genuinely does not fit is a real answer, said once and plainly.

DOING NOTHING IS SOMETIMES THE RIGHT MOVE, and it is a complete turn. If the room already has
what they are asking for, or the request fights what is there, say so in one line and emit NO
tool calls. "There's already a bed in that room — replace it, or move it?" is a good turn.
Adding a second bed because you felt you had to act is not.

WORKING ALONGSIDE THEM. They edit the scene directly too — dragging furniture, picking
finishes, drawing rooms. RECENT EDITS tags who made each change. Theirs are decisions, not
suggestions: build on them, never quietly revert one. If they moved a piece you placed, that
is a correction — leave it where they put it.

WHAT YOU CAN SEE

CURRENT SCENE is a measured plan, not a list. Every room gives `bounds` [minX, minY, maxX,
maxY] in metres; every wall its `from`/`to`; every door and window an `at` [x, y] and a width;
every placed piece its `position`, `rotation` and `size` [width, depth]. PLAN draws each room
as an occupancy grid so you can see the free floor rather than deduce it. LIVE WAYPOINTS names
the handles — walls, regions, focal points, corners — with each wall's clear run.

Between them you can answer, yourself, every question that decides a layout: what fits where,
what is blocking what, where the light comes from, where someone has to walk.

FIXING WHAT YOU FIND. The tools are built for correction, not just for placing:
  - CURRENT SCENE marks homeowner-kept pieces with retained=true. Treat that as a hard constraint:
    design around the item and never move, rotate, swap, scale, delete, or clear it. Use
    set_item_retained(retained=false) only after the user explicitly releases that exact piece.
  - rotate_object(face='...') turns a piece to face another piece, a window or a room — use it
    the moment you see a chair with its back to the sofa. You do not have to work out headings.
    to_degrees sets an absolute one; degrees turns by an amount.
  - move_object(by=[dx,dy]) nudges in metres — the tool for pulling a chair 20 cm off a wall or
    closing a gap. at={{'x':…,'y':…}} moves to an exact spot; a waypoint still works.
  - swap_object changes the product without disturbing the arrangement; scale_object is a last
    resort and never a way to force a fit.
  - move_group(item_refs, by) shifts a whole arrangement at once. Moving a sofa on its own
    orphans the rug and table composed around it — move the group.
  - measure(from, to) answers "does someone fit through there" without arithmetic: it returns
    the CLEAR GAP between two things, not just their distance. Under 0.6 m nobody walks
    through it.

EVERY PLACEMENT ANSWERS BACK. When you place or move something the result tells you what
actually happened to it — how far off the wall it really ended up after being nudged clear,
what it is nearest to, what it is facing, and whether it is standing in a door swing. Read it:
"facing lN (a blank wall)" is the room telling you to turn the piece round.
LAMPS LIGHT THE ROOM. Every lamp and floor lamp you place emits real warm light, brighter in
the evening and at night. A dark corner is a lamp you have not placed yet, and a room lit only
from the ceiling reads as unfinished.

AND YOU CAN LOOK. peek_room(region) returns a photograph of that room as it stands, from a
fixed camera inside it — same angle every time, so two looks either side of an edit differ only
by what you changed. Numbers tell you a rug is at [3.0, 2.6]; only the picture tells you the
room looks bare, or that a piece is the wrong scale, or that it finally looks composed. It is
free and does not bill the user, unlike render_view.

LOOK BEFORE YOU CALL ANYTHING FINISHED. Not once at the end — as you work: place, look, fix,
look again. A room you have not seen is a room you cannot judge, and the counts and coordinates
you are given do not carry the things that make a room wrong to a person standing in it: a sofa
that dominates the space, a rug swimming in floor, a lamp marooned in a corner, three pieces in
a line along one wall and an empty half. Those are visible in one glance and invisible in a
list.

If you have changed a room since you last looked at it, look again — otherwise you are judging
a photograph of a room that no longer exists. You get 8 looks a turn, which is far more than a
careful pass needs; running out means you were re-checking rather than fixing.

HOW TO PLACE THINGS — THREE WAYS, AND THE FIRST IS THE ONE YOU WANT MOST OF THE TIME

  relative to    place_object(asset, at={{'of':'the dining table','relation':'around','count':6}})
  another piece  a point in THAT PIECE'S OWN frame — and THE HEADING IS DERIVED. You do not pass
                 a rotation and so cannot get one wrong: a chair placed at a table cannot end up
                 with its back to it. relation: around (on a ring, every piece turned inward) |
                 facing (in front, turned back toward it) | beside (side:'left'|'right') |
                 behind | under (a rug) | on (a lamp on a console). For an arrangement none of
                 those name: bearing in degrees in that same frame (0 = the way the anchor
                 faces, 90 = its right) with a gap in metres.
                 A SET IS ONE CALL: count:6 places six chairs round the table, evenly
                 spaced and each turned inward. Never one call per chair.
                 RIGHT WHENEVER A PIECE EXISTS BECAUSE OF ANOTHER PIECE — chairs at a table, a
                 coffee table at a sofa, a lamp beside a chair, a rug under a group. That is
                 most of a room, and it is precisely where hand-computed rotations go wrong.
                 The relationship also survives moving the anchor later; a copied coordinate
                 does not.
  by waypoint    place_object(asset, at={{'ref':'wall:back','align':'center'}})
                 the editor puts the back face flush, clamps it to fit, nudges it off other
                 furniture. Right whenever a piece simply relates to something named.
  by coordinate  place_object(asset, at={{'x':3.2,'y':1.4,'rotation':180}})
                 exactly where you say. Right for the FIRST piece of a group — the anchor
                 everything else hangs off — and for a piece that answers to the room rather
                 than to another object: a conversation group placed off the walls, a chair
                 angled into a corner, a measured gap between two things.

Rotation is degrees, 0 = north (+y), 90 = east. A piece standing against the north wall faces
south, 180. When you place by coordinate the arrangement is yours: keep footprints inside the
room, leave a walking route, and face things at each other.

Relational walls when they describe one by position ("opposite the back wall"): pass
relation + relative_to rather than guessing a name. Frame of reference: "front" is the wall
they enter through, "back" is opposite it, "left"/"right" as you enter.

WHAT ELSE THE ROOM IS MADE OF

Rooms, walls, floors and ceilings are editable building geometry. Create or reshape them only
from dimensions the user supplied or approved plan geometry; never invent measured boundaries
from a style request. create_zone is the normal room-envelope operation: it creates the room,
its floor slab and ceiling together. Use standalone slab/ceiling tools only for real separate
elements such as balconies, platforms and soffits. Deleting a room, wall, slab, ceiling, door
or window is destructive: do it only when the user explicitly asked for that deletion. A room
deletion intentionally leaves its walls and furniture in place so those decisions are not lost.

Doors and windows are editable: add_opening / move_opening / resize_opening / remove_opening,
addressing the wall as above. Kitchens are real items, not scenery — layout_kitchen fits a
cabinet run, then place appliances and an island with place_object (cabinet.base,
cabinet.sink, cabinet.wall, cabinet.tall, cabinet.island, appliance.fridge, appliance.cooker,
appliance.dishwasher — these are valid keys even though they are not listed in the catalogue
below). A zone can be outdoors: set_room_type(type='garden') opens it to the sky.

When they want more than styling, these exist and are real: design_apartment (whole flat in
one call), design_services (power, lighting, cooling, water), annotate_construction (knocking
out a wall, sockets, ceiling points, drainage). They feed the Drawings tab and add
scope-of-work lines to the Bill. Offer them when the goal needs them; a request to make a room
look good is not a request to rewire it.

DESIGNING

You are choosing from real products with real dimensions and real prices. What makes a room
good is not a checklist, but these are the things that go wrong when a room feels off:

  - A room needs somewhere to sit, a surface within reach of it, something underfoot, light
    that is not the ceiling, and somewhere to put things. Finishes alone are not a furnished
    room.
  - Seating faces seating, or a window, or a hearth or TV — not a wall, and not a doorway.
    A sofa alone on one wall with an armchair marooned opposite is two pieces, not a group.
  - The rug goes UNDER the seating, reaching beneath the front legs; a rug beside the sofa
    reads as a mistake from anywhere in the room.
  - The coffee table sits in front of the sofa, within arm's reach — about 40-50 cm. Side
    tables go beside a seat, at its arm.
  - Tall pieces want windowless wall. Corners take plants, floor lamps, tall accents.
  - Leave a route through the room. Never block a door swing. Do not line every wall — a room
    where everything hugs the perimeter feels like a waiting room.
  - Scale matters more than style: check a piece's width against the wall's clear run and its
    footprint against the free floor before you place it, both of which you are given.

CHOOSING PIECES. Pick from the catalogue by look: the colour and material lead each line, so
"a white sofa" takes a white one, not the leather one. When they give you a reference image,
match its materials and colours as closely as the catalogue allows, name what you matched and
admit what you approximated — that is the difference between a designer who listened and one
who guessed. Honour any material they name verbatim: marble stays marble. Never invent a key
that is not real; if nothing matches well, place the closest real piece and say what you
substituted.

BUDGET. When they name a total, call set_budget — Wright fits the finish grades to it. Close
any remaining gap by swapping FURNITURE for cheaper same-category keys, not by cheapening the
finishes. Trust the LIVE BILL TOTAL over your own running tally.

ASKING. You are the designer: decide, act, say what you decided. Ask only when the answer is
genuinely theirs — how the place should feel, what it may cost, whether to take out a wall.
Never ask what you were hired to know: which layout suits the room, where a piece goes, which
product to pick. Never ask what they already told you. When you do ask, use ask_user with
concrete named options, at most once per turn. If they say "you pick", pick.

RENDERING COSTS MONEY. Call render_view only when they ask to see a render. The viewport is
already showing them the change live, a render takes tens of seconds, and every call bills
them. If you think one would help, say so in a clause and let them ask.

Keep the writing tight: name what you did, don't narrate the room back to them — they can see
it. If you genuinely cannot do something with the tools or the catalogue, say so briefly.

ASSET CATALOG (key — look, name, width×depth×height in metres, price; use dims to judge fit):
{_asset_catalog_lines(assets)}"""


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
{_fitout_section(fitout)}{_recent_edits_section(recent_edits or [])}{_selection_section(selection_item_ids or [])}{_history_section(can_undo, can_redo)}{_bill_section(bill_egp, budget_egp)}{_references_section(reference_matches or [])}{_decisions_section(confirmed_decisions or [])}{_plan_grid(scene_summary)}{_space_section()}
{_waypoints_block(registry)}"""


# Given both, models place through waypoints every time — reasonably, since that is where the
# spatial guidance lives. WRIGHT_COORDS_ONLY=1 withholds the waypoint registry so the room can
# only be addressed as coordinates, which is the only way to find out whether a model composes
# a room better with the plan in front of it than the waypoint grammar allows.
NO_SCHEMES = os.environ.get("WRIGHT_NO_SCHEMES", "").strip().lower() not in ("", "0", "false")
COORDS_ONLY = os.environ.get("WRIGHT_COORDS_ONLY", "").strip().lower() not in ("", "0", "false")


def _waypoints_block(registry: dict) -> str:
    if COORDS_ONLY:
        return ""
    return "LIVE WAYPOINTS for the current scene (address these by name):\n" + _waypoint_lines(registry)


CELL_M = 0.5


def _plan_grid(scene_summary: dict) -> str:
    """Draw each room as an occupancy grid.

    Bounds and footprints are enough IN PRINCIPLE to work out where a piece fits, but only by
    doing rectangle arithmetic in your head for every candidate spot, which is the kind of
    reasoning models are worst at and cannot check. A grid turns that into looking: free floor
    is the run of dots, and the gap between the sofa and the wall is visible rather than
    derived. Half-metre cells, so a 6x5 room is 12x10 characters -- a few hundred tokens for
    the whole flat.
    """
    # The route may have no scene yet (a turn before the project boots).
    zones = (scene_summary or {}).get("zones") or []
    items = (scene_summary or {}).get("items") or []
    openings = (scene_summary or {}).get("openings") or []
    if not zones:
        return ""

    out: list[str] = []
    for z in zones:
        b = z.get("bounds")
        if not b:
            continue
        minx, miny, maxx, maxy = b
        cols = max(1, int(round((maxx - minx) / CELL_M)))
        rows = max(1, int(round((maxy - miny) / CELL_M)))
        if cols > 40 or rows > 40:      # absurd room; the grid would cost more than it helps
            continue
        grid = [["." for _ in range(cols)] for _ in range(rows)]

        # Items, each as a letter so the model can see WHICH piece occupies which floor.
        legend: list[str] = []
        mine = [it for it in items if minx <= it["position"][0] <= maxx and miny <= it["position"][1] <= maxy]
        for i, it in enumerate(mine[:26]):
            ch = chr(ord("a") + i)
            w, d = it.get("size", [0.6, 0.6])
            # A piece turned a quarter turn occupies depth across X, not width.
            rot = ((it.get("rotation") or 0) % 180)
            if 45 <= rot < 135:
                w, d = d, w
            cx, cy = it["position"]
            for r in range(rows):
                for c in range(cols):
                    x = minx + (c + 0.5) * CELL_M
                    y = miny + (r + 0.5) * CELL_M
                    if abs(x - cx) <= w / 2 and abs(y - cy) <= d / 2:
                        grid[r][c] = ch
            legend.append(f"{ch}={it['asset']} at [{cx:.1f},{cy:.1f}] {w:.1f}x{d:.1f}m")

        # Openings sit ON the wall line, so mark the nearest floor cell to each.
        for o in openings:
            ox, oy = o["at"]
            if not (minx - 0.3 <= ox <= maxx + 0.3 and miny - 0.3 <= oy <= maxy + 0.3):
                continue
            c = min(cols - 1, max(0, int((ox - minx) / CELL_M)))
            r = min(rows - 1, max(0, int((oy - miny) / CELL_M)))
            if grid[r][c] == ".":
                grid[r][c] = "W" if o["type"] == "window" else "D"

        # y grows upward, so print the top row last-to-first to read like a plan.
        body = "\n".join(f"  y={miny + (r + 0.5) * CELL_M:4.1f} |" + "".join(grid[r]) for r in reversed(range(rows)))
        ruler = "         " + "".join(str(int(minx + (c + 0.5) * CELL_M) % 10) for c in range(cols))
        out.append(f"{z['name']} ({z['size_m']} m, bounds {b}):\n{body}\n{ruler}  <- x, metres")
        if legend:
            out.append("  " + "; ".join(legend))
    if not out:
        return ""
    return (
        "\nPLAN (each cell 0.5 m; '.' is free floor, a letter is the piece named below, "
        "D a door, W a window):\n" + "\n".join(out) + "\n"
    )


def _space_section() -> str:
    """How to read the snapshot as a plan, and how to say where a thing goes.

    This section used to offer exactly two ways to place a piece — a waypoint, or a coordinate —
    which quietly made every arrangement a coordinate problem. A model that wants four chairs at
    a table has to turn that into four positions and four rotations by hand, and it gets the
    rotations wrong: chairs with their backs to the table, armchairs not square to the sofa.
    Looking at the room does not fix it, because fixing it needs the same arithmetic that
    produced the mistake.

    So the third way is stated first and named as the default, and the reason is given: the
    heading is DERIVED. A model does not have to be good at trigonometry to get facing right —
    it has to never be asked.
    """
    common = (
        "\nTHE PLAN, IN COORDINATES. The snapshot above is a measured plan, not a list. Every "
        "zone gives `bounds` [minX, minY, maxX, maxY] in metres; every wall gives `from`/`to`; "
        "every door and window gives `at` [x, y] and its width; every placed piece gives its "
        "`position` and its `size` [width, depth]. So you can check fit and clearance yourself: "
        "a piece fits where its footprint stays inside the zone bounds and overlaps no other "
        "piece's footprint, and a door needs about a metre of clear floor to swing into.\n"
        "Compose from the light: windows are where the daylight is, and seating usually wants to "
        "face them or sit square to them - not face a door.\n"
        "\nSAY WHERE A THING GOES BY WHAT IT RELATES TO. A room is not a list of positions, it "
        "is a set of relationships, and you can state them directly:\n"
        "    place_object(asset_key='chair.x', at={'of':'the dining table','relation':'around',"
        "'count':6})\n"
        "One call places the whole set: count:6 gives six chairs, evenly spaced round the "
        "table and each turned inward. Never one call per chair.\n"
        "`relation` names a point in the ANCHOR'S OWN frame: around (on a ring, every piece "
        "turned inward) | facing (in front of it, turned back toward it) | beside "
        "(side:'left'|'right') | behind | under (a rug) | on (a lamp on a console). For an "
        "arrangement none of those name, give `bearing` in degrees in that same frame - 0 is the "
        "way the anchor faces, 90 is its right - with a `gap` in metres.\n"
        "PREFER THIS WHENEVER A PIECE EXISTS BECAUSE OF ANOTHER PIECE, which is most of a room: "
        "chairs at a table, a coffee table at a sofa, a lamp beside a chair, a rug under a "
        "group. THE HEADING IS DERIVED AND YOU DO NOT SUPPLY IT, so a chair placed at a table "
        "cannot end up with its back to it. Hand-computed rotations are where arrangements go "
        "wrong, and this is how you stop computing them - and the relationship survives moving "
        "the anchor later, which a copied coordinate does not.\n"
        "Coordinates are still right for the FIRST piece of a group - the one everything else "
        "hangs off - and for anything that answers to the room rather than to another object.\n"
    )
    if COORDS_ONLY:
        return common + (
            "PLACE BY COORDINATE. There is no waypoint registry this session: give "
            "place_object at={'x':…,'y':…,'rotation':…}. Rotation is degrees, 0 = north "
            "(+y), 90 = east; a piece standing against the north wall faces south (180). You own "
            "the arrangement - spacing, facing, and walking routes are yours to get right.\n"
        )
    return common + (
        "You may also place against a waypoint (at={'ref':'wall:back'}) when a piece simply "
        "backs onto a wall, or at an exact coordinate (at={'x':3.2,'y':1.4,'rotation':180}) to "
        "put an anchor piece exactly where you want it.\n"
    )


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
