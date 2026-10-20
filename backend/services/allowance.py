"""The room designer's allowance: what a free account may ask of the model, and what it cost.

Counted from usage_events like the quotas (services/quota.py), but for the life of the account:
`room_design` (the first call of a design or redesign), `room_change` (a change in words) and
`room_step` (the calls that follow inside one of those: choosing from the shops, a format retry).
"""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import config
import models

# What the browser says a call is for -> the usage kind it is recorded as.
KIND = {"plan": "room_design", "revise": "room_change", "choose": "room_step", "retry": "room_step"}
KINDS = sorted(set(KIND.values()))
# A design is a plan, a choice and at most a retry of each; a change is one call and a retry.
STEPS_PER_ACTION = 3


def _count(db: Session, user_id: str, kind: str) -> int:
    return db.scalar(
        select(func.count()).select_from(models.UsageEvent)
        .where(models.UsageEvent.user_id == user_id, models.UsageEvent.kind == kind)
    ) or 0


def allowance(db: Session, user: models.User) -> dict:
    """What the account has used of its free allowance."""
    return {
        "signed_in": user.auth_provider != "anonymous",
        "rooms": {"used": _count(db, user.id, "room_design"), "limit": config.FREE_ROOM_DESIGNS},
        "changes": {"used": _count(db, user.id, "room_change"), "limit": config.FREE_ROOM_CHANGES},
    }


def spent_today(db: Session) -> float:
    since = datetime.now(timezone.utc) - timedelta(days=1)
    return float(db.scalar(
        select(func.coalesce(func.sum(models.UsageEvent.cost_usd), 0.0))
        .where(models.UsageEvent.kind.in_(KINDS), models.UsageEvent.created_at >= since)
    ) or 0.0)


def over_budget(db: Session) -> bool:
    """True when the designer has spent the day's budget across all users."""
    return config.QUOTAS_ENABLED and spent_today(db) >= config.DESIGNER_BUDGET_USD_PER_DAY


def enforce_allowance(db: Session, user: models.User, purpose: str) -> None:
    """401 for a guest, 402 when the free allowance for this kind of call is used up."""
    if not config.QUOTAS_ENABLED:
        return
    a = allowance(db, user)
    if config.DESIGNER_REQUIRES_SIGNIN and user.auth_provider == "anonymous":
        # A guest's first room (and a few changes to it) are free; then sign in to keep going.
        if (purpose == "plan" and a["rooms"]["used"] >= config.FREE_GUEST_ROOM_DESIGNS) or (purpose == "revise" and a["changes"]["used"] >= config.FREE_GUEST_ROOM_CHANGES):
            raise HTTPException(status_code=401, detail={"code": "signin", "message": "Sign in to keep your design and have your designer do the next room."})
    if purpose == "plan" and a["rooms"]["used"] >= a["rooms"]["limit"]:
        raise HTTPException(status_code=402, detail={"code": "rooms", **a["rooms"], "message": f"Your {a['rooms']['limit']} free room designs are used."})
    if purpose == "revise" and a["changes"]["used"] >= a["changes"]["limit"]:
        raise HTTPException(status_code=402, detail={"code": "changes", **a["changes"], "message": f"Your {a['changes']['limit']} free changes in words are used."})
    if KIND[purpose] == "room_step" and _count(db, user.id, "room_step") >= STEPS_PER_ACTION * (a["rooms"]["used"] + a["changes"]["used"]):
        # A follow-up call with no design or change before it: someone calling the route by hand.
        raise HTTPException(status_code=429, detail="Too many requests — give it a moment.")


def cost_usd(out: dict) -> float | None:
    """What a model call cost: the provider's own figure when it gives one, else list price × tokens."""
    u = out.get("usage") or {}
    if isinstance(u.get("cost"), (int, float)):
        return float(u["cost"])
    tokens_in = u.get("prompt_tokens") or sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
    tokens_out = u.get("completion_tokens") or u.get("output_tokens") or 0
    if not tokens_in and not tokens_out:
        return None
    return round((tokens_in * config.DESIGNER_USD_PER_M_IN + tokens_out * config.DESIGNER_USD_PER_M_OUT) / 1_000_000, 5)
