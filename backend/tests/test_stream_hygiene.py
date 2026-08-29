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
