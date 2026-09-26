"""Usage-event recording — the metering substrate for Stage C quotas, billing, and
unit-economics. Every paid/metered action logs one row. Best-effort by design: a logging
failure must never break the action it's measuring.
"""
import logging

from sqlalchemy.orm import Session

import models

log = logging.getLogger("wright.usage")


def record_usage(
    db: Session,
    user_id: str,
    kind: str,
    cost_usd: float | None = None,
    meta: dict | None = None,
) -> None:
    """Append a usage event. Swallows its own errors (rolls back) so metering never takes
    down the request path it rides on."""
    try:
        db.add(
            models.UsageEvent(user_id=user_id, kind=kind, cost_usd=cost_usd, meta=meta or {})
        )
        db.commit()
    except Exception:  # noqa: BLE001 — metering is never allowed to break the action
        db.rollback()
        log.warning("usage log failed: user=%s kind=%s", user_id, kind)
