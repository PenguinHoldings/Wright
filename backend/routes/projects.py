"""Projects API (Stage B) — durable scenes, off localStorage.

Every query is scoped to the authenticated user. Ownership is enforced on every read: a
project that isn't yours returns 404 (not 403 — don't leak that the id exists). Saving a
scene snapshots the previous state into scene_versions, capped per project.
"""
from copy import deepcopy
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from db import get_session

router = APIRouter(prefix="/api/projects")

# Capped snapshot history per project — keeps scene_versions bounded (day-one retention call).
MAX_HISTORY = 30


class ProjectIn(BaseModel):
    name: str = "Untitled"
    scene: dict = Field(default_factory=dict)


class ProjectUpdate(BaseModel):
    name: str | None = None
    scene: dict | None = None
    # Wright project documents carry a monotonically increasing graphRevision. A client must
    # declare which revision it edited so a stale browser never silently wins.
    base_revision: int | None = Field(default=None, ge=0)
    base_domain_revision: int | None = Field(default=None, ge=0)


class ProjectSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    schema_version: int
    created_at: datetime
    updated_at: datetime
    graph_revision: int = 0
    domain_revision: int = 0
    room_count: int = 0
    unresolved_count: int = 0
    budget_egp: float | None = None


class ProjectOut(ProjectSummary):
    scene: dict


def _owned(db: Session, user: models.User, project_id: str) -> models.Project:
    """Fetch a project only if it belongs to the caller. 404 on miss OR foreign owner."""
    p = db.get(models.Project, project_id)
    if p is None or p.user_id != user.id:
        raise HTTPException(status_code=404, detail="project not found")
    return p


def _summary(project: models.Project) -> ProjectSummary:
    scene = project.scene if isinstance(project.scene, dict) else {}
    graph = scene.get("graph") if isinstance(scene.get("graph"), dict) else {}
    nodes = graph.get("nodes") if isinstance(graph.get("nodes"), dict) else {}
    brief = scene.get("brief") if isinstance(scene.get("brief"), dict) else {}
    unresolved = scene.get("unresolved") if isinstance(scene.get("unresolved"), list) else []
    return ProjectSummary.model_validate(project).model_copy(
        update={
            "graph_revision": scene.get("graphRevision", 0),
            "domain_revision": scene.get("domainRevision", 0),
            "room_count": sum(1 for node in nodes.values() if isinstance(node, dict) and node.get("type") == "zone"),
            "unresolved_count": len(unresolved),
            "budget_egp": brief.get("targetBudgetEgp"),
        }
    )


@router.get("", response_model=list[ProjectSummary])
def list_projects(
    db: Session = Depends(get_session), user: models.User = Depends(get_current_user)
) -> list[ProjectSummary]:
    stmt = (
        select(models.Project)
        .where(models.Project.user_id == user.id)
        .order_by(models.Project.updated_at.desc())
    )
    return [_summary(project) for project in db.scalars(stmt)]


@router.post("", response_model=ProjectOut, status_code=201)
def create_project(
    body: ProjectIn,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> models.Project:
    p = models.Project(
        user_id=user.id,
        name=body.name,
        scene=body.scene,
        schema_version=models.CURRENT_SCHEMA_VERSION,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: str,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> models.Project:
    return _owned(db, user, project_id)


@router.put("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: str,
    body: ProjectUpdate,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> models.Project:
    p = _owned(db, user, project_id)
    canonical_name_update = body.name is not None and body.scene is None and isinstance(p.scene, dict) and p.scene.get("format") in {"wright-project/2", "wright-project/3"}
    if body.scene is not None or canonical_name_update:
        current_format = p.scene.get("format") if isinstance(p.scene, dict) else None
        if current_format in {"wright-project/2", "wright-project/3"} and body.base_revision is None:
            raise HTTPException(status_code=409, detail={"message": "base revision required"})
        if current_format == "wright-project/3" and body.base_domain_revision is None:
            raise HTTPException(status_code=409, detail={"message": "base domain revision required"})
        current_revision = p.scene.get("graphRevision", 0) if isinstance(p.scene, dict) else 0
        current_domain_revision = p.scene.get("domainRevision", 0) if isinstance(p.scene, dict) else 0
        graph_conflict = body.base_revision is not None and current_revision != body.base_revision
        domain_conflict = body.base_domain_revision is not None and current_domain_revision != body.base_domain_revision
        if graph_conflict or domain_conflict:
            detail = {
                "message": "project changed in another session",
                "current_revision": current_revision,
                "base_revision": body.base_revision,
            }
            if body.base_domain_revision is not None:
                detail.update({
                    "current_domain_revision": current_domain_revision,
                    "base_domain_revision": body.base_domain_revision,
                })
            raise HTTPException(
                status_code=409,
                detail=detail,
            )
    if body.name is not None:
        p.name = body.name
    if canonical_name_update:
        db.add(models.SceneVersion(project_id=p.id, scene=p.scene, schema_version=p.schema_version))
        next_scene = deepcopy(p.scene)
        is_v3 = next_scene.get("format") == "wright-project/3"
        next_graph_revision = int(next_scene.get("graphRevision", 0)) + (0 if is_v3 else 1)
        next_domain_revision = int(next_scene.get("domainRevision", 0)) + (1 if is_v3 else 0)
        next_scene["graphRevision"] = next_graph_revision
        if is_v3:
            next_scene["domainRevision"] = next_domain_revision
        meta = next_scene.get("meta") if isinstance(next_scene.get("meta"), dict) else {}
        next_scene["meta"] = {
            **meta,
            "name": body.name,
            "updatedAt": datetime.now(timezone.utc).isoformat(),
            "syncedGraphRevision": next_graph_revision,
            **({"syncedDomainRevision": next_domain_revision} if is_v3 else {}),
        }
        p.scene = next_scene
        p.schema_version = models.CURRENT_SCHEMA_VERSION
        _cap_history(db, p.id)
    if body.scene is not None:
        # Snapshot the outgoing scene before overwriting, then cap history.
        db.add(
            models.SceneVersion(
                project_id=p.id, scene=p.scene, schema_version=p.schema_version
            )
        )
        p.scene = body.scene
        p.schema_version = models.CURRENT_SCHEMA_VERSION
        _cap_history(db, p.id)
    db.commit()
    db.refresh(p)
    return p


@router.delete("/{project_id}", status_code=204)
def delete_project(
    project_id: str,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> None:
    project = _owned(db, user, project_id)
    # A project share is a bearer capability.  Delete its rows with the project instead of
    # relying on the FK's SET NULL action, otherwise a stale share token would continue to
    # expose the deleted render after the project disappeared.
    links = list(
        db.scalars(
            select(models.ShareLink).where(models.ShareLink.project_id == project.id)
        )
    )
    for link in links:
        db.delete(link)

    # Keep a durable, non-document audit trail in the first-party analytics table.  It is
    # intentionally written in the same transaction as the deletion, and contains only ids and
    # counts — never the scene, references, image URL, or share token.
    db.add(
        models.AnalyticsEvent(
            user_id=user.id,
            session_id=f"project-delete:{project.id}"[:64],
            name="project_deleted",
            props={"project_id": project.id, "share_links_deleted": len(links)},
        )
    )
    db.delete(project)
    db.commit()


def _cap_history(db: Session, project_id: str) -> None:
    """Keep only the most recent MAX_HISTORY snapshots for a project."""
    old = list(
        db.scalars(
            select(models.SceneVersion)
            .where(models.SceneVersion.project_id == project_id)
            .order_by(models.SceneVersion.created_at.desc())
            .offset(MAX_HISTORY)
        )
    )
    for v in old:
        db.delete(v)
