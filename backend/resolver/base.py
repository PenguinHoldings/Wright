"""Provider-agnostic Resolver interface (Stage 1 of the compiler).

The Resolver turns a designer's utterance + scene snapshot + active Style Profile into a
list of typed tool calls. It is stateless and small-model-first; providers are swappable.
"""
from abc import ABC, abstractmethod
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
