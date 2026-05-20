import json
import os
import httpx
from .provider import Resolver, ResolverResponse, TraceItem, ToolCall
from .tools import get_tool_schemas
from .anthropic_driver import _build_trace


class OllamaResolver(Resolver):
    def __init__(self) -> None:
        self.base_url = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")
        self.model = os.environ.get("OLLAMA_MODEL", "llama3.1:8b")

    def resolve(
        self, messages: list[dict], system_prompt: str, tools: list[dict]
    ) -> ResolverResponse:
        ollama_messages = [{"role": "system", "content": system_prompt}] + messages

        with httpx.Client(timeout=120) as client:
            resp = client.post(
                f"{self.base_url}/v1/chat/completions",
                json={
                    "model": self.model,
                    "messages": ollama_messages,
                    "tools": get_tool_schemas("openai"),
                    "tool_choice": "auto",
                    "stream": False,
                    "temperature": 0.1,
                },
                headers={"Content-Type": "application/json"},
            )
            resp.raise_for_status()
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
