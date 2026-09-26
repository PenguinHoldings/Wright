"""SSRF-safe outbound fetch (Stage C security gate).

`/api/refs/fetch` turns a user-pasted URL into a hosted reference image — a server-side
fetch of an attacker-controlled URL from inside our trust boundary. Unguarded, that lets a
stranger reach cloud metadata (``169.254.169.254``), ``localhost``, and internal IPs. This
module is the guard: a scheme allowlist, DNS resolution with every resolved IP checked against
private/loopback/link-local/reserved ranges, manual redirect following (each hop re-validated),
and a streaming byte cap so a malicious server can't blow memory before the size check.

Residual note: validation resolves the host, then httpx resolves it again to connect — a
determined DNS-rebinding attacker could differ the two. We shrink that window by pinning the
connection to a validated IP (Host header preserved for vhosts/TLS SNI). Good enough for a
consumer funnel; revisit if we ever fetch on behalf of privileged callers.
"""
from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpx

ALLOWED_SCHEMES = ("http", "https")
DEFAULT_MAX_REDIRECTS = 4
DEFAULT_TIMEOUT = 20.0


class BlockedURLError(ValueError):
    """A URL was refused before any request was made (bad scheme, or resolves to a
    non-public address). Callers map this to a 4xx — it is user input, not a server fault."""


def _ip_is_blocked(ip: ipaddress._BaseAddress) -> bool:
    # IPv4-mapped IPv6 (::ffff:a.b.c.d) must be judged on the embedded v4 address.
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local  # covers 169.254.0.0/16 — cloud metadata
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def _resolve_public_ips(host: str) -> list[str]:
    """Resolve host to its addresses; raise BlockedURLError if it doesn't resolve or ANY
    resolved address is non-public (an attacker only needs one to land inside)."""
    # A bare IP literal still needs checking (e.g. http://169.254.169.254/).
    try:
        literal = ipaddress.ip_address(host)
        return [] if _ip_is_blocked(literal) else [str(literal)]
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise BlockedURLError(f"could not resolve host: {host}") from exc
    ips = {info[4][0] for info in infos}
    if not ips:
        raise BlockedURLError(f"could not resolve host: {host}")
    for raw in ips:
        if _ip_is_blocked(ipaddress.ip_address(raw)):
            raise BlockedURLError(f"host resolves to a non-public address: {host}")
    return sorted(ips)


def assert_public_url(url: str) -> list[str]:
    """Validate scheme + host for one URL. Returns the validated public IPs (for pinning).
    Raises BlockedURLError on anything unsafe."""
    parts = urlsplit(url)
    if parts.scheme.lower() not in ALLOWED_SCHEMES:
        raise BlockedURLError(f"unsupported scheme: {parts.scheme or '(none)'}")
    host = parts.hostname
    if not host:
        raise BlockedURLError("URL has no host")
    ips = _resolve_public_ips(host)
    if not ips:
        raise BlockedURLError(f"host resolves to a non-public address: {host}")
    return ips


def safe_get(
    url: str,
    *,
    headers: dict | None = None,
    timeout: float = DEFAULT_TIMEOUT,
    max_redirects: int = DEFAULT_MAX_REDIRECTS,
    max_bytes: int | None = None,
) -> tuple[bytes, str, str]:
    """SSRF-safe GET. Follows redirects manually, re-validating every hop; streams the body
    with an optional cap. Returns (body_bytes, content_type, final_url). Raises BlockedURLError
    for unsafe URLs (incl. redirect targets), httpx errors for transport failures, and
    ValueError('response too large') if the body exceeds max_bytes."""
    current = url.strip()
    # follow_redirects=False so every hop passes back through assert_public_url — a 302 to
    # http://localhost is exactly the bypass we're closing.
    with httpx.Client(follow_redirects=False, timeout=timeout, headers=headers or {}) as client:
        for _ in range(max_redirects + 1):
            ips = assert_public_url(current)
            parts = urlsplit(current)
            # Pin to a validated IP, preserving the Host header (vhosts) + TLS SNI.
            pinned = urlunsplit((
                parts.scheme,
                _swap_host(parts.netloc, ips[0]),
                parts.path, parts.query, parts.fragment,
            ))
            req_headers = {"Host": parts.netloc.split("@")[-1]}
            extensions = {"sni_hostname": parts.hostname} if parts.scheme == "https" else None
            with client.stream("GET", pinned, headers=req_headers, extensions=extensions) as resp:
                if resp.is_redirect and "location" in resp.headers:
                    # Resolve against the logical (hostname) URL so relative redirects keep the host.
                    current = urljoin(current, resp.headers["location"])
                    continue
                resp.raise_for_status()
                body = _read_capped(resp, max_bytes)
                ctype = resp.headers.get("content-type", "").split(";")[0].strip()
                return body, ctype, current
    raise BlockedURLError("too many redirects")


def _swap_host(netloc: str, ip: str) -> str:
    """Replace the hostname in a netloc with a pinned IP, keeping any :port; drop userinfo."""
    hostport = netloc.split("@")[-1]
    # Strip a bracketed IPv6 literal or trailing :port to find where the port (if any) starts.
    if hostport.startswith("["):
        port = hostport.split("]", 1)[1].lstrip(":") if "]" in hostport else ""
    else:
        port = hostport.rsplit(":", 1)[1] if ":" in hostport else ""
    literal = f"[{ip}]" if ":" in ip else ip
    return f"{literal}:{port}" if port else literal


def _read_capped(resp: httpx.Response, max_bytes: int | None) -> bytes:
    if max_bytes is None:
        return resp.read()
    chunks: list[bytes] = []
    total = 0
    for chunk in resp.iter_bytes():
        total += len(chunk)
        if total > max_bytes:
            resp.close()
            raise ValueError("response too large")
        chunks.append(chunk)
    return b"".join(chunks)
