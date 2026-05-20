import json
import os
import httpx
from .provider import Resolver, ResolverResponse, TraceItem, ToolCall
from .tools import get_tool_schemas
from .anthropic_driver import _build_trace

GROQ_BASE = "https://api.groq.com/openai/v1"

# Groq's best model for tool use. Override via GROQ_MODEL env var.
# Alternatives: llama-3.1-70b-versatile, llama-3.1-8b-instant, mixtral-8x7b-32768
DEFAULT_MODEL = "llama-3.3-70b-versatile"


class GroqResolver(Resolver):
    def __init__(self) -> None:
        self.api_key = os.environ.get("GROQ_API_KEY", "")
        self.model = os.environ.get("GROQ_MODEL", DEFAULT_MODEL)

    def resolve(
        self, messages: list[dict], system_prompt: str, tools: list[dict]
    ) -> ResolverResponse:
        groq_messages = [{"role": "system", "content": system_prompt}] + messages
        tool_schemas = get_tool_schemas("openai")

        payload = {
            "model": self.model,
            "messages": groq_messages,
            "tools": tool_schemas,
            "tool_choice": "auto",
            "temperature": 0.1,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        with httpx.Client(timeout=120) as client:
            resp = client.post(
                f"{GROQ_BASE}/chat/completions",
                json=payload,
                headers=headers,
            )
            if not resp.is_success:
                try:
                    body = resp.json()
                    detail = body.get("error", {}).get("message") or json.dumps(body)
                except Exception:
                    detail = resp.text
                raise RuntimeError(f"Groq {resp.status_code} ({self.model}): {detail}")
            data = resp.json()

        choice = (data.get("choices") or [{}])[0]
        msg = choice.get("message", {})
        raw_tool_calls = msg.get("tool_calls") or []
        content = msg.get("content")

        trace: list[TraceItem] = []
        tool_calls: list[ToolCall] = []
        for tc in raw_tool_calls:
            fn = tc.get("function", {})
            name = fn.get("name", "")
            raw_args = fn.get("arguments", "{}")
            try:
                args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
            except Exception:
                args = {}
            trace.extend(_build_trace(name, args))
            tool_calls.append(ToolCall(name=name, arguments=args))

        return ResolverResponse(trace=trace, tool_calls=tool_calls, message=content or None)
