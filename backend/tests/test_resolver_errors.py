"""Resolver/provider failure contract.

These tests intentionally use fake provider failures. They prove the real stream route emits a
terminal, safe SSE event without making an OpenRouter request or exposing the upstream payload.
"""

import asyncio
import socket
from types import SimpleNamespace

import httpx
import pytest

from resolver.errors import ResolverFailure, classify_resolver_error, provider_status_failure
from resolver.prompt import SystemPrompt
from resolver.providers.openrouter import OpenRouterResolver
from routes import chat


def _response_body(response) -> str:
    async def collect():
        chunks = [chunk async for chunk in response.body_iterator]
        return "".join(chunk.decode() if isinstance(chunk, bytes) else chunk for chunk in chunks)

    return asyncio.run(collect())


def _request() -> chat.ChatRequest:
    return chat.ChatRequest(
        messages=[{"role": "user", "content": "add one sofa"}],
        provider="openrouter",
        model="openai/gpt-5.6-luna",
        scene={},
        waypoints={},
    )


class _FailingResolver:
    def __init__(self, failure: BaseException):
        self.failure = failure

    def resolve_stream(self, _messages, _system_prompt):
        def events():
            raise self.failure
            yield  # keep this a generator; failure must happen during stream iteration

        return events()


@pytest.mark.parametrize(
    ("failure", "code", "phrase"),
    [
        (
            httpx.ConnectError(
                "[WinError 10013] An attempt was made to access a socket in a way forbidden by its access permissions",
                request=httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions"),
            ),
            "network_permission",
            "network policy blocked",
        ),
        (
            socket.gaierror(11001, "getaddrinfo failed"),
            "network_dns",
            "hostname could not be resolved",
        ),
        (
            httpx.ReadTimeout(
                "read timed out",
                request=httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions"),
            ),
            "network_timeout",
            "timed out",
        ),
        (
            provider_status_failure(401, body='{"error":{"message":"bad key sk-secret"}}'),
            "provider_auth",
            "authentication failed",
        ),
        (
            provider_status_failure(402, body='{"error":{"message":"insufficient credits"}}'),
            "provider_credits",
            "credits are unavailable",
        ),
        (
            provider_status_failure(429, body='{"error":{"message":"slow down"}}'),
            "provider_rate_limit",
            "rate-limiting",
        ),
        (
            provider_status_failure(503, body='{"error":{"message":"provider stack trace"}}'),
            "provider_unavailable",
            "temporarily unavailable",
        ),
    ],
)
def test_chat_stream_emits_safe_terminal_error_and_done(monkeypatch, failure, code, phrase):
    monkeypatch.setattr(chat, "get_resolver", lambda _provider: _FailingResolver(failure))
    monkeypatch.setattr(chat, "enforce_quota", lambda *_args: None)
    monkeypatch.setattr(chat, "record_usage", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(chat, "build_system_prompt", lambda *_args: SystemPrompt(stable="s", volatile="v"))
    monkeypatch.setattr(chat, "load_assets", lambda: [])

    response = chat.chat_stream(
        _request(),
        db=SimpleNamespace(),
        user=SimpleNamespace(id="test-user"),
    )
    body = _response_body(response)

    assert f'"type": "error"' in body
    assert f'"code": "{code}"' in body
    assert phrase in body
    assert body.rstrip().endswith('"type": "done"}')
    assert "sk-secret" not in body
    assert "WinError" not in body
    assert "provider stack trace" not in body


def test_socket_permission_error_is_classified_through_nested_os_cause():
    request = httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions")
    error = httpx.ConnectError("All connection attempts failed", request=request)
    error.__cause__ = PermissionError(10013, "socket forbidden")

    failure = classify_resolver_error(error)

    assert failure.code == "network_permission"
    assert "socket forbidden" not in failure.detail


def test_openrouter_provider_boundary_maps_connect_error(monkeypatch):
    class _Client:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def stream(self, *args, **kwargs):
            raise httpx.ConnectError(
                "[WinError 10013] socket forbidden",
                request=httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions"),
            )

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "Client", _Client)

    with pytest.raises(ResolverFailure) as raised:
        list(OpenRouterResolver().resolve_stream([], SystemPrompt(stable="s", volatile="v")))

    assert raised.value.code == "network_permission"
    assert "socket forbidden" not in str(raised.value)


def test_raw_provider_failure_falls_back_to_a_generic_safe_message():
    failure = classify_resolver_error(RuntimeError("provider payload includes sk-secret and SQL"))

    assert failure.code == "provider_error"
    assert failure.detail == "The AI service failed to complete the request. Try again in a moment."
    assert "sk-secret" not in failure.detail


def test_missing_openrouter_key_is_a_safe_configuration_failure(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    from resolver.providers.openrouter import OpenRouterResolver

    with pytest.raises(ResolverFailure) as raised:
        OpenRouterResolver()

    assert raised.value.code == "provider_config"
    assert "OPENROUTER_API_KEY" not in raised.value.detail
