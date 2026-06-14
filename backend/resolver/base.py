"""Provider-agnostic Resolver interface (Stage 1 of the compiler).

The Resolver turns a designer's utterance + scene snapshot + active Style Profile into a
list of typed tool calls. It is stateless and small-model-first; providers are swappable.
"""
from abc import ABC, abstractmethod
from collections.abc import Iterator
from dataclasses import dataclass, field

from .prompt import SystemPrompt


@dataclass
class TraceItem:
    kind: str  # "resolved" | "asset" | "apply" | "info" | "error"
    label: str
    value: str


@dataclass
class ToolCall:
    name: str
    arguments: dict


@dataclass
class ResolverResponse:
    trace: list[TraceItem] = field(default_factory=list)
    tool_calls: list[ToolCall] = field(default_factory=list)
    message: str | None = None


class Resolver(ABC):
    @abstractmethod
    def resolve(self, messages: list[dict], system_prompt: SystemPrompt) -> ResolverResponse:
        """Single-turn resolution → structured trace + typed tool calls."""

    def resolve_stream(self, messages: list[dict], system_prompt: SystemPrompt) -> Iterator[dict]:
        """Yield events as the resolution arrives — `{"type":"tool_call", "name", "arguments"}`
        per call, then optionally `{"type":"message","text"}`. Default: run the blocking
        resolve() and replay it as events, so every provider works through the stream endpoint
        even if it can't stream token-by-token. Providers that can stream override this."""
        resp = self.resolve(messages, system_prompt)
        for tc in resp.tool_calls:
            yield {"type": "tool_call", "name": tc.name, "arguments": tc.arguments}
        if resp.message and not resp.tool_calls:
            yield {"type": "message", "text": resp.message}


def get_resolver(provider: str) -> Resolver:
    if provider == "anthropic":
        from .providers.anthropic import AnthropicResolver
        return AnthropicResolver()
    if provider == "gemini":
        from .providers.gemini import GeminiResolver
        return GeminiResolver()
    if provider == "openrouter":
        from .providers.openrouter import OpenRouterResolver
        return OpenRouterResolver()
    raise ValueError(f"Unknown provider {provider!r}. Valid: anthropic, gemini, openrouter")
