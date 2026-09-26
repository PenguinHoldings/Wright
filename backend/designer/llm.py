"""One stateless designer round against OpenRouter, with the 8-tool surface."""
import json
import os

import httpx

from resolver.errors import ResolverFailure, classify_resolver_error, missing_provider_key, provider_status_failure

from .prompt import DesignerPrompt
from .tools import TOOL_NAMES, openai_tools

OPENROUTER_BASE = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "deepseek/deepseek-v4-flash"


def has_key() -> bool:
    return bool(os.environ.get("OPENROUTER_API_KEY"))


def run_round(messages: list[dict], prompt: DesignerPrompt, model: str | None = None) -> dict:
    """Return {"tool_calls": [{"id","name","arguments"}], "message": str|None, "model": str}."""
    key = os.environ.get("OPENROUTER_API_KEY", "")
    if not key:
        raise missing_provider_key()
    model = model or os.environ.get("DESIGNER_MODEL") or os.environ.get("OPENROUTER_MODEL") or DEFAULT_MODEL
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": [
                {"type": "text", "text": prompt.stable, "cache_control": {"type": "ephemeral"}},
                {"type": "text", "text": prompt.volatile},
            ]},
            *messages,
        ],
        "tools": openai_tools(),
        "tool_choice": "auto",
        "temperature": float(os.environ.get("DESIGNER_TEMPERATURE", "0.3")),
        "max_tokens": int(os.environ.get("DESIGNER_MAX_TOKENS", "4096")),
    }
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json", "X-Title": "Wright"}
    try:
        with httpx.Client(timeout=90) as client:
            resp = client.post(f"{OPENROUTER_BASE}/chat/completions", json=payload, headers=headers)
        if not resp.is_success:
            raise provider_status_failure(resp.status_code, body=resp.text)
        data = resp.json()
    except ResolverFailure:
        raise
    except Exception as exc:  # noqa: BLE001 — provider boundary
        raise classify_resolver_error(exc) from exc

    msg = (data.get("choices") or [{}])[0].get("message", {})
    calls = []
    for i, tc in enumerate(msg.get("tool_calls") or []):
        fn = tc.get("function", {})
        name = fn.get("name", "")
        if name not in TOOL_NAMES:
            continue
        raw = fn.get("arguments", "{}")
        try:
            args = json.loads(raw) if isinstance(raw, str) else (raw or {})
        except json.JSONDecodeError:
            args = {}
        calls.append({"id": tc.get("id") or f"call_{i}", "name": name, "arguments": args})
    content = msg.get("content")
    return {"tool_calls": calls, "message": content.strip() if isinstance(content, str) and content.strip() else None, "model": model, "usage": data.get("usage")}
