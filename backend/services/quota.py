"""Per-user quotas + rate limits (Stage C) — the hard gate before a public URL.

Every metered action calls `enforce_quota` before doing the paid work; it counts the user's
recent usage_events and raises 429 when a limit is hit. No extra store: the metering log IS
the counter. Config is read live (via the `config` module) so limits are env-tunable and
tests can override them.
"""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import config
import models


def _count(db: Session, user_id: str, since: datetime, kind: str | None = None) -> int:
    stmt = (
        select(func.count())
        .select_from(models.UsageEvent)
        .where(models.UsageEvent.user_id == user_id, models.UsageEvent.created_at >= since)
    )
    if kind is not None:
        stmt = stmt.where(models.UsageEvent.kind == kind)
    return db.scalar(stmt) or 0


def enforce_quota(db: Session, user_id: str, kind: str) -> None:
    """Raise 429 if the user is over the per-minute burst limit or the daily cap for `kind`.
    No-op when quotas are disabled."""
    if not config.QUOTAS_ENABLED:
        return
    now = datetime.now(timezone.utc)

    if config.RATE_PER_MIN and _count(db, user_id, now - timedelta(minutes=1)) >= config.RATE_PER_MIN:
        raise HTTPException(status_code=429, detail="Too many requests — give it a moment.")

    limit = config.QUOTA_PER_DAY.get(kind)
    if limit is not None and _count(db, user_id, now - timedelta(days=1), kind) >= limit:
        raise HTTPException(
            status_code=429,
            detail=f"Daily {kind} limit reached ({limit}). Resets in 24h.",
        )


def enforce_global(db: Session, kind: str) -> None:
    """Raise 429 when the whole service has used its daily allowance for `kind` (all users)."""
    if not config.QUOTAS_ENABLED:
        return
    limit = config.GLOBAL_PER_DAY.get(kind)
    if limit is None:
        return
    since = datetime.now(timezone.utc) - timedelta(days=1)
    used = db.scalar(
        select(func.count()).select_from(models.UsageEvent)
        .where(models.UsageEvent.kind == kind, models.UsageEvent.created_at >= since)
    ) or 0
    if used >= limit:
        raise HTTPException(status_code=429, detail="Wright is very busy today — renders resume tomorrow.")
