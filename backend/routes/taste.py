"""POST /api/taste/interview — one turn of the designer interview.
POST /api/taste/brief — the designer's written brief from the evidence.

Both run on a model when one is configured (taste/llm.py) and fall back to deterministic
stand-ins otherwise: the interview follows a fixed script, the brief comes back empty (204) and
the browser writes its template brief.
"""
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import models
from auth import get_actor
from db import get_session
from resolver.errors import ResolverFailure
from services.quota import enforce_global, enforce_quota
from services.usage import record_usage
from taste import brief, concepts, interview, llm

router = APIRouter(prefix="/api/taste")


class Turn(BaseModel):
    role: str = Field(pattern="^(designer|person)$")
    text: str = Field(max_length=1200)


class InterviewRequest(BaseModel):
    messages: list[Turn] = Field(default_factory=list, max_length=20)
    lifestyle: list[str] = Field(default_factory=list, max_length=12)
    name: str = Field(default="", max_length=40)
    shown: int = Field(default=0, ge=0, le=10)


@router.get("/interview/opening")
def opening():
    return {**interview.OPENING, "model": llm.provider() or "wright-script"}


@router.post("/interview")
def interview_turn(req: InterviewRequest, user: models.User = Depends(get_actor), session: Session = Depends(get_session)):
    msgs = [m.model_dump() for m in req.messages]
    turns = sum(1 for m in msgs if m["role"] == "person")
    if not turns:
        raise HTTPException(status_code=422, detail="no answer to read")
    if not llm.provider():
        return {**interview.fake_turn(msgs), "model": "wright-script"}
    enforce_quota(session, user.id, "resolver")
    enforce_global(session, "resolver")
    try:
        out, model, usage = llm.complete_json(interview.SYSTEM, interview.user_prompt(msgs, req.lifestyle, req.name, req.shown), interview.SCHEMA, "interview_turn")
    except ResolverFailure:
        # A model hiccup must not stall the conversation: the script carries on.
        return {**interview.fake_turn(msgs), "model": "wright-script"}
    record_usage(session, user.id, "resolver", meta={"model": model, "usage": usage, "agent": "taste-interview"})
    return {**interview.clean(out, turns, req.shown), "model": model}


class ConceptsRequest(BaseModel):
    brief: str = Field(max_length=4000)
    evidence: str = Field(max_length=8000)
    rooms: list[str] = Field(default_factory=list, max_length=20)


@router.post("/concepts")
def write_concepts(req: ConceptsRequest, user: models.User = Depends(get_actor), session: Session = Depends(get_session)):
    """Three concepts from the brief. No model → 204 and the browser uses its template concepts."""
    if not llm.provider():
        return Response(status_code=204)
    enforce_quota(session, user.id, "resolver")
    enforce_global(session, "resolver")
    try:
        out, model, usage = llm.complete_json(concepts.SYSTEM, concepts.user_prompt(req.brief, req.evidence, req.rooms), concepts.SCHEMA, "design_concepts")
    except ResolverFailure:
        return Response(status_code=204)
    record_usage(session, user.id, "resolver", meta={"model": model, "usage": usage, "agent": "taste-concepts"})
    result = concepts.clean(out)
    return {"concepts": result, "model": model} if len(result) == 3 else Response(status_code=204)


class BriefRequest(BaseModel):
    evidence: str = Field(max_length=8000)
    genre: str = Field(default="", max_length=80)


@router.post("/brief")
def write_brief(req: BriefRequest, user: models.User = Depends(get_actor), session: Session = Depends(get_session)):
    if not llm.provider():
        return Response(status_code=204)
    enforce_quota(session, user.id, "resolver")
    enforce_global(session, "resolver")
    try:
        out, model, usage = llm.complete_json(brief.SYSTEM, brief.user_prompt(req.evidence, req.genre), brief.SCHEMA, "design_brief")
    except ResolverFailure:
        return Response(status_code=204)
    record_usage(session, user.id, "resolver", meta={"model": model, "usage": usage, "agent": "taste-brief"})
    return {**brief.clean(out), "model": model}
