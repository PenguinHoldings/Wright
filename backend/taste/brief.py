"""The design brief: the designer's written read of a client, from the evidence (engine
`briefInput`). Words only — the engine keeps the numbers, the compiler picks the products."""
from __future__ import annotations

ROOMS = ["reception", "living", "dining", "master", "kids", "guest", "kitchen", "bath", "study", "entrance", "balcony"]

SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["headline", "story", "genre", "rooms", "tensions", "anchors", "keep"],
    "properties": {
        "headline": {"type": "string"},
        "story": {"type": "string"},
        "genre": {"type": "string"},
        "rooms": {"type": "array", "maxItems": 5, "items": {
            "type": "object", "additionalProperties": False, "required": ["room", "feel"],
            "properties": {"room": {"type": "string", "enum": ROOMS}, "feel": {"type": "string"}},
        }},
        "tensions": {"type": "array", "maxItems": 3, "items": {
            "type": "object", "additionalProperties": False, "required": ["between", "resolve"],
            "properties": {"between": {"type": "string"}, "resolve": {"type": "string"}},
        }},
        "anchors": {"type": "array", "maxItems": 5, "items": {"type": "string"}},
        "keep": {"type": "array", "maxItems": 6, "items": {"type": "string"}},
    },
}

SYSTEM = """You are a senior interior designer in Cairo. You have just met a client (an upper-class Egyptian family finishing a new apartment): you interviewed them and watched them react to photographs of rooms. Write your DESIGN BRIEF — the read of them you will design from, addressed to them.

Rules:
- headline: max 9 words, evocative and specific to them ("Sun-washed calm, with one room that surprises"). No style jargon.
- story: 3-5 sentences, max 110 words, second person, plain warm English. Show you listened: echo one or two things they said or loved (a place, a detail), name what the home will feel like, and what it will avoid. No lists, no product names, no prices, no emojis, no flattery.
- genre: the nearest style name a designer would use, max 5 words ("Warm minimal, leaning Japandi"). Use the photos they kept and passed as the strongest clue.
- rooms: for up to 5 rooms, one line each (max 16 words) on how that room should feel for them. Always include reception (Egyptian homes receive guests there) and master.
- tensions: up to 3 places where their evidence pulls two ways (e.g. kept both minimal and collected rooms; loves dark wood but wants light), each with how you will resolve it in the design (max 30 words). Only real tensions in the evidence; empty if none.
- anchors / keep: the places and owned pieces they mentioned, cleaned up (empty if none).
- Always address them directly as "you" — in the story, the rooms and the tensions. Never "they" or "the client".
- Never invent facts about them that the evidence does not support."""


def user_prompt(evidence_text: str, genre_hint: str) -> str:
    return f"Evidence:\n{evidence_text[:6000]}\n\nThe engine's own nearest style name, for reference: {genre_hint}.\n\nWrite the brief."


def clean(out: dict) -> dict:
    return {
        "headline": str(out.get("headline", ""))[:90],
        "story": str(out.get("story", ""))[:1000],
        "genre": str(out.get("genre", ""))[:60],
        "rooms": {r["room"]: str(r.get("feel", ""))[:180] for r in out.get("rooms", []) if r.get("room") in ROOMS},
        "tensions": [{"between": str(t.get("between", ""))[:120], "resolve": str(t.get("resolve", ""))[:220]} for t in out.get("tensions", [])][:3],
        "anchors": [str(a)[:120] for a in out.get("anchors", [])][:5],
        "keep": [str(k)[:120] for k in out.get("keep", [])][:6],
        "by": "designer",
    }
