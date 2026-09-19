"""Safe, user-facing classification for resolver/provider failures.

The resolver runs behind an SSE endpoint. Once the response headers have been sent, an
upstream failure cannot become a new HTTP status, so callers need a small, stable error event
instead of an exception string. This module deliberately keeps provider response bodies and
exception text out of user-facing messages: they can contain request details, internal paths,
or credentials echoed by a proxy.
"""

from __future__ import annotations

import socket
from collections.abc import Iterator

import httpx


class ResolverFailure(RuntimeError):
    """A resolver failure with a safe message suitable for logs and SSE/HTTP responses."""

    def __init__(self, code: str, detail: str, *, status_code: int | None = None) -> None:
        self.code = code
        self.detail = detail
        self.status_code = status_code
        super().__init__(detail)


def _chain(exc: BaseException) -> Iterator[BaseException]:
    """Walk exception causes/contexts without following cycles."""
    seen: set[int] = set()
    current: BaseException | None = exc
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        yield current
        current = current.__cause__ or current.__context__


def _numeric_error_codes(exc: BaseException) -> set[int]:
    codes: set[int] = set()
    for item in _chain(exc):
        for attr in ("errno", "winerror"):
            value = getattr(item, attr, None)
            if isinstance(value, int):
                codes.add(value)
        for arg in getattr(item, "args", ()):
            if isinstance(arg, int):
                codes.add(arg)
    return codes


def _exception_text(exc: BaseException) -> str:
    # This is used only for classification, never returned to the caller.
    return " ".join(str(item).lower() for item in _chain(exc))


def provider_status_failure(
    status_code: int,
    *,
    body: str = "",
    provider: str = "OpenRouter",
) -> ResolverFailure:
    """Turn an upstream HTTP status into a short, actionable, non-sensitive failure."""
    body_lower = body.lower()

    if status_code in (401, 403):
        return ResolverFailure(
            "provider_auth",
            f"{provider} authentication failed. Check the server API key and try again.",
            status_code=status_code,
        )
    if status_code == 402:
        return ResolverFailure(
            "provider_credits",
            f"{provider} credits are unavailable. Check billing or choose a lower-cost model.",
            status_code=status_code,
        )
    if status_code == 408:
        return ResolverFailure(
            "provider_timeout",
            f"{provider} timed out. Try again in a moment.",
            status_code=status_code,
        )
    if status_code == 429:
        return ResolverFailure(
            "provider_rate_limit",
            f"{provider} is rate-limiting requests. Wait a moment and try again.",
            status_code=status_code,
        )
    if status_code == 400 and "prompt" in body_lower and "required" in body_lower:
        return ResolverFailure(
            "model_unsupported",
            "The selected AI model does not support Wright's request format. Choose a tool-capable model and try again.",
            status_code=status_code,
        )
    if 400 <= status_code < 500:
        return ResolverFailure(
            "provider_request",
            f"{provider} rejected this request. Check the selected model and try again.",
            status_code=status_code,
        )
    if status_code >= 500:
        return ResolverFailure(
            "provider_unavailable",
            f"{provider} is temporarily unavailable. Try again in a moment.",
            status_code=status_code,
        )
    return ResolverFailure(
        "provider_error",
        f"{provider} returned an unexpected response. Try again.",
        status_code=status_code,
    )


def classify_resolver_error(exc: BaseException, *, provider: str = "OpenRouter") -> ResolverFailure:
    """Classify a provider exception without exposing its raw text or payload.

    In this app, Windows ``WinError 10013`` is commonly raised inside an ``httpx.ConnectError``
    when the local sandbox/firewall forbids the backend's outbound socket. The nested OS error
    is inspected here so the UI can explain that condition instead of displaying a traceback.
    """
    if isinstance(exc, ResolverFailure):
        return exc

    for item in _chain(exc):
        if isinstance(item, httpx.HTTPStatusError):
            response = item.response
            return provider_status_failure(
                response.status_code,
                body="",
                provider=provider,
            )

    codes = _numeric_error_codes(exc)
    text = _exception_text(exc)

    # WSAEACCES (10013) is the exact Windows error observed when this environment forbids an
    # outbound socket. Keep this separate from ordinary connectivity failures because the fix
    # is a host policy/firewall permission, not retrying the prompt.
    if 10013 in codes or "10013" in text or "forbidden by its access permissions" in text:
        return ResolverFailure(
            "network_permission",
            "The local network policy blocked the AI connection. Allow outbound HTTPS for the backend process, then try again.",
        )

    if any(isinstance(item, socket.gaierror) for item in _chain(exc)) or any(
        marker in text
        for marker in (
            "getaddrinfo",
            "name or service not known",
            "temporary failure in name resolution",
            "nodename nor servname",
            "11001",
        )
    ):
        return ResolverFailure(
            "network_dns",
            "The AI service hostname could not be resolved. Check DNS or network access, then try again.",
        )

    if any(isinstance(item, (httpx.TimeoutException, TimeoutError)) for item in _chain(exc)):
        return ResolverFailure(
            "network_timeout",
            "The AI service timed out. Check the connection and try again.",
        )

    if any(isinstance(item, (httpx.ConnectError, httpx.NetworkError, ConnectionError, OSError)) for item in _chain(exc)):
        return ResolverFailure(
            "network_unreachable",
            "Could not reach the AI service. Check the connection and try again.",
        )

    return ResolverFailure(
        "provider_error",
        "The AI service failed to complete the request. Try again in a moment.",
    )


def missing_provider_key(provider: str = "OpenRouter") -> ResolverFailure:
    """Return the safe configuration error used when a provider key is absent."""
    return ResolverFailure(
        "provider_config",
        f"{provider} is not configured on this server. Set its API key and try again.",
    )
