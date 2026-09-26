r"""The narration the user reads must not open with blank lines.

Models habitually begin a reply with "\n\n". In the transcript that renders as a gap above
every single message -- a small thing that happens on every turn, which is what makes it
worth fixing at the provider boundary rather than in one client.
"""
import json

import httpx

from resolver.prompt import SystemPrompt
from resolver.providers.openrouter import OpenRouterResolver


class _FakeStream:
    """Minimal stand-in for httpx's streaming response."""

    def __init__(self, lines):
        self._lines = lines
        self.is_success = True
        self.status_code = 200
        self.text = ""

    def read(self):
        return b""

    def iter_lines(self):
        return iter(self._lines)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _run(monkeypatch, chunks):
    lines = ["data: " + json.dumps({"choices": [{"delta": {"content": c}}]}) for c in chunks]
    lines.append("data: [DONE]")

    class _Client:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def stream(self, *a, **k):
            return _FakeStream(lines)

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "Client", _Client)
    resolver = OpenRouterResolver()
    return list(resolver.resolve_stream([], SystemPrompt(stable="s", volatile="v")))


def _text(events):
    return "".join(e["text"] for e in events if e["type"] == "message_delta")


def test_leading_blank_lines_are_swallowed(monkeypatch):
    events = _run(monkeypatch, ["\n\n", "Placing ", "the sofa."])
    assert _text(events) == "Placing the sofa."


def test_an_empty_opening_delta_is_never_emitted(monkeypatch):
    # An empty delta makes the UI paint a frame containing nothing.
    events = _run(monkeypatch, ["\n\n", "Done."])
    assert all(e["text"] for e in events if e["type"] == "message_delta")


def test_whitespace_inside_the_message_is_preserved(monkeypatch):
    events = _run(monkeypatch, ["Painting", " the wall.\n\nThen", " the floor."])
    assert _text(events) == "Painting the wall.\n\nThen the floor."


def test_a_leading_newline_split_across_chunks_is_still_swallowed(monkeypatch):
    events = _run(monkeypatch, ["\n", "\n", "  ", "Done."])
    assert _text(events) == "Done."


class _Fail400:
    """A provider that rejects `reasoning: {enabled: false}` outright."""

    def __init__(self):
        self.is_success = False
        self.status_code = 400
        self.text = '{"error":{"message":"Reasoning is mandatory for this endpoint and cannot be disabled."}}'

    def read(self):
        return self.text.encode()

    def iter_lines(self):
        return iter([])

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_a_model_that_mandates_reasoning_is_retried_without_the_flag(monkeypatch):
    # Hard-coding reasoning off locked the picker out of a whole class of current models
    # (glm-5.3-flash, gemini-3.7-flash) behind a 400 that read like the model was broken.
    seen = []

    class _Client:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def stream(self, method, url, json=None, headers=None):
            seen.append(json)
            if "reasoning" in json:
                return _Fail400()
            return _FakeStream(['data: {"choices":[{"delta":{"content":"ok"}}]}', "data: [DONE]"])

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "Client", _Client)
    events = list(OpenRouterResolver().resolve_stream([], SystemPrompt(stable="s", volatile="v")))

    assert len(seen) == 2, "expected exactly one retry"
    assert "reasoning" in seen[0] and "reasoning" not in seen[1]
    assert _text(events) == "ok"


def test_a_normal_model_is_not_retried(monkeypatch):
    seen = []

    class _Client:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def stream(self, method, url, json=None, headers=None):
            seen.append(json)
            return _FakeStream(['data: {"choices":[{"delta":{"content":"hi"}}]}', "data: [DONE]"])

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "Client", _Client)
    list(OpenRouterResolver().resolve_stream([], SystemPrompt(stable="s", volatile="v")))
    assert len(seen) == 1, "the happy path must not pay for a probe or retry"
