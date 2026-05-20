import os
import time
from .provider import Resolver, ResolverResponse, TraceItem, ToolCall
from .tools import TOOL_SCHEMAS
from .anthropic_driver import _build_trace

# Default to flash — fast and cheap; override with GEMINI_MODEL env var.
# Valid values: gemini-2.5-flash, gemini-2.5-pro, gemini-2.0-flash, etc.
DEFAULT_MODEL = "gemini-2.5-flash"


def _build_gemini_tools():
    """Convert our tool schemas to the google-genai FunctionDeclaration format."""
    from google.genai import types as gtypes
    declarations = []
    for schema in TOOL_SCHEMAS:
        params = dict(schema["input_schema"])
        # Gemini rejects empty required lists
        if params.get("required") == []:
            del params["required"]
        # Recursively clean nested required lists
        for prop in params.get("properties", {}).values():
            if isinstance(prop, dict) and prop.get("required") == []:
                del prop["required"]
        declarations.append(
            gtypes.FunctionDeclaration(
                name=schema["name"],
                description=schema["description"],
                parameters=params,
            )
        )
    return [gtypes.Tool(function_declarations=declarations)]


class GeminiResolver(Resolver):
    def __init__(self) -> None:
        from google import genai
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        self.client = genai.Client(api_key=api_key)
        self.model = os.environ.get("GEMINI_MODEL", DEFAULT_MODEL)

    def resolve(
        self, messages: list[dict], system_prompt: str, tools: list[dict]
    ) -> ResolverResponse:
        from google.genai import types as gtypes

        # Convert OpenAI-style messages to Gemini content format.
        # Gemini roles: "user" | "model"  (not "assistant")
        gemini_contents = []
        for msg in messages:
            role = "model" if msg["role"] == "assistant" else "user"
            gemini_contents.append(
                gtypes.Content(role=role, parts=[gtypes.Part(text=msg["content"])])
            )

        for attempt in range(4):
            try:
                response = self.client.models.generate_content(
                    model=self.model,
                    contents=gemini_contents,
                    config=gtypes.GenerateContentConfig(
                        system_instruction=system_prompt,
                        tools=_build_gemini_tools(),
                        temperature=0.1,
                    ),
                )
                break
            except Exception as exc:
                if "429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc):
                    wait = 15 * (attempt + 1)
                    time.sleep(wait)
                    if attempt == 3:
                        raise
                else:
                    raise
        else:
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
                    trace.extend(_build_trace(fc.name, args))
                    tool_calls.append(ToolCall(name=fc.name, arguments=args))
                elif getattr(part, "text", None):
                    message = part.text

        return ResolverResponse(trace=trace, tool_calls=tool_calls, message=message)
