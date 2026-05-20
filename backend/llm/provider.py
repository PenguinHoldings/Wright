"""Provider-agnostic Resolver interface for the Wright compiler."""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field


@dataclass
class TraceItem:
    kind: str   # "resolved" | "asset" | "apply" | "info" | "error"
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
    message: str | None = None  # prose response when no tool calls emitted


class Resolver(ABC):
    @abstractmethod
    def resolve(
        self,
        messages: list[dict],
        system_prompt: str,
        tools: list[dict],
    ) -> ResolverResponse:
        """Single-turn resolution. Returns structured trace + tool calls."""


def get_resolver(provider: str = "anthropic") -> Resolver:
    if provider == "anthropic":
        from .anthropic_driver import AnthropicResolver
        return AnthropicResolver()
    if provider == "gemini":
        from .gemini_driver import GeminiResolver
        return GeminiResolver()
    if provider == "ollama":
        from .ollama_driver import OllamaResolver
        return OllamaResolver()
    if provider == "openrouter":
        from .openrouter_driver import OpenRouterResolver
        return OpenRouterResolver()
    if provider == "groq":
        from .groq_driver import GroqResolver
        return GroqResolver()
    raise ValueError(f"Unknown provider {provider!r}. Valid: anthropic, gemini, ollama, openrouter, groq")
