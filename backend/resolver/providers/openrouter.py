"""OpenRouter Resolver — access many models (incl. small/cheap ones) via one OpenAI-style
chat-completions API. Set OPENROUTER_MODEL to any tool-use-capable model."""
import json
import os

import httpx

from ..base import Resolver, ResolverResponse, ToolCall, TraceItem
from ..prompt import SystemPrompt
from ..tools import get_tool_schemas
from ..trace import build_trace

OPENROUTER_BASE = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "openai/gpt-4o-mini"
# Provider routing preference. "throughput" picks the fastest-serving backend for the model;
# set OPENROUTER_PROVIDER_SORT="" (or "price") to opt out / favour cost instead.
DEFAULT_SORT = "throughput"


class OpenRouterResolver(Resolver):
    def __init__(self) -> None:
        self.api_key = os.environ.get("OPENROUTER_API_KEY", "")
        self.model = os.environ.get("OPENROUTER_MODEL", DEFAULT_MODEL)
        self.sort = os.environ.get("OPENROUTER_PROVIDER_SORT", DEFAULT_SORT).strip()
        if not self.api_key:
            raise RuntimeError("OPENROUTER_API_KEY is not set")

    def resolve(self, messages: list[dict], system_prompt: SystemPrompt) -> ResolverResponse:
        # Split system into a cached stable block + an uncached volatile block. The
        # `cache_control` breakpoint is honored by providers that need it (Claude) and
        # harmlessly ignored by those that cache the prefix automatically (DeepSeek, OpenAI,
        # Gemini) — so caching works the same whatever OPENROUTER_MODEL is set to.
        system_content = [
            {"type": "text", "text": system_prompt.stable, "cache_control": {"type": "ephemeral"}},
            {"type": "text", "text": system_prompt.volatile},
        ]
        payload = {
            "model": self.model,
            "messages": [{"role": "system", "content": system_content}, *messages],
            "tools": get_tool_schemas("openai"),
            "tool_choice": "auto",
            "temperature": 0.1,
        }
        if self.sort:
            payload["provider"] = {"sort": self.sort}
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://wright.app",
            "X-Title": "Wright",
        }

        with httpx.Client(timeout=120) as client:
            resp = client.post(f"{OPENROUTER_BASE}/chat/completions", json=payload, headers=headers)
            if not resp.is_success:
                detail = resp.text
                try:
                    body = resp.json()
                    body_str = json.dumps(body)
                    if "prompt" in body_str and "required" in body_str:
                        raise RuntimeError(
                            f"Model '{self.model}' is not OpenAI-chat-compatible on OpenRouter. "
                            "Try openai/gpt-4o-mini, anthropic/claude-3-haiku, or "
                            "meta-llama/llama-3.1-8b-instruct:free."
                        )
                    detail = body.get("error", {}).get("message") or body_str
                except RuntimeError:
                    raise
                except Exception:
                    pass
                raise RuntimeError(f"OpenRouter {resp.status_code} ({self.model}): {detail}")
            data = resp.json()

        msg = (data.get("choices") or [{}])[0].get("message", {})
        content = msg.get("content")

        trace: list[TraceItem] = []
        tool_calls: list[ToolCall] = []
        for tc in msg.get("tool_calls") or []:
            fn = tc.get("function", {})
            name = fn.get("name", "")
            raw_args = fn.get("arguments", "{}")
            try:
                args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})
            except Exception:
                args = {}
            trace.extend(build_trace(name, args))
            tool_calls.append(ToolCall(name=name, arguments=args))

        return ResolverResponse(trace=trace, tool_calls=tool_calls, message=content if not tool_calls else None)
