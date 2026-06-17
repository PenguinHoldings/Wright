"""POST /api/chat — the Resolver endpoint. Stateless: the frontend ships a scene snapshot
and the waypoint registry; the backend resolves intent → typed tool calls and returns.

POST /api/chat/stream — same inputs, but server-sent events: one `tool_call` event per call
as it is generated, then a `message` event, then `done`. Lets the UI light up steps at real
first-token latency instead of after the whole batch."""
import dataclasses
import json
from typing import Literal

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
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
    selection_item_ids: list[str] = Field(default_factory=list)  # Canvas-selected item ids, if any
    can_undo: bool = False                                 # Is there an edit to undo?
    can_redo: bool = False                                 # Is there an undone edit to redo?


@router.post("/chat")
def chat(req: ChatRequest) -> dict:
    provider = req.provider or DEFAULT_PROVIDER
    resolver = get_resolver(provider)
    profile = get_profile(req.profile_id)
    system_prompt = build_system_prompt(profile, load_assets(), req.waypoints, req.scene, req.recent_edits, req.selection_item_ids, req.can_undo, req.can_redo)
    messages = [{"role": m.role, "content": m.content} for m in req.messages]

    result = resolver.resolve(messages, system_prompt)
    return {
        "trace": [dataclasses.asdict(t) for t in result.trace],
        "tool_calls": [dataclasses.asdict(tc) for tc in result.tool_calls],
        "message": result.message,
        "provider": provider,
    }


@router.post("/chat/stream")
def chat_stream(req: ChatRequest) -> StreamingResponse:
    provider = req.provider or DEFAULT_PROVIDER
    resolver = get_resolver(provider)
    profile = get_profile(req.profile_id)
    system_prompt = build_system_prompt(profile, load_assets(), req.waypoints, req.scene, req.recent_edits, req.selection_item_ids, req.can_undo, req.can_redo)
    messages = [{"role": m.role, "content": m.content} for m in req.messages]

    def event_stream():
        try:
            for event in resolver.resolve_stream(messages, system_prompt):
                yield f"data: {json.dumps(event)}\n\n"
        except Exception as exc:  # surface as a stream event so the client can show it
            yield f"data: {json.dumps({'type': 'error', 'detail': str(exc)})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
