"""Workshop order requests from a design's checkout ("Buy this room").

POST /api/orders          — request the made-to-measure pieces from the workshop (no charge)
GET  /api/orders          — your requests, newest first
GET  /api/orders/{id}     — one request (yours)

Retail pieces are bought on the retailer's own site; the checkout links straight to them. The
workshop confirms a request (sizes, finishes, the rate-card price) and only then takes the deposit.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from db import get_session

router = APIRouter(prefix="/api/orders")


class OrderLine(BaseModel):
    description: str = Field(min_length=1, max_length=300)
    qty: float = Field(gt=0, le=100)
    total: int = Field(ge=0, le=100_000_000)


class OrderIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    phone: str = Field(min_length=6, max_length=40, pattern=r"^[0-9+()\- ]+$")
    design: dict
    lines: list[OrderLine] = Field(min_length=1, max_length=60)
    deposit: int = Field(ge=0, le=100_000_000)
    note: str = Field(default="", max_length=2000)


def _out(o: models.OrderRequest) -> dict:
    return {
        "id": o.id, "name": o.name, "status": o.status, "total": o.total, "deposit": o.deposit,
        "lines": o.lines, "note": o.note, "created_at": o.created_at.isoformat(),
    }


@router.post("")
def request_order(body: OrderIn, user: models.User = Depends(get_current_user), db: Session = Depends(get_session)):
    if len(str(body.design)) > 200_000:
        raise HTTPException(status_code=413, detail="design too large")
    lines = [line.model_dump() for line in body.lines]
    total = sum(line["total"] for line in lines)
    # The deposit can't exceed the order: what's asked for is what's shown.
    if body.deposit > total:
        raise HTTPException(status_code=422, detail="deposit exceeds the order total")
    o = models.OrderRequest(
        user_id=user.id, name=body.name, phone=body.phone, design=body.design, lines=lines,
        total=total, deposit=body.deposit, note=body.note, status="requested",
    )
    db.add(o)
    db.commit()
    return _out(o)


@router.get("")
def my_orders(user: models.User = Depends(get_current_user), db: Session = Depends(get_session)):
    rows = db.scalars(select(models.OrderRequest).where(models.OrderRequest.user_id == user.id).order_by(models.OrderRequest.created_at.desc()).limit(50)).all()
    return {"orders": [_out(o) for o in rows]}


@router.get("/{order_id}")
def one_order(order_id: str, user: models.User = Depends(get_current_user), db: Session = Depends(get_session)):
    o = db.get(models.OrderRequest, order_id)
    if not o or o.user_id != user.id:
        raise HTTPException(status_code=404, detail="not found")
    return _out(o)
