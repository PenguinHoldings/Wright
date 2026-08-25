"""Async job layer (Stage B) — expensive/slow paid work runs OFF the request thread.

Why this is a blocker, not a nicety: a synchronous FAL render (10-60s) holds a FastAPI
worker thread the whole time, so a handful of concurrent renders starves the request pool
and stalls unrelated calls (chat, catalog) — a self-inflicted DoS. Here renders run in a
small bounded pool separate from the request pool.

In-process for the first cut. The durable part is the contract — request -> job id -> poll,
handlers keyed by `kind`, one job row per action — which stays identical when this graduates
to a real queue (arq/RQ/SQS). Every completed job logs a usage event, feeding Stage C quotas.
"""
import logging
import os
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import models
from db import SessionLocal

log = logging.getLogger("wright.jobs")

# Bounded, and separate from FastAPI's request threadpool — that separation IS the fix.
_MAX_WORKERS = int(os.environ.get("JOB_WORKERS", "2"))
_executor = ThreadPoolExecutor(max_workers=_MAX_WORKERS, thread_name_prefix="wright-job")

# Test seams: run synchronously, and let tests point execution at their own DB session.
INLINE = os.environ.get("JOBS_INLINE") == "1"
session_factory = SessionLocal

# kind -> pure handler(params) -> result dict. Populated by job_handlers at import.
HANDLERS: dict[str, Callable[[dict], dict]] = {}


def handler(kind: str):
    def _register(fn: Callable[[dict], dict]) -> Callable[[dict], dict]:
        HANDLERS[kind] = fn
        return fn

    return _register


def enqueue(job_id: str) -> None:
    """Hand a queued job to the worker pool (or run it inline under test)."""
    if INLINE:
        execute_job(job_id)
    else:
        _executor.submit(execute_job, job_id)


def execute_job(job_id: str) -> None:
    """Run one job to completion in its own DB session. Never raises to the caller — failures
    are recorded on the job row."""
    db = session_factory()
    try:
        job = db.get(models.Job, job_id)
        if job is None or job.status != "queued":
            return
        job.status = "running"
        db.commit()

        handler_fn = HANDLERS.get(job.kind)
        if handler_fn is None:
            job.status = "error"
            job.error = f"no handler for kind {job.kind!r}"
            db.commit()
            return

        try:
            job.result = handler_fn(dict(job.params or {}))
            job.status = "done"
            # One completed metered action -> one usage event (substrate for quotas/billing).
            db.add(models.UsageEvent(user_id=job.user_id, kind=job.kind, meta={"job_id": job.id}))
        except Exception as exc:  # noqa: BLE001 — surface on the row, don't crash the worker
            log.warning("job %s (%s) failed: %s", job_id, job.kind, exc)
            job.status = "error"
            job.error = str(exc)[:500]
        db.commit()
    finally:
        db.close()
