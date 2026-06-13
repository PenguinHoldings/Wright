"""POST /api/chat — the Resolver endpoint. Stateless: the frontend ships a scene snapshot
and the waypoint registry; the backend resolves intent → typed tool calls and returns."""
import dataclasses
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from config import DEFAULT_PROVIDER, get_profile, load_assets
from resolver.base import get_resolver
from resolver.prompt import build_system_prompt

router = APIRouter(prefix="/api")


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    profile_id: str = "japandi"
    provider: str | None = None
    scene: dict = Field(default_factory=dict)              # SceneSummary from the frontend
    waypoints: dict = Field(default_factory=dict)          # WaypointRegistry from the frontend
    recent_edits: list[dict] = Field(default_factory=list) # Rolling session memory (last N edits)


@router.post("/chat")
def chat(req: ChatRequest) -> dict:
    provider = req.provider or DEFAULT_PROVIDER
    resolver = get_resolver(provider)
    profile = get_profile(req.profile_id)
    system_prompt = build_system_prompt(profile, load_assets(), req.waypoints, req.scene, req.recent_edits)
    messages = [{"role": m.role, "content": m.content} for m in req.messages]

    result = resolver.resolve(messages, system_prompt)
    return {
        "trace": [dataclasses.asdict(t) for t in result.trace],
        "tool_calls": [dataclasses.asdict(tc) for tc in result.tool_calls],
        "message": result.message,
        "provider": provider,
    }
