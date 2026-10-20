"""Account erasure for the app-owned data plane.

Supabase Auth remains the identity provider and must be deleted through its operator/service
role flow separately.  This endpoint removes the authenticated user's Wright database rows,
including projects, snapshots, jobs, usage records, and share capabilities.  Analytics rows are
anonymized rather than deleted so the erasure itself remains auditable without retaining the
account identity.
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from db import get_session

router = APIRouter(prefix="/api/account")


class AccountDeletionResult(BaseModel):
    deleted: bool
    audit_event_id: str
    projects_deleted: int
    scene_versions_deleted: int
    share_links_deleted: int
    jobs_deleted: int
    usage_events_deleted: int
    analytics_anonymized: int
    leads_deleted: int = 0


@router.delete("", response_model=AccountDeletionResult)
def delete_account(
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> AccountDeletionResult:
    """Erase all app-owned rows for the caller in one transaction.

    The audit row is inserted before the account row is removed, then all prior analytics rows
    are anonymized.  This is explicit instead of relying only on database cascades so SQLite's
    development/test databases have the same deletion semantics as production Postgres.
    """
    project_ids = list(
        db.scalars(select(models.Project.id).where(models.Project.user_id == user.id))
    )
    project_count = len(project_ids)

    scene_versions = 0
    if project_ids:
        scene_versions = db.scalar(
            select(func.count())
            .select_from(models.SceneVersion)
            .where(models.SceneVersion.project_id.in_(project_ids))
        ) or 0

    share_links = db.scalar(
        select(func.count())
        .select_from(models.ShareLink)
        .where(models.ShareLink.user_id == user.id)
    ) or 0
    jobs = db.scalar(
        select(func.count()).select_from(models.Job).where(models.Job.user_id == user.id)
    ) or 0
    usage_events = db.scalar(
        select(func.count())
        .select_from(models.UsageEvent)
        .where(models.UsageEvent.user_id == user.id)
    ) or 0
    leads = db.scalar(
        select(func.count()).select_from(models.Lead).where(models.Lead.user_id == user.id)
    ) or 0
    analytics = db.scalar(
        select(func.count())
        .select_from(models.AnalyticsEvent)
        .where(models.AnalyticsEvent.user_id == user.id)
    ) or 0

    audit = models.AnalyticsEvent(
        user_id=user.id,
        session_id="account-delete",
        name="account_deleted",
        props={
            "projects_deleted": project_count,
            "scene_versions_deleted": scene_versions,
            "share_links_deleted": share_links,
            "jobs_deleted": jobs,
            "usage_events_deleted": usage_events,
            "leads_deleted": leads,
            "analytics_anonymized": analytics + 1,
        },
    )
    db.add(audit)
    db.flush()  # materialize the audit id before the owning user is removed
    # Join the audit record to itself without retaining the deleted account id in a session
    # identifier.
    audit.session_id = f"account-delete:{audit.id}"[:64]

    # Remove all account-owned application data explicitly.  Share links are deleted before
    # projects so both their user and project ownership paths are covered without relying on
    # backend-specific FK cascade behaviour.
    db.execute(delete(models.ShareLink).where(models.ShareLink.user_id == user.id))
    if project_ids:
        db.execute(
            delete(models.SceneVersion).where(models.SceneVersion.project_id.in_(project_ids))
        )
        db.execute(delete(models.Project).where(models.Project.id.in_(project_ids)))
    db.execute(delete(models.Job).where(models.Job.user_id == user.id))
    db.execute(delete(models.UsageEvent).where(models.UsageEvent.user_id == user.id))
    # A lead holds a name and phone number: it goes with the account, not left behind unowned.
    db.execute(delete(models.Lead).where(models.Lead.user_id == user.id))

    # Historical analytics are retained only in anonymized form.  This also anonymizes the
    # account_deleted row, leaving a durable deletion record without a retained identity link.
    db.execute(
        update(models.AnalyticsEvent)
        .where(models.AnalyticsEvent.user_id == user.id)
        .values(user_id=None)
    )
    db.delete(user)
    db.commit()

    return AccountDeletionResult(
        deleted=True,
        audit_event_id=audit.id,
        projects_deleted=project_count,
        scene_versions_deleted=scene_versions,
        share_links_deleted=share_links,
        jobs_deleted=jobs,
        usage_events_deleted=usage_events,
        analytics_anonymized=analytics + 1,
        leads_deleted=leads,
    )
