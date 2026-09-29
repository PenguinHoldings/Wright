"""Three design concepts from a client's brief: what a designer presents before choosing any
product. Structured so the engine can build each one (engine/src/taste/concept.ts): taste moves
on the fixed vocabulary, and per-room programmes from fixed choices. Words for the board."""
from __future__ import annotations

from .interview import TOKENS, VETO_IDS

ROOMS = ["reception", "living", "master", "bedroom", "kitchen", "bath"]

MOVE = {
    "type": "object", "additionalProperties": False, "required": ["token", "sign", "strength"],
    "properties": {"token": {"type": "string", "enum": list(TOKENS)}, "sign": {"type": "integer", "enum": [1, -1]}, "strength": {"type": "number", "enum": [0.4, 0.7, 1]}},
}
ROOM = {
    "type": "object", "additionalProperties": False, "required": ["room", "seating", "dining", "tv", "reading", "desk", "moves", "note"],
    "properties": {
        "room": {"type": "string", "enum": ROOMS},
        "seating": {"type": ["string", "null"], "enum": ["sofa_chairs", "facing_sofas", "conversation", None]},
        "dining": {"type": ["integer", "null"], "enum": [4, 6, 8, 10, 12, None]},
        "tv": {"type": ["boolean", "null"]},
        "reading": {"type": ["boolean", "null"]},
        "desk": {"type": ["boolean", "null"]},
        "moves": {"type": "array", "maxItems": 3, "items": MOVE},
        "note": {"type": "string"},
    },
}
SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["concepts"],
    "properties": {"concepts": {"type": "array", "minItems": 3, "maxItems": 3, "items": {
        "type": "object", "additionalProperties": False, "required": ["name", "idea", "signature", "moves", "rooms"],
        "properties": {
            "name": {"type": "string"}, "idea": {"type": "string"},
            "signature": {"type": "array", "maxItems": 3, "items": {"type": "string"}},
            "moves": {"type": "array", "maxItems": 6, "items": MOVE},
            "rooms": {"type": "array", "maxItems": 6, "items": ROOM},
        },
    }}},
}

SYSTEM = """You are a senior interior designer in Cairo. You have met the client and written their brief. Now you present THREE CONCEPTS for their apartment — three genuinely different directions, the way a studio presents mood boards before choosing a single product.

The three:
1. The one closest to the brief — their taste, done beautifully.
2. The signature — the brief's strongest ideas pushed further, with one memorable move per main room.
3. A braver one — still clearly for this person, but with more nerve (colour, contrast, a different way of living in the rooms). Never a different person's taste.

Each concept:
- name: 2-5 words, evocative, specific to them (no generic style labels).
- idea: one sentence, max 22 words, the design idea in plain words.
- signature: 2-3 short lines (max 14 words each), each a concrete move a client can picture ("Two sofas facing across a low travertine table, the Egyptian salon"). HONESTY: describe only what the programme and moves actually produce — how rooms are arranged (the salon, dining size, a reading corner, no TV), colours, woods, stones, metals, textiles, walls (paint, limewash, panelling), ceilings (flat, cove, coffered, stepped). The apartment's walls and windows stay as they are: never arches, niches, window seats, built-in shelving or new openings.
- moves: 2-6 taste moves for the whole home on the token vocabulary below — how this direction shifts their taste (strength 0.4/0.7/1). Scale tokens already carry their direction ("density:-" = sparer, "sheen:-" = more matte): for them sign is ALWAYS 1. For set values ("accent:terracotta", "neutral:grey") sign +1 = more of it, -1 = away from it. Concept 1 may have few or none.
- rooms: the programme of each main room, choosing ONLY from:
  reception: seating = sofa_chairs (a sofa and two chairs) | facing_sofas (two sofas facing — a formal salon, right for families who receive guests) | conversation (chairs round a round table); dining = 4|6|8|10|12 seats (size it to how they host).
  living: tv = true|false (false puts a sideboard where the screen would be); reading = true|false (a reading corner).
  master: reading = true|false; desk = true|false (a desk or dressing table instead of a dresser).
  bedroom / kitchen / bath: programme fields null; use moves (max 3) and a note.
  Use null for fields that don't apply. Each room also gets moves (its own shift, e.g. the master calmer: saturation -1) and a note: one line, max 16 words, how that room will feel, in second person.
- The three must differ in programme as well as moves. Respect every veto absolutely — never move toward a vetoed thing.
- Plain, warm English, second person. No product names, no prices.

Tokens (token = meaning):
""" + "\n".join(f"{t} = {label}" for t, label in TOKENS.items()) + "\n\nVeto ids (never move toward): " + ", ".join(VETO_IDS)


def user_prompt(brief: str, evidence: str, rooms: list[str]) -> str:
    return f"The brief you wrote:\n{brief[:3000]}\n\nThe evidence behind it:\n{evidence[:5000]}\n\nRooms in this apartment: {', '.join(rooms)}.\n\nPresent the three concepts."


def clean(out: dict) -> list[dict]:
    """To the engine's Concept shape; unknown tokens and rooms are dropped."""
    def moves(xs: list) -> list[dict]:
        # A scale token names its direction ("density:-" = sparer): a -1 there is a double negative
        # the model meant as the token itself, so scale moves are always +1.
        return [{"token": m["token"], "sign": 1 if m["token"][-1] in "+-" else m["sign"], "strength": float(m["strength"])}
                for m in xs or [] if m.get("token") in TOKENS and m.get("sign") in (1, -1)]
    concepts = []
    for i, c in enumerate((out.get("concepts") or [])[:3]):
        rooms = {}
        for r in c.get("rooms") or []:
            if r.get("room") not in ROOMS:
                continue
            program = {k: r[k] for k in ("seating", "dining", "tv", "reading", "desk") if r.get(k) is not None}
            rooms[r["room"]] = {"program": program, "moves": moves(r.get("moves"))[:4], "note": str(r.get("note", ""))[:160]}
        concepts.append({
            "id": ["calm", "signature", "brave"][i], "name": str(c.get("name", ""))[:48], "idea": str(c.get("idea", ""))[:180],
            "signature": [str(x)[:120] for x in c.get("signature") or []][:3], "moves": moves(c.get("moves"))[:8], "rooms": rooms, "by": "designer",
        })
    return concepts
