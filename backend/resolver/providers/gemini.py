"""Gemini Resolver — the alternate (and cheaper/local-adjacent) provider for Bet 1 evals."""
import os
import time

from ..base import Resolver, ResolverResponse, ToolCall, TraceItem
from ..prompt import SystemPrompt
from ..tools import TOOL_SCHEMAS
from ..trace import build_trace

DEFAULT_MODEL = "gemini-2.5-flash"


def _build_gemini_tools():
    from google.genai import types as gtypes

    declarations = []
    for schema in TOOL_SCHEMAS:
        params = dict(schema["input_schema"])
        if params.get("required") == []:
            del params["required"]
        for prop in params.get("properties", {}).values():
            if isinstance(prop, dict) and prop.get("required") == []:
                del prop["required"]
        declarations.append(gtypes.FunctionDeclaration(name=schema["name"], description=schema["description"], parameters=params))
    return [gtypes.Tool(function_declarations=declarations)]


class GeminiResolver(Resolver):
    def __init__(self) -> None:
        from google import genai

        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        self.client = genai.Client(api_key=api_key)
        self.model = os.environ.get("GEMINI_MODEL", DEFAULT_MODEL)

    def resolve(self, messages: list[dict], system_prompt: SystemPrompt) -> ResolverResponse:
        from google.genai import types as gtypes

        # Gemini caches the system_instruction prefix implicitly; the stable→volatile ordering
        # from build_system_prompt is what makes that prefix actually reusable.
        system_text = system_prompt.text

        contents = [
            gtypes.Content(role="model" if m["role"] == "assistant" else "user", parts=[gtypes.Part(text=m["content"])])
            for m in messages
        ]

        response = None
        for attempt in range(4):
            try:
                response = self.client.models.generate_content(
                    model=self.model,
                    contents=contents,
                    config=gtypes.GenerateContentConfig(
                        system_instruction=system_text,
                        tools=_build_gemini_tools(),
                        temperature=0.1,
                    ),
                )
                break
            except Exception as exc:
                if ("429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc)) and attempt < 3:
                    time.sleep(15 * (attempt + 1))
                else:
                    raise
        if response is None:
            raise RuntimeError("Gemini: exhausted retries")

        trace: list[TraceItem] = []
        tool_calls: list[ToolCall] = []
        message: str | None = None

        candidate = response.candidates[0] if response.candidates else None
        if candidate and candidate.content and candidate.content.parts:
            for part in candidate.content.parts:
                fc = getattr(part, "function_call", None)
                if fc and fc.name:
                    args = dict(fc.args) if fc.args else {}
                    trace.extend(build_trace(fc.name, args))
                    tool_calls.append(ToolCall(name=fc.name, arguments=args))
                elif getattr(part, "text", None):
                    message = part.text

        if tool_calls:
            message = None
        return ResolverResponse(trace=trace, tool_calls=tool_calls, message=message)
