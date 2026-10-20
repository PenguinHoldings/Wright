"""ORM models (Stage B).

Day-one invariants baked in here so they never need a painful retrofit:
  - **Ownership on every user row.** `user_id` FKs everywhere; routes enforce ownership on
    every read (the IDOR guard — see routes/projects.py).
  - **Versioned scenes with a stamped schema.** `Project.scene` is the current snapshot;
    `SceneVersion` is capped history. Both carry `schema_version` so an IR change can be
    migrated, mirroring the frontend's localStorage migrate hook.
  - **Usage is first-class.** `UsageEvent` exists from the start so quotas, billing, and
    unit-economics are possible retroactively — you can't reconstruct events you never logged.
"""
import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from db import Base

# Portable JSON: SQLAlchemy maps this to JSONB on Postgres (Supabase) and JSON-encoded TEXT
# on SQLite, so the same model runs in dev and prod.
SceneJSON = JSON

CURRENT_SCHEMA_VERSION = 3


def _uuid() -> str:
    return uuid.uuid4().hex


def _now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Which managed provider vouched for this user, and their id there. Null for dev users.
    auth_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    auth_subject: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    projects: Mapped[list["Project"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(200), default="Untitled")
    # Current scene snapshot (denormalized for a fast open); history lives in scene_versions.
    scene: Mapped[dict] = mapped_column(SceneJSON, default=dict)
    schema_version: Mapped[int] = mapped_column(Integer, default=CURRENT_SCHEMA_VERSION)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now
    )

    owner: Mapped["User"] = relationship(back_populates="projects")
    versions: Mapped[list["SceneVersion"]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )


class SceneVersion(Base):
    """A snapshot-on-save of a project's scene. History is capped per project in the service
    layer (MAX_HISTORY) so the table can't grow without bound."""

    __tablename__ = "scene_versions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    scene: Mapped[dict] = mapped_column(SceneJSON, default=dict)
    schema_version: Mapped[int] = mapped_column(Integer, default=CURRENT_SCHEMA_VERSION)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    project: Mapped["Project"] = relationship(back_populates="versions")


class UsageEvent(Base):
    """One paid/metered action. The substrate for per-user quotas (Stage C), billing, and
    unit-economics. Log the event when the action happens; never try to backfill."""

    __tablename__ = "usage_events"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(40), index=True)  # resolver | render | index | sam3d
    units: Mapped[int] = mapped_column(Integer, default=1)
    cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    meta: Mapped[dict] = mapped_column(SceneJSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, index=True
    )


class AnalyticsEvent(Base):
    """One product/funnel event — distinct from UsageEvent (which meters *paid* actions for
    quotas/billing). This is the drop-off instrument: home viewed → project created → room built
    → chat sent → rendered → shared → share opened. `user_id` is nullable because the top of the
    funnel (a stranger opening a share link) is unauthenticated; `session_id` stitches a visitor's
    events together without needing an account. First-party only — no third-party trackers."""

    __tablename__ = "analytics_events"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    session_id: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(64), index=True)
    props: Mapped[dict] = mapped_column(SceneJSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, index=True
    )


class Job(Base):
    """A slow/paid action run off the request thread (render, photo->3D). The durable record
    behind the request -> job id -> poll contract. `idempotency_key` dedups retries so an
    identical request never double-bills (day-one card 05)."""

    __tablename__ = "jobs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(40), index=True)  # render | sam3d
    status: Mapped[str] = mapped_column(String(20), default="queued", index=True)  # queued|running|done|error
    params: Mapped[dict] = mapped_column(SceneJSON, default=dict)
    result: Mapped[dict | None] = mapped_column(SceneJSON, nullable=True)
    error: Mapped[str | None] = mapped_column(String(500), nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now
    )


class ShareLink(Base):
    """A public, read-only pointer to one render (the growth surface). Deliberately holds ONLY
    the render + room label — never references, bill, or account — so the public endpoint
    can't leak the owner's private work. Reached by an unguessable token; revocable."""

    __tablename__ = "share_links"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[str] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    project_id: Mapped[str | None] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    image_url: Mapped[str] = mapped_column(String(1000))
    title: Mapped[str] = mapped_column(String(200), default="A room in Wright")
    subtitle: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # The shared design itself (a small JSON list of choices, never a scene), so a short link can
    # open the room in 3D. A design carries no account data: the owner and project stay private.
    design: Mapped[dict | None] = mapped_column(SceneJSON, nullable=True)
    revoked: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # Share links are intentionally finite-lived.  Expiry is stored rather than calculated
    # from a mutable environment value at read time, so changing the configured TTL cannot
    # unexpectedly revive or shorten already-issued links.
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class DesignReview(Base):
    """A designed room waiting for (or carrying) a senior designer's sign-off.

    The designer agent submits a version (the Design, its note, the kit it worked in); a senior
    designer marks it up — notes pinned to pieces or points on the plan/camera — and approves it or
    asks for changes. The agent revises from the markup and submits the next version (parent_id).
    Every verdict is kept: it is how the agent's work is judged and, later, trained.
    """

    __tablename__ = "design_reviews"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    parent_id: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    title: Mapped[str] = mapped_column(String(200))
    brief: Mapped[str] = mapped_column(String(4000), default="")
    room_id: Mapped[str] = mapped_column(String(64))
    kit_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    design: Mapped[dict] = mapped_column(SceneJSON)
    agent_note: Mapped[str] = mapped_column(String(2000), default="")
    # pending → approved | changes; a revised version supersedes a "changes" one.
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    markups: Mapped[list] = mapped_column(SceneJSON, default=list)
    verdict_note: Mapped[str] = mapped_column(String(2000), default="")
    reviewer: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class OrderRequest(Base):
    """A client's request to order the made-to-measure pieces of a design from the workshop.

    Nothing is charged here: the workshop confirms sizes, finishes and the price on the rate card,
    then takes the deposit. Retail pieces are bought on the retailer's own site (links in the
    design's checkout). The request keeps the design and the order lines as they were sent.
    """

    __tablename__ = "order_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    phone: Mapped[str] = mapped_column(String(40))
    design: Mapped[dict] = mapped_column(SceneJSON)
    lines: Mapped[list] = mapped_column(SceneJSON, default=list)
    total: Mapped[int] = mapped_column(Integer, default=0)
    deposit: Mapped[int] = mapped_column(Integer, default=0)
    note: Mapped[str] = mapped_column(String(2000), default="")
    # requested → confirmed | declined
    status: Mapped[str] = mapped_column(String(16), default="requested", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)


class Lead(Base):
    """Someone who asked to have their designed home made real (branch `app`): who they are, how to
    reach them and what they designed. A lead is passed to a designer, contractor or showroom by
    hand for now; nothing is charged or promised here."""

    __tablename__ = "leads"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(40))
    area: Mapped[str] = mapped_column(String(120), default="")
    # What they want done: design | furniture | finishing | everything
    wants: Mapped[str] = mapped_column(String(16), default="everything")
    timing: Mapped[str] = mapped_column(String(32), default="")
    design: Mapped[dict | None] = mapped_column(SceneJSON, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="new", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
