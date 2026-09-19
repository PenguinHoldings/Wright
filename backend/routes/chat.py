"""POST /api/chat — the Resolver endpoint. Stateless: the frontend ships a scene snapshot
and the waypoint registry; the backend resolves intent → typed tool calls and returns.

POST /api/chat/stream — same inputs, but server-sent events: one `tool_call` event per call
as it is generated, then a `message` event, then `done`. Lets the UI light up steps at real
first-token latency instead of after the whole batch."""
import dataclasses
import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import models
from auth import get_current_user
from config import DEFAULT_PROVIDER, VISION_MODEL, get_profile, load_assets
from db import get_session
from resolver.base import get_resolver
from resolver.errors import classify_resolver_error
from resolver.prompt import build_system_prompt, is_fitout_turn
from services.quota import enforce_quota
from services.usage import record_usage

router = APIRouter(prefix="/api")


class ChatRequest(BaseModel):
    # Raw OpenAI-shaped messages passed straight through to the provider. Kept as dicts (not a
    # strict model) so the agentic loop can include assistant `tool_calls` turns and
    # `role:"tool"` result turns alongside plain user/assistant text.
    messages: list[dict]
    profile_id: str = "japandi"
    provider: str | None = None
    model: str | None = None                               # OpenRouter model override (UI picker)
    scene: dict = Field(default_factory=dict)              # SceneSummary from the frontend
    waypoints: dict = Field(default_factory=dict)          # WaypointRegistry from the frontend
    recent_edits: list[dict] = Field(default_factory=list) # Rolling session memory (last N edits)
    selection_item_ids: list[str] = Field(default_factory=list)  # Canvas-selected item ids, if any
    can_undo: bool = False                                 # Is there an edit to undo?
    can_redo: bool = False                                 # Is there an undone edit to redo?
    # W2 — references reach the resolver as TEXT (retrieval + pinned index lines) unless the
    # user explicitly attached images, in which case the turn goes multimodal (W2.3).
    reference_matches: list[str] = Field(default_factory=list)   # compact index lines, top-k + pinned
    confirmed_decisions: list[str] = Field(default_factory=list) # "key=value (refId)" lines (W2.5)
    attached_ref_urls: list[str] = Field(default_factory=list)   # image URLs attached to THIS turn
    bill_egp: int | None = None                                  # live bill total (finishes + furniture)
    budget_egp: int | None = None                                # active target budget, if set (W4)


def _fitout(messages: list[dict]) -> bool:
    """Does the newest user turn call for the construction sequence? The full sequence is
    injected into the VOLATILE tail only when it does, so ordinary styling turns no longer
    pay ~450 tokens for a workflow they will never run. The capability itself stays
    advertised in the cached prefix, so the features remain discoverable either way."""
    for m in reversed(messages or []):
        if m.get("role") == "user":
            c = m.get("content")
            if isinstance(c, list):  # multimodal turn: concatenate the text parts
                c = " ".join(p.get("text", "") for p in c if isinstance(p, dict))
            return is_fitout_turn(str(c or ""))
    return False


def _apply_model(resolver, provider: str, model: str | None) -> None:
    """Honor the UI's model picker for OpenRouter (the resolver reads its model from env by
    default; this overrides it per request). No-op for other providers."""
    if model and provider == "openrouter" and hasattr(resolver, "model"):
        resolver.model = model


def _history_has_images(messages: list[dict]) -> bool:
    """Does any earlier turn carry an image?

    A reference the user pinned anchors the whole session, so the client keeps those turns as
    multimodal content parts rather than flattening them to text. That means a LATER turn can
    be text-only and still need a vision model -- routing on `attached_ref_urls` alone sent
    such a turn to the text default, which then received image parts it cannot read.
    """
    for m in messages or []:
        c = m.get("content")
        if isinstance(c, list) and any(
            isinstance(p, dict) and p.get("type") == "image_url" for p in c
        ):
            return True
    return False


def _provider_label(provider: str) -> str:
    return {
        "openrouter": "OpenRouter",
        "gemini": "Gemini",
        "anthropic": "Anthropic",
    }.get(provider, "AI service")


def _configured_resolver(provider: str):
    """Construct a resolver without exposing constructor/provider failures to the client."""
    try:
        return get_resolver(provider)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Unsupported AI provider.") from exc
    except Exception as exc:  # noqa: BLE001 — provider boundary must stay user-safe
        failure = classify_resolver_error(exc, provider=_provider_label(provider))
        raise HTTPException(status_code=503, detail=failure.detail) from exc


def _prepare(req: "ChatRequest", resolver, provider: str) -> list[dict]:
    """W2.3 — when reference images are attached, the last user message becomes multimodal
    content parts and the turn routes to the vision model. A turn whose HISTORY holds images
    routes there too. Genuinely text-only turns pass through on the cheap default model."""
    # An explicitly requested model is honoured as-is. Overriding it here silently defeated
    # the UI's model picker on any turn with an image, and made it impossible to evaluate a
    # multimodal model on image turns at all -- every such turn was quietly rerouted.
    # VISION_MODEL is empty unless someone pins a text-only default, so normally nothing is
    # rerouted and the session stays on ONE model start to finish.
    may_route = bool(VISION_MODEL) and provider == "openrouter" and hasattr(resolver, "model") and not req.model

    if not req.attached_ref_urls:
        if may_route and _history_has_images(req.messages):
            resolver.model = VISION_MODEL
        return req.messages
    if may_route:
        resolver.model = VISION_MODEL
    messages = [dict(m) for m in req.messages]
    for m in reversed(messages):
        if m.get("role") == "user" and isinstance(m.get("content"), str):
            m["content"] = [
                {"type": "text", "text": m["content"]},
                *({"type": "image_url", "image_url": {"url": u}} for u in req.attached_ref_urls),
            ]
            break
    return messages


@router.post("/chat")
def chat(
    req: ChatRequest,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> dict:
    enforce_quota(db, user.id, "resolver")
    provider = req.provider or DEFAULT_PROVIDER
    resolver = _configured_resolver(provider)
    _apply_model(resolver, provider, req.model)
    profile = get_profile(req.profile_id)
    system_prompt = build_system_prompt(profile, load_assets(), req.waypoints, req.scene, req.recent_edits, req.selection_item_ids, req.can_undo, req.can_redo, req.reference_matches, req.confirmed_decisions, req.bill_egp, req.budget_egp, _fitout(req.messages))

    try:
        result = resolver.resolve(_prepare(req, resolver, provider), system_prompt)
    except Exception as exc:  # noqa: BLE001 — sync provider failures need the same safe contract
        failure = classify_resolver_error(exc, provider=_provider_label(provider))
        raise HTTPException(status_code=503, detail=failure.detail) from exc
    record_usage(db, user.id, "resolver", meta={"provider": provider})
    return {
        "trace": [dataclasses.asdict(t) for t in result.trace],
        "tool_calls": [dataclasses.asdict(tc) for tc in result.tool_calls],
        "message": result.message,
        "provider": provider,
    }


@router.post("/chat/stream")
def chat_stream(
    req: ChatRequest,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_current_user),
) -> StreamingResponse:
    enforce_quota(db, user.id, "resolver")
    provider = req.provider or DEFAULT_PROVIDER
    resolver = _configured_resolver(provider)
    _apply_model(resolver, provider, req.model)
    profile = get_profile(req.profile_id)
    system_prompt = build_system_prompt(profile, load_assets(), req.waypoints, req.scene, req.recent_edits, req.selection_item_ids, req.can_undo, req.can_redo, req.reference_matches, req.confirmed_decisions, req.bill_egp, req.budget_egp, _fitout(req.messages))
    messages = _prepare(req, resolver, provider)
    # One /chat/stream call == one resolver (OpenRouter) round == one metered unit.
    record_usage(db, user.id, "resolver", meta={"provider": provider, "stream": True})

    def event_stream():
        try:
            for event in resolver.resolve_stream(messages, system_prompt):
                yield f"data: {json.dumps(event)}\n\n"
        except Exception as exc:  # surface as a stream event so the client can show it
            failure = classify_resolver_error(exc, provider=_provider_label(provider))
            yield f"data: {json.dumps({'type': 'error', 'code': failure.code, 'detail': failure.detail})}\n\n"
        # `done` is emitted after success or an upstream socket/provider failure, so the browser
        # can clear its streaming state instead of leaving the composer stuck. It intentionally
        # stays outside `finally`: yielding while a client is closing the generator would turn a
        # normal disconnect into "generator ignored GeneratorExit".
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
