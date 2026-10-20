"""Leads (branch `app`): "make this real" — a visitor leaves a name and phone with their design.

POST is open to any visitor (a guest included) and rate-limited per visitor; nothing is charged.
GET lists leads for the reviewers (REVIEWER_EMAILS; anyone in development), newest first.
"""
import json
import re
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from auth import get_actor
from db import get_session
from routes.events import record_event
from routes.reviews import require_reviewer
from services.quota import enforce_quota
from services.usage import record_usage

router = APIRouter(prefix="/api/leads")

MAX_DESIGN_CHARS = 200_000
# Digits with an optional leading +, spaces and dashes allowed: Egyptian mobiles and international.
PHONE = re.compile(r"^\+?[0-9][0-9 \-]{6,18}[0-9]$")


class LeadIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=7, max_length=40)
    area: str = Field(default="", max_length=120)
    wants: str = Field(default="everything", pattern="^(design|furniture|finishing|everything)$")
    timing: str = Field(default="", max_length=32)
    design: dict | None = None

    @field_validator("name", "area", "timing")
    @classmethod
    def _trim(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        v = v.strip()
        if not PHONE.match(v):
            raise ValueError("a phone number, digits only")
        return v


class LeadOut(BaseModel):
    id: str
    name: str
    phone: str
    area: str
    wants: str
    timing: str
    status: str
    created_at: datetime


@router.post("", status_code=201)
def create_lead(body: LeadIn, db: Session = Depends(get_session), user: models.User = Depends(get_actor)) -> dict:
    if body.design is not None and len(json.dumps(body.design)) > MAX_DESIGN_CHARS:
        raise HTTPException(status_code=413, detail="design too large")
    enforce_quota(db, user.id, "lead")
    lead = models.Lead(user_id=user.id, name=body.name, phone=body.phone, area=body.area, wants=body.wants, timing=body.timing, design=body.design)
    db.add(lead)
    db.commit()
    record_usage(db, user.id, "lead")
    record_event(db, "lead_created", session_id=user.id, user_id=user.id, props={"wants": body.wants})
    return {"id": lead.id}


@router.get("", response_model=list[LeadOut])
def list_leads(db: Session = Depends(get_session), _: models.User = Depends(require_reviewer)) -> list[models.Lead]:
    return list(db.scalars(select(models.Lead).order_by(models.Lead.created_at.desc()).limit(500)))
