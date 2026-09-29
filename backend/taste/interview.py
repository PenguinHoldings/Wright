"""The designer interview: a short, warm conversation that learns how someone lives and what
home feels like to them, and reads their answers onto the taste vocabulary.

Each call takes the conversation so far and returns the designer's next line, 2–4 tap replies,
and what the person's LAST answer revealed (signals with their own words as the quote, room
wishes, places, things that stay, vetoes, lifestyle facts). The browser keeps the evidence;
the model never sees or picks products.
"""
from __future__ import annotations

import json
import re

import config

VOCAB = json.loads((config.DATA_DIR / "taste_vocab.json").read_text(encoding="utf-8"))
TOKENS: dict[str, str] = VOCAB["tokens"]
VETO_IDS = list(VOCAB["vetoes"])
LIFE_IDS = list(VOCAB["lifestyle"])
DECK = {c["id"]: c for c in VOCAB.get("deck", [])}
ROOMS = ["reception", "living", "dining", "master", "kids", "guest", "kitchen", "bath", "study", "entrance", "balcony"]

MAX_TURNS = 6

OPENING = {
    "reply": "I'm your designer. Before any pictures — think of a place where you felt completely at home. Where was it, and what was it like?",
    "quick": ["A hotel I loved", "My family's home", "A friend's place", "Somewhere by the sea"],
}

SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["reply", "quick", "show", "signals", "rooms", "anchors", "keep", "vetoes", "life", "done"],
    "properties": {
        "reply": {"type": "string"},
        "quick": {"type": "array", "maxItems": 4, "items": {"type": "string"}},
        "show": {"type": "array", "maxItems": 3, "items": {"type": "string", "enum": list(DECK) or [""]}},
        "signals": {"type": "array", "maxItems": 8, "items": {
            "type": "object", "additionalProperties": False, "required": ["token", "sign", "strength", "quote"],
            "properties": {
                "token": {"type": "string", "enum": list(TOKENS)},
                "sign": {"type": "integer", "enum": [1, -1]},
                "strength": {"type": "number", "enum": [0.35, 0.7, 1]},
                "quote": {"type": "string"},
            },
        }},
        "rooms": {"type": "array", "maxItems": 4, "items": {
            "type": "object", "additionalProperties": False, "required": ["room", "feel"],
            "properties": {"room": {"type": "string", "enum": ROOMS}, "feel": {"type": "string"}},
        }},
        "anchors": {"type": "array", "maxItems": 3, "items": {"type": "string"}},
        "keep": {"type": "array", "maxItems": 4, "items": {"type": "string"}},
        "vetoes": {"type": "array", "items": {"type": "string", "enum": VETO_IDS}},
        "life": {"type": "array", "items": {"type": "string", "enum": LIFE_IDS}},
        "done": {"type": "boolean"},
    },
}

SYSTEM = f"""You are a senior interior designer in Cairo meeting a new client: an upper-class Egyptian family finishing a new apartment (core and shell, in a compound). This is the first conversation, before any pictures. Your job is to understand how they live and what home FEELS like to them — the way the best designers do — and to read what they say onto a fixed taste vocabulary.

How you talk:
- Warm, perceptive, brief. One question per turn, max 32 words for the whole reply. Use their first name now and then (not every turn). No lists, no jargon, no emojis. English only.
- NEVER generic. Every reply picks up something specific they just said — their exact image, place or word — and your next question digs into it or follows where it leads ("The worn wooden doors — was it the wood you loved, or that the flat felt lived-in?"). A good designer's questions could only have been asked to this person.
- Ask about life and feelings, not style labels. People can't name styles; they can describe a hotel lobby, their grandmother's flat in Zamalek, a restaurant in Gouna, what drives them mad about their current home, how Friday lunch works, what the bedroom should feel like at 11 pm.
- Good ground to cover across the conversation (adapt; skip what you already know): a place that felt like home; what they love / hate about where they live now; how they receive guests (big family gatherings, formal visitors, rarely); the master bedroom's mood; what they already own that must come; anything they never want. If two things they said pull against each other, ask which wins.
- quick: 2-4 short tap answers (max 5 words each) that fit your question, spanning different directions, in the client's voice.
- show: once or twice in the conversation (the first time by your 3rd question at the latest), when a picture would settle your question faster than words, show 2-3 photos (ids from PHOTOS below) that differ on exactly what you are asking — e.g. three receptions from formal to relaxed — and ask "which is closer?". Otherwise show = []. Never show on the final (done) turn.
- done = true once you have asked about {MAX_TURNS - 1} things or you have a clear picture; then the reply thanks them and says you'll show them some rooms next (no question).

What to extract, from the person's LAST message only (never repeat earlier ones):
- signals: taste tokens their words imply, with sign +1 (wants) or -1 (avoids) and strength 0.35 (a hint), 0.7 (clear), 1 (emphatic or repeated). quote = the 1-8 words of their message that imply it, copied EXACTLY (same spelling, contiguous) — it will be underlined in their text. Infer like a designer: "my grandmother's flat with the high ceilings and the old wooden doors" → doors:panelled +, ornament:+ (0.35), wood_tone:dark + (0.35); "hate how dark our flat is" → lightness:+ 1. Only what they actually implied; empty if nothing.
- rooms: a wish for a specific room ("master": "like a hotel suite, very calm") in their spirit, max 14 words.
- anchors: places or memories they described, 3-8 words ("teta's flat in Zamalek").
- keep: things they own that come with them ("my father's walnut desk").
- vetoes: only an explicit never/hate for one of: {", ".join(VETO_IDS)}.
- life: facts about how they live from: {", ".join(LIFE_IDS)}.

Tokens (token = meaning):
""" + "\n".join(f"{t} = {label}" for t, label in TOKENS.items()) + "\n\nPHOTOS you may show (id — style, room: character):\n" + "\n".join(
    f"{c['id']} — {c['genre']}, {c['room']}: {c['line']}" for c in DECK.values())


def _transcript(messages: list[dict]) -> str:
    return "\n".join(f"{'DESIGNER' if m.get('role') == 'designer' else 'CLIENT'}: {str(m.get('text', ''))[:600]}" for m in messages[-14:])


def user_prompt(messages: list[dict], lifestyle: list[str], name: str = "", shown: int = 0) -> str:
    turns = sum(1 for m in messages if m.get("role") == "person")
    facts = f"Already known about how they live: {', '.join(lifestyle)}.\n" if lifestyle else ""
    facts += f"The client's name: {name}.\n" if name else ""
    facts += f"You have shown photos {shown} time(s) so far (max 2).\n"
    last = next((str(m.get("text", ""))[:600] for m in reversed(messages) if m.get("role") == "person"), "")
    return (f"{facts}Client answers so far: {turns} of at most {MAX_TURNS}.\n\nConversation so far (context only, already read):\n{_transcript(messages[:-1])}\n\n"
            "The client's LAST message. Extract signals, rooms, anchors, keep, vetoes and life ONLY from this, "
            f"read in the light of the question it answers:\nCLIENT: {last}\n\nWrite your next turn.")


def clean(out: dict, turns: int, shown: int = 0) -> dict:
    """Keep only what the engine accepts; force the end at the turn limit."""
    signals = [s for s in out.get("signals", []) if s.get("token") in TOKENS and s.get("sign") in (1, -1)]
    for s in signals:
        s["strength"] = min(1.0, max(0.0, float(s.get("strength", 0.35))))
        s["quote"] = str(s.get("quote", ""))[:200]
    done = bool(out.get("done")) or turns >= MAX_TURNS
    return {
        "reply": str(out.get("reply", ""))[:400] or "Thank you — that helps a lot. Let me show you some rooms.",
        "quick": [str(q)[:40] for q in out.get("quick", [])][:4] if not done else [],
        "show": [c for c in out.get("show", []) if c in DECK][:3] if not done and shown < 2 else [],
        "signals": signals,
        "rooms": [r for r in out.get("rooms", []) if r.get("room") in ROOMS][:4],
        "anchors": [str(a)[:120] for a in out.get("anchors", [])][:3],
        "keep": [str(k)[:120] for k in out.get("keep", [])][:4],
        "vetoes": [v for v in out.get("vetoes", []) if v in VETO_IDS],
        "life": [x for x in out.get("life", []) if x in LIFE_IDS],
        "done": done,
    }


# ─── The stand-in (no model configured) ────────────────────────────────────

SCRIPT = [
    {"reply": "Lovely. And where you live now — what do you love about it, and what drives you mad?", "quick": ["It's too dark", "Too cluttered", "Feels cold", "I love the light"]},
    {"reply": "How will you use the reception? Which of these is closer to how you receive people?", "quick": ["Big family gatherings", "Formal guests often", "Rarely used", "Everyday living"],
     "show": ["salon-gilded-classic", "salon-cream-travertine", "family-red-blue"]},
    {"reply": "Picture the master bedroom at 11 pm. Which of these feels right?", "quick": ["Like a hotel suite", "Cosy and dark", "Light and simple", "Warm and layered"],
     "show": ["master-ivory-marble", "bedroom-charcoal-brown", "master-clay-linen"]},
    {"reply": "Anything you own that must come with you — a piece of furniture, art, a rug?", "quick": ["Nothing, fresh start", "A family piece", "Some art", "A rug I love"]},
    {"reply": "Last one: anything you never want to see in your home?", "quick": ["Grey", "Gold", "Pattern", "Nothing really"]},
]

# Plain phrases → (token, sign, strength). Deliberately small and literal.
KEYWORDS: list[tuple[str, str, int, float]] = [
    (r"\bdark\b(?!\s*wood)", "lightness:+", 1, 0.7), (r"\blight\b|\bbright\b|\bsun", "lightness:+", 1, 0.7), (r"\bcosy\b|\bcozy\b|\bmoody\b", "lightness:-", 1, 0.35),
    (r"\bcold\b", "temperature:+", 1, 0.7), (r"\bwarm", "temperature:+", 1, 0.7), (r"\bclutter", "density:-", 1, 0.7), (r"\bsimple\b|\bminimal", "ornament:-", 1, 0.7),
    (r"\bhotel", "formality:+", 1, 0.35), (r"\bsea\b|\bbeach\b|\bsahel\b|\bgouna\b", "neutral:white", 1, 0.35), (r"\blayered\b|\bcolou?rful\b", "pattern:+", 1, 0.35),
    (r"\bmarble\b", "stone:marble", 1, 0.7), (r"\bwood\b|\bwooden\b", "wood_presence:+", 1, 0.35), (r"\bformal\b", "formality:+", 1, 0.7), (r"\bcurv|\bround", "line:+", 1, 0.35),
    (r"\bgrey\b|\bgray\b", "neutral:grey", -1, 1), (r"\bgold\b", "metal:brass", -1, 1), (r"\bpattern", "pattern:+", -1, 1),
]
VETO_WORDS = {"grey": "grey", "gray": "grey", "gold": "gold", "pattern": "pattern", "marble": "marble", "velvet": "velvet", "gloss": "gloss", "chrome": "chrome", "rattan": "rattan", "black": "black"}
ROOM_BY_TURN = {3: "master", 2: "reception"}


def fake_turn(messages: list[dict]) -> dict:
    person = [m for m in messages if m.get("role") == "person"]
    turns = len(person)
    last = str(person[-1].get("text", "")) if person else ""
    low = last.lower()
    never_turn = turns == len(SCRIPT) + 1
    signals = []
    for pattern, token, sign, strength in KEYWORDS:
        if never_turn and token in ("neutral:grey", "metal:brass", "pattern:+"):
            continue
        m = re.search(pattern, low)
        if m:
            words = last.split()
            signals.append({"token": token, "sign": sign, "strength": strength, "quote": " ".join(words[:12])})
    vetoes = [v for w, v in VETO_WORDS.items() if never_turn and re.search(rf"\b{w}\b", low)]
    rooms = [{"room": ROOM_BY_TURN[turns], "feel": last[:120]}] if turns in ROOM_BY_TURN and last else []
    anchors = [last[:80]] if turns == 1 and last else []
    keep = [last[:100]] if turns == 5 and last and "nothing" not in low else []
    life = ["formal_guests"] if "formal" in low else []
    step = SCRIPT[turns - 1] if 0 < turns <= len(SCRIPT) else None
    done = step is None
    return {
        "reply": step["reply"] if step else "Thank you — I have a good feel for you now. Let me show you some rooms.",
        "quick": step["quick"] if step else [],
        "show": [c for c in (step or {}).get("show", []) if c in DECK],
        "signals": signals[:6], "rooms": rooms, "anchors": anchors, "keep": keep, "vetoes": vetoes, "life": life, "done": done,
    }
