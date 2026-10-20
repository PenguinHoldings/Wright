"""POST /api/designer — one stateless round of the designer agent.

The browser runs the loop: it sends the conversation (including earlier tool calls and their
results), gets tool calls back, executes them against the engine, and calls again until the
model replies without tools. Without an OPENROUTER_API_KEY a deterministic stand-in answers.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import models
from auth import get_actor
from db import get_session
from designer import fake, llm, spec
from designer.prompt import build_prompt
from resolver.errors import ResolverFailure
from services.allowance import KIND, allowance, cost_usd, enforce_allowance, over_budget
from services.quota import enforce_global, enforce_quota
from services.usage import record_usage

router = APIRouter(prefix="/api")


class DesignerRequest(BaseModel):
    messages: list[dict] = Field(default_factory=list, max_length=60)
    design_summary: str = Field(default="", max_length=8000)
    total_egp: int | None = None
    focus: str | None = Field(default=None, max_length=200)


class SpecRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=120_000)
    schema_: dict = Field(alias="schema")
    images: list[str] = Field(default_factory=list, max_length=80)
    # What the call is for: a new design's plan, its choice from the shops, a change in words, a format retry.
    purpose: str = Field(default="plan", pattern="^(plan|choose|revise|retry)$")


@router.post("/designer/spec")
def designer_spec(
    req: SpecRequest,
    user: models.User = Depends(get_actor),
    session: Session = Depends(get_session),
):
    """One call of the room designer (engine/src/agent/designer.ts): its prompt in, a JSON spec out.
    503 when no model is configured or the day's budget is spent — the browser then designs a plain
    stand-in room itself. 401 for a guest and 402 past the free allowance (services/allowance.py)."""
    if spec.provider() is None:
        raise HTTPException(status_code=503, detail="no designer model configured")
    enforce_allowance(session, user, req.purpose)
    enforce_quota(session, user.id, KIND[req.purpose])
    if over_budget(session):
        raise HTTPException(status_code=503, detail="the designer's budget for today is spent")
    try:
        out = spec.ask(req.prompt, req.schema_, [u for u in req.images if u.startswith("https://")])
    except ResolverFailure as failure:
        raise HTTPException(status_code=failure.status_code or 502, detail=failure.detail) from failure
    except (ValueError, RuntimeError) as err:
        raise HTTPException(status_code=502, detail=str(err)[:300]) from err
    if out is None:
        raise HTTPException(status_code=503, detail="no designer model configured")
    record_usage(session, user.id, KIND[req.purpose], cost_usd=cost_usd(out), meta={"model": out.get("model"), "usage": out.get("usage"), "agent": "room-designer", "purpose": req.purpose})
    return {"json": out["json"], "model": out["model"]}


@router.get("/designer/allowance")
def designer_allowance(user: models.User = Depends(get_actor), session: Session = Depends(get_session)):
    """What this account has used of its free rooms and changes in words."""
    return allowance(session, user)


@router.post("/designer")
def designer_round(
    req: DesignerRequest,
    user: models.User = Depends(get_actor),
    session: Session = Depends(get_session),
):
    if not req.messages:
        raise HTTPException(status_code=422, detail="messages must not be empty")
    if not llm.has_key():
        out = fake.run_round(req.messages, req.total_egp, req.design_summary)
        return {**out, "model": "wright-fake"}
    enforce_quota(session, user.id, "resolver")
    enforce_global(session, "resolver")
    prompt = build_prompt(req.design_summary, req.total_egp, req.focus)
    try:
        out = llm.run_round(req.messages, prompt)
    except ResolverFailure as failure:
        raise HTTPException(status_code=failure.status_code or 502, detail=failure.detail) from failure
    record_usage(session, user.id, "resolver", meta={"model": out.get("model"), "usage": out.get("usage"), "agent": "designer"})
    return out
