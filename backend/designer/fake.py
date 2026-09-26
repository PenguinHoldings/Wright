"""A deterministic stand-in designer for when no LLM key is configured (dev, tests, demos).

It handles the common requests with plain rules over the same tool surface, reading tool results
from earlier rounds exactly as the real model would. It is honest about its limits: anything it
does not understand gets a short "I can't do that yet" instead of a guess.
"""
import re

LOOKS = {
    "sand-linen": ["sand", "linen", "warm modern", "calm", "minimal"],
    "quiet-luxury": ["quiet luxury", "luxe", "walnut", "marble and wood", "dark", "moody"],
    "neo-classic": ["neo-classic", "neoclassic", "classic", "mouldings", "moldings", "elegant"],
    "boho": ["boho", "bohemian", "rattan", "plants", "earthy"],
}
GRADES = {"ultra": "ultra_super_lux", "super": "super_lux", "lux": "lux"}
WARM_WORDS = ["oak", "wood", "travertine", "walnut", "terracotta", "warm", "sand", "clay", "herringbone"]
ROOM_WORDS = {"reception": "reception", "living": "living", "kitchen": "kitchen", "master": "master", "bedroom": "master", "bath": "bath"}


def _last_user(messages: list[dict]) -> str:
    for m in reversed(messages):
        if m.get("role") == "user":
            c = m.get("content")
            return (c if isinstance(c, str) else " ".join(p.get("text", "") for p in c if isinstance(p, dict))).lower()
    return ""


def _tool_results_since_user(messages: list[dict]) -> list[dict]:
    out = []
    for m in reversed(messages):
        if m.get("role") == "user":
            break
        if m.get("role") == "tool":
            out.append(m)
    return list(reversed(out))


def _room(text: str) -> str | None:
    for word, room in ROOM_WORDS.items():
        if word in text:
            return room
    return None


def _money(text: str) -> float | None:
    m = re.search(r"(\d+(?:\.\d+)?)\s*(m|million|k|thousand)?\b", text.replace(",", ""))
    if not m:
        return None
    n = float(m.group(1))
    unit = m.group(2) or ""
    if unit in ("m", "million"):
        n *= 1_000_000
    elif unit in ("k", "thousand"):
        n *= 1_000
    return n if n > 100_000 else None


def call(name: str, args: dict, i: int = 0) -> dict:
    return {"id": f"fake_{name}_{i}", "name": name, "arguments": args}


def run_round(messages: list[dict], total_egp: int | None = None) -> dict:
    text = _last_user(messages)
    results = _tool_results_since_user(messages)

    # Round 2+: finish what round 1 started.
    if results:
        last = results[-1]
        content = str(last.get("content", ""))
        if last.get("name") == "list_options" and "OPTIONS" in content:
            ids = re.findall(r"^- ([a-z0-9_.-]+) \| ([^|]+)\| EGP ([\d,]+)", content, re.M)
            current = re.search(r"current=([a-z0-9_.-]+)", content)
            room, target = re.search(r"room=([a-z0-9-]+) target=([a-z_]+)", content).groups()
            pick = None
            if "cheap" in text or "save" in text:
                pick = min(ids, key=lambda r: int(r[2].replace(",", "")), default=None)
            elif "warm" in text:
                pick = next((r for r in ids if any(w in r[1].lower() for w in WARM_WORDS) and (not current or r[0] != current.group(1))), None)
            if not pick:
                pick = next((r for r in ids if not current or r[0] != current.group(1)), None)
            if pick and (not current or pick[0] != current.group(1)):
                return {"tool_calls": [call("swap", {"room_id": room, "target": target, "option_id": pick[0], "scope": "home" if "everywhere" in text or "whole" in text else "room"})], "message": None}
            return {"tool_calls": [], "message": "That's already the best match in this look."}
        if any("ERROR" in str(r.get("content", "")) for r in results):
            return {"tool_calls": [], "message": "I couldn't make that change — " + str(results[-1].get("content", "")).replace("ERROR:", "").strip()[:160]}
        return {"tool_calls": [], "message": _summary(results)}

    # Round 1. Questions about taste come before commands.
    if "which look" in text or "suits me" in text or "recommend" in text:
        ranked = sorted(LOOKS, key=lambda k: -sum(w in text for w in LOOKS[k]))
        return {"tool_calls": [call("recommend_look", {"ranked": [{"look_id": k, "reason": f"Matches what you described ({LOOKS[k][0]})."} for k in ranked[:3]]})], "message": None}
    for look_id, words in LOOKS.items():
        if any(w in text for w in words) and any(v in text for v in ["switch", "change", "make it", "try", "go ", "want", "look"]):
            return {"tool_calls": [call("set_look", {"look_id": look_id})], "message": None}
    budget = _money(text)
    if budget and any(w in text for w in ["budget", "fit", "under", "within", "spend"]):
        prio = [r for r in ROOM_WORDS.values() if r in text] or []
        return {"tool_calls": [call("fit_budget", {"budget_egp": budget, "priorities": prio})], "message": None}
    for word, grade in GRADES.items():
        if re.search(rf"\b{word}\b", text) and any(v in text for v in ["grade", "make", "upgrade", "downgrade", "go", "set"]):
            args = {"grade": grade}
            room = _room(text)
            if room:
                args["room_id"] = room
            return {"tool_calls": [call("set_grade", args)], "message": None}
    if ("cheaper" in text or "save" in text) and _room(text):
        return {"tool_calls": [call("set_grade", {"grade": "lux", "room_id": _room(text)})], "message": None}
    target = next((t for t in ["sofa", "rug", "bed", "floor", "walls", "dining table", "coffee table", "pendant", "wardrobe", "kitchen_fronts"] if t in text), None)
    if target or "warmer" in text or "grey" in text or "gray" in text:
        room = _room(text) or "reception"
        target = (target or ("walls" if "wall" in text else "floor")).replace(" ", "_")
        return {"tool_calls": [call("list_options", {"room_id": room, "target": target})], "message": None}
    return {"tool_calls": [], "message": "I can change looks, grades, finishes and furniture, or fit a budget — try “make the reception floor warmer” or “fit it into 3 million”."}


def _summary(results: list[dict]) -> str:
    names = [r.get("name") for r in results]
    if "fit_budget" in names:
        return "Done — I set a grade per room to land within your budget, spending first where guests will see it."
    if "set_look" in names:
        return "Switched the whole apartment to the new look — every finish and piece is re-picked from it."
    if "set_grade" in names:
        return "Changed the grade — finishes and furniture in that area are re-picked for it."
    if "swap" in names:
        return "Swapped it — have a look in 3D and keep it if you like it."
    if "recommend_look" in names:
        return "Here are the looks I'd suggest for you."
    return "Done."
