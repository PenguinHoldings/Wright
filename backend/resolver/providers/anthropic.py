"""Anthropic Resolver — small-model-first (Haiku), escalating to Sonnet only when the
small model returns no tool call. This is Bet 1 in practice (research §3.3/§3.4)."""
import os

from anthropic import Anthropic

from ..base import Resolver, ResolverResponse, ToolCall, TraceItem
from ..prompt import SystemPrompt
from ..tools import get_tool_schemas
from ..trace import build_trace

HAIKU = "claude-haiku-4-5-20251001"
SONNET = "claude-sonnet-4-6"

_client: Anthropic | None = None


def _get_client() -> Anthropic:
    global _client
    if _client is None:
        _client = Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
    return _client


class AnthropicResolver(Resolver):
    def __init__(self, model: str = HAIKU, _can_escalate: bool = True):
        self.model = model
        self._can_escalate = _can_escalate

    def resolve(self, messages: list[dict], system_prompt: SystemPrompt) -> ResolverResponse:
        # Cache the stable prefix (tools + invariant instructions + catalog); the volatile
        # block (live scene/profile/edits) follows uncached.
        system = [
            {"type": "text", "text": system_prompt.stable, "cache_control": {"type": "ephemeral"}},
            {"type": "text", "text": system_prompt.volatile},
        ]
        response = _get_client().messages.create(
            model=self.model,
            max_tokens=4096,
            system=system,
            messages=messages,
            tools=get_tool_schemas("anthropic"),
        )

        tool_blocks = [b for b in response.content if b.type == "tool_use"]
        text_blocks = [b for b in response.content if b.type == "text"]

        if not tool_blocks and self._can_escalate and self.model == HAIKU:
            return AnthropicResolver(model=SONNET, _can_escalate=False).resolve(messages, system_prompt)

        trace: list[TraceItem] = []
        tool_calls: list[ToolCall] = []
        for block in tool_blocks:
            trace.extend(build_trace(block.name, block.input))
            tool_calls.append(ToolCall(name=block.name, arguments=block.input))

        message = text_blocks[0].text if text_blocks and not tool_calls else None
        return ResolverResponse(trace=trace, tool_calls=tool_calls, message=message)
