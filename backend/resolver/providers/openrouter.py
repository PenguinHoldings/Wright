"""OpenRouter Resolver — access many models (incl. small/cheap ones) via one OpenAI-style
chat-completions API. Set OPENROUTER_MODEL to any tool-use-capable model."""
import json
import os

import httpx

from ..base import Resolver, ResolverResponse, ToolCall, TraceItem
from ..errors import (
    ResolverFailure,
    classify_resolver_error,
    missing_provider_key,
    provider_status_failure,
)
from ..prompt import SystemPrompt
from ..tools import get_tool_schemas
from ..trace import build_trace

OPENROUTER_BASE = "https://openrouter.ai/api/v1"
# Default model, chosen by measurement (2026-08-29). MULTIMODAL on purpose: interior design
# is image-led, a pinned reference stays in the conversation, and one model for the whole
# session beats switching mid-conversation.
#
# Full-loop bake-off (12 single edits + 4 multi-turn sessions + a co-editing check, 3 repeats,
# 120 assertions each) -- see frontend/src/eval/run-models.test.ts:
#
#   qwen/qwen3.7-flash        100%  co-edit 3/3  $0.03/$0.13  reads images
#   deepseek-v4-flash-0731    100%  co-edit 3/3  $0.04/$0.09  text only
#   google/gemini-2.5-flash   100%  co-edit 0/2  $0.30/$2.50  reads images
#   qwen/qwen3.8-flash         97%  co-edit 0/3  $0.15/$0.47  reads images
#
# The co-edit column decided it: gemini-2.5-flash and qwen3.8 both moved a piece the user had
# positioned BY HAND while scoring ~100% on everything else, and gemini was handling every
# turn of any reference-led session. qwen3.7 costs ~750ms/turn more than the deepseek build
# -- it has a single Alibaba endpoint at 63 tok/s where deepseek routes across 29 providers
# to Reka at 131 tok/s, so that gap is provider-bound, not model quality.
#
# That bake-off still stands on its own terms, but it is NOT what sets the default any more.
# It scored single edits and co-editing; it did not score composing a room, which is what a
# turn now is. And the picker has since been cut to three vision-capable models, of which
# qwen3.7-flash is not one -- so this default named a model no user could select, and a deploy
# that forgot OPENROUTER_MODEL ran something the UI would never show.
#
# The default now follows the picker's own default. Two hard requirements: it must be
# selectable in the UI, and it must READ IMAGES -- references are photographs and peek_room
# hands back a frame, so a text-only default discards both silently, looking exactly like a
# model that ignores what it is shown.
#
# Override per-request from the UI picker or globally via OPENROUTER_MODEL.
DEFAULT_MODEL = "openai/gpt-5.6-luna"
# Provider routing preference. "throughput" picks the fastest-serving backend for the model;
# set OPENROUTER_PROVIDER_SORT="" (or "price") to opt out / favour cost instead.
DEFAULT_SORT = "throughput"



def _reasoning_spec() -> dict:
    """The `reasoning` block: on/off, and how hard when on."""
    on = os.environ.get("OPENROUTER_REASONING", "0").strip().lower() in ("1", "true", "yes", "on")
    if not on:
        return {"enabled": False}
    effort = os.environ.get("OPENROUTER_REASONING_EFFORT", "medium").strip().lower()
    if effort not in ("low", "medium", "high"):
        effort = "medium"
    return {"enabled": True, "effort": effort}


def _mandates_reasoning(status: int, body: str) -> bool:
    """Newer models 400 on `reasoning: {enabled: false}` with 'Reasoning is mandatory for this
    endpoint'. Hard-coding the flag off therefore locked the picker out of an entire class of
    current models, with an error that reads like the model is broken."""
    return status == 400 and "reasoning" in body.lower() and "mandatory" in body.lower()


def _without_reasoning(payload: dict) -> dict:
    out = dict(payload)
    out.pop("reasoning", None)
    return out


class OpenRouterResolver(Resolver):
    def __init__(self) -> None:
        self.api_key = os.environ.get("OPENROUTER_API_KEY", "")
        self.model = os.environ.get("OPENROUTER_MODEL", DEFAULT_MODEL)
        self.sort = os.environ.get("OPENROUTER_PROVIDER_SORT", DEFAULT_SORT).strip()
        if not self.api_key:
            raise missing_provider_key()

    def _build_payload(self, messages: list[dict], system_prompt: SystemPrompt, stream: bool) -> dict:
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
            # Temperature. 0.1 was right when a turn was one typed edit and the only virtue was
            # obedience. Composing a room is a different job: at 0.1 a model returns the same
            # safe arrangement every time and will not explore an alternative when its first
            # answer is poor. Raise it with OPENROUTER_TEMPERATURE when judging design quality.
            "temperature": float(os.environ.get("OPENROUTER_TEMPERATURE", "0.1")),
            # Cap output so streaming doesn't reserve the model's full (65k) budget up front
            # (that 402s on metered credits) — but NOT too low: reasoning models (Sonnet 5,
            # GPT-5.x) count their hidden thinking against max_tokens, and a whole-apartment
            # round can emit 20+ tool calls. 2048 made SOTA models go silent (budget burned
            # on reasoning → zero visible output) or truncate mid-tool-call.
            "max_tokens": int(os.environ.get("OPENROUTER_MAX_TOKENS", "16384")),
            # Reasoning. Off by default, which was the right call when the turn was one typed
            # edit: hidden thinking only added latency and spent the token budget invisibly.
            # It is a much less obvious call now that a turn means composing a room against
            # several constraints at once — fit, circulation, sightlines, a reference — and
            # then looking at the result and revising. That is the shape of task reasoning is
            # for, and every SOTA model in the picker has been running with it disabled.
            #
            # OPENROUTER_REASONING=1 turns it on; OPENROUTER_REASONING_EFFORT=low|medium|high
            # sets how much. Models with no reasoning mode ignore both; models that MANDATE
            # reasoning reject `enabled: false`, which _without_reasoning() recovers from.
            "reasoning": _reasoning_spec(),
            "stream": stream,
        }
        if self.sort:
            payload["provider"] = {"sort": self.sort}
        return payload

    @property
    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "https://wright.app",
            "X-Title": "Wright",
        }

    def resolve(self, messages: list[dict], system_prompt: SystemPrompt) -> ResolverResponse:
        try:
            return self._resolve(messages, system_prompt)
        except ResolverFailure:
            raise
        except Exception as exc:  # noqa: BLE001 — provider boundary must not leak raw errors
            raise classify_resolver_error(exc) from exc

    def _resolve(self, messages: list[dict], system_prompt: SystemPrompt) -> ResolverResponse:
        payload = self._build_payload(messages, system_prompt, stream=False)
        headers = self._headers

        with httpx.Client(timeout=120) as client:
            resp = client.post(f"{OPENROUTER_BASE}/chat/completions", json=payload, headers=headers)
            if _mandates_reasoning(resp.status_code, resp.text):
                resp = client.post(f"{OPENROUTER_BASE}/chat/completions", json=_without_reasoning(payload), headers=headers)
            if not resp.is_success:
                raise provider_status_failure(resp.status_code, body=resp.text)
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

        return ResolverResponse(
            trace=trace, tool_calls=tool_calls,
            message=(content.strip() if isinstance(content, str) else content) if not tool_calls else None,
        )

    def resolve_stream(self, messages: list[dict], system_prompt: SystemPrompt):
        try:
            yield from self._resolve_stream(messages, system_prompt)
        except ResolverFailure:
            raise
        except Exception as exc:  # noqa: BLE001 — provider boundary must not leak raw errors
            raise classify_resolver_error(exc) from exc

    def _resolve_stream(self, messages: list[dict], system_prompt: SystemPrompt):
        """True token streaming. Tool-call arguments arrive as JSON fragments keyed by index;
        we accumulate per index and flush a call as soon as the next index begins (OpenAI-style
        tool calls are emitted sequentially), then flush the last one at end-of-stream. This
        removes the blocking round-trip + the frontend's fake stagger, so the first step appears
        at real first-token latency."""
        payload = self._build_payload(messages, system_prompt, stream=True)

        acc: dict[int, dict] = {}     # index → {"name", "args"}
        order: list[int] = []
        flushed: set[int] = set()
        content = ""
        finish_reason: str | None = None

        def make_call(idx: int) -> dict | None:
            entry = acc.get(idx)
            if not entry or not entry["name"]:
                return None
            try:
                args = json.loads(entry["args"] or "{}")
            except Exception:
                args = {}
            return {"type": "tool_call", "name": entry["name"], "arguments": args}

        with httpx.Client(timeout=120) as client:
            # A model that MANDATES reasoning rejects `reasoning: {enabled: false}` outright.
            # Retry once without the flag rather than surfacing a 400 that reads like the
            # model is unavailable. No pre-flight probe: the happy path pays nothing, and the
            # retry only runs on the specific failure.
            def _open(p: dict):
                cm = client.stream("POST", f"{OPENROUTER_BASE}/chat/completions", json=p, headers=self._headers)
                return cm, cm.__enter__()

            stream_cm, resp = _open(payload)
            # Only touch the body on a failure — reading a healthy stream would consume it.
            if resp.status_code == 400:
                resp.read()
                if _mandates_reasoning(resp.status_code, resp.text):
                    stream_cm.__exit__(None, None, None)
                    stream_cm, resp = _open(_without_reasoning(payload))

            try:
                if not resp.is_success:
                    resp.read()
                    raise provider_status_failure(resp.status_code, body=resp.text)
                for line in resp.iter_lines():
                    if not line or not line.startswith("data:"):
                        continue  # skip keep-alive comments (": ...") and blanks
                    data = line[len("data:"):].strip()
                    if data == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data)
                    except Exception:
                        continue
                    choice = (chunk.get("choices") or [{}])[0]
                    finish_reason = choice.get("finish_reason") or finish_reason
                    delta = choice.get("delta", {}) or {}
                    # THINKING, STREAMED. OpenRouter emits reasoning tokens on `delta.reasoning`
                    # (some models use `reasoning_content`), and nothing here consumed either —
                    # so with effort=high the model could think for twenty seconds while the UI
                    # showed absolutely nothing. The turn was not slower than it looked; it was
                    # silent, which is worse. Forwarding it costs nothing and turns dead air
                    # into visible progress.
                    _think = delta.get("reasoning") or delta.get("reasoning_content")
                    if _think:
                        yield {"type": "reasoning_delta", "text": _think}
                    if delta.get("content"):
                        chunk = delta["content"]
                        # Models habitually open with a couple of blank lines, which render
                        # as a gap above every reply in the transcript. Swallow leading
                        # whitespace until the first real character, then stream verbatim.
                        if not content:
                            chunk = chunk.lstrip()
                            if not chunk:
                                continue
                        content += chunk
                        # Stream the reply text token-by-token so the UI types it out live
                        # (Claude-style) instead of popping the whole message at the end.
                        yield {"type": "message_delta", "text": chunk}
                    for tc in delta.get("tool_calls") or []:
                        idx = tc.get("index", 0)
                        if idx not in acc:
                            acc[idx] = {"name": "", "args": ""}
                            order.append(idx)
                            # A new index means every earlier call is complete — flush them.
                            for prev in order:
                                if prev != idx and prev not in flushed:
                                    ev = make_call(prev)
                                    flushed.add(prev)
                                    if ev:
                                        yield ev
                        fn = tc.get("function", {}) or {}
                        if fn.get("name"):
                            acc[idx]["name"] = fn["name"]
                        if fn.get("arguments"):
                            acc[idx]["args"] += fn["arguments"]
            finally:
                stream_cm.__exit__(None, None, None)

        for idx in order:
            if idx not in flushed:
                ev = make_call(idx)
                if ev:
                    yield ev
        # Truncation is an ERROR, not a quiet stop: a cut-off round used to end the client's
        # agentic loop silently mid-run ("chat went quiet"). Surface it so the UI says why.
        if finish_reason == "length":
            yield {
                "type": "error",
                "detail": f"{self.model} hit the output cap (max_tokens) mid-round — output truncated. "
                          "Raise OPENROUTER_MAX_TOKENS or retry.",
            }
        # Note: reply text was already streamed via `message_delta` events above, so we don't
        # emit a final whole `message` here (that would double it on the client).
