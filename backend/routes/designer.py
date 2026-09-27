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
from designer import fake, llm
from designer.prompt import build_prompt
from resolver.errors import ResolverFailure
from services.quota import enforce_global, enforce_quota
from services.usage import record_usage

router = APIRouter(prefix="/api")


class DesignerRequest(BaseModel):
    messages: list[dict] = Field(default_factory=list, max_length=60)
    design_summary: str = Field(default="", max_length=8000)
    total_egp: int | None = None
    focus: str | None = Field(default=None, max_length=200)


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
