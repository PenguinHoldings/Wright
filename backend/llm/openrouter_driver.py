import json
import os
import httpx
from .provider import Resolver, ResolverResponse, TraceItem, ToolCall
from .tools import get_tool_schemas
from .anthropic_driver import _build_trace

OPENROUTER_BASE = "https://openrouter.ai/api/v1"

# Default: gpt-4o-mini has reliable tool-use and is cheap.
# Override via OPENROUTER_MODEL env var to any OpenRouter model that supports tools, e.g.:
#   anthropic/claude-3-haiku       anthropic/claude-3.5-sonnet
#   google/gemini-flash-1.5        google/gemini-2.0-flash-exp
#   meta-llama/llama-3.1-8b-instruct:free
DEFAULT_MODEL = "openai/gpt-4o-mini"


class OpenRouterResolver(Resolver):
    def __init__(self) -> None:
        self.api_key = os.environ.get("OPENROUTER_API_KEY", "")
        self.model = os.environ.get("OPENROUTER_MODEL", DEFAULT_MODEL)

    def resolve(
        self, messages: list[dict], system_prompt: str, tools: list[dict]
    ) -> ResolverResponse:
        openrouter_messages = [{"role": "system", "content": system_prompt}] + messages
        tool_schemas = get_tool_schemas("openrouter")

        payload = {
            "model": self.model,
            "messages": openrouter_messages,
            "tools": tool_schemas,
            "tool_choice": "auto",
            "temperature": 0.1,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://wright.app",
            "X-Title": "Wright",
        }

        with httpx.Client(timeout=120) as client:
            resp = client.post(
                f"{OPENROUTER_BASE}/chat/completions",
                json=payload,
                headers=headers,
            )
            if not resp.is_success:
                try:
                    body = resp.json()
                    # Detect the "prompt required" error — means the model routes
                    # through a non-chat-completions path on OpenRouter's side.
                    # This happens with google/gemini-2.5-pro (use the gemini provider
                    # via FAL instead) and some other Google / provider-native models.
                    body_str = json.dumps(body)
                    if "prompt" in body_str and "required" in body_str:
                        raise RuntimeError(
                            f"Model '{self.model}' is not OpenAI-chat-compatible on OpenRouter. "
                            "Use one of: openai/gpt-4o-mini, anthropic/claude-3-haiku, "
                            "google/gemini-flash-1.5, meta-llama/llama-3.1-8b-instruct:free. "
                            "For Gemini 2.5 Pro specifically, use --provider gemini instead."
                        )
                    detail = body.get("error", {}).get("message") or body_str
                except RuntimeError:
                    raise
                except Exception:
                    detail = resp.text
                raise RuntimeError(
                    f"OpenRouter {resp.status_code} ({self.model}): {detail}"
                )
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
