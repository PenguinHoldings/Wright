"""SSRF guard tests (Stage C). The attack we must block: a user-pasted URL that resolves to
cloud metadata / localhost / internal IPs, directly or via redirect."""
import ipaddress
from unittest import mock

import pytest

from services.safe_fetch import BlockedURLError, _ip_is_blocked, assert_public_url, safe_get


@pytest.mark.parametrize("ip", [
    "127.0.0.1", "0.0.0.0", "169.254.169.254", "10.0.0.5", "192.168.1.1",
    "172.16.0.1", "::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "224.0.0.1",
])
def test_blocked_ips(ip):
    assert _ip_is_blocked(ipaddress.ip_address(ip)) is True


@pytest.mark.parametrize("ip", ["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:2800:220:1::"])
def test_public_ips_ok(ip):
    assert _ip_is_blocked(ipaddress.ip_address(ip)) is False


def test_bad_scheme_rejected():
    for url in ["file:///etc/passwd", "ftp://host/x", "gopher://h", "data:text/plain,hi"]:
        with pytest.raises(BlockedURLError):
            assert_public_url(url)


def test_ip_literal_metadata_rejected():
    # No DNS needed — bare metadata/loopback literals are refused outright.
    with pytest.raises(BlockedURLError):
        assert_public_url("http://169.254.169.254/latest/meta-data/")
    with pytest.raises(BlockedURLError):
        assert_public_url("http://localhost:8000/api/refs/upload")


def test_private_hostname_rejected(monkeypatch):
    # Host that resolves to a private address must be refused.
    monkeypatch.setattr(
        "services.safe_fetch.socket.getaddrinfo",
        lambda *a, **k: [(2, 1, 6, "", ("10.1.2.3", 0))],
    )
    with pytest.raises(BlockedURLError):
        assert_public_url("http://internal.evil.test/")


def test_public_hostname_ok(monkeypatch):
    monkeypatch.setattr(
        "services.safe_fetch.socket.getaddrinfo",
        lambda *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))],
    )
    assert assert_public_url("http://example.test/") == ["93.184.216.34"]


def test_safe_get_blocks_redirect_to_internal(monkeypatch):
    """A public URL that 302s to http://localhost must be refused at the redirect hop."""
    monkeypatch.setattr(
        "services.safe_fetch.socket.getaddrinfo",
        lambda host, *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))],
    )

    class FakeResp:
        is_redirect = True
        headers = {"location": "http://169.254.169.254/latest/"}
        def raise_for_status(self): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False

    class FakeClient:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def stream(self, *a, **k): return FakeResp()

    monkeypatch.setattr("services.safe_fetch.httpx.Client", FakeClient)
    with pytest.raises(BlockedURLError):
        safe_get("http://example.test/")


class _OkResp:
    def __init__(self, body=b"hello", content_type="image/jpeg; charset=binary", redirect=None):
        self._body = body
        self.headers = {"content-type": content_type}
        if redirect:
            self.headers["location"] = redirect
        self.is_redirect = redirect is not None

    def raise_for_status(self): pass
    def iter_bytes(self):
        yield self._body
    def read(self): return self._body
    def close(self): pass
    def __enter__(self): return self
    def __exit__(self, *a): return False


def _client_with(resp, seen):
    class FakeClient:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def stream(self, method, url, headers=None, extensions=None):
            seen.append({"method": method, "url": url, "headers": headers or {}})
            return resp() if callable(resp) else resp
    return FakeClient


def _public_dns(monkeypatch, ip="93.184.216.34"):
    monkeypatch.setattr(
        "services.safe_fetch.socket.getaddrinfo",
        lambda host, *a, **k: [(2, 1, 6, "", (ip, 0))],
    )


def test_oversized_body_rejected(monkeypatch):
    _public_dns(monkeypatch)
    seen: list = []
    monkeypatch.setattr(
        "services.safe_fetch.httpx.Client", _client_with(_OkResp(body=b"x" * 1024), seen)
    )
    with pytest.raises(ValueError, match="too large"):
        safe_get("http://example.test/big.jpg", max_bytes=100)


def test_content_type_and_final_url_returned(monkeypatch):
    _public_dns(monkeypatch)
    seen: list = []
    monkeypatch.setattr(
        "services.safe_fetch.httpx.Client", _client_with(_OkResp(), seen)
    )
    body, ctype, final = safe_get("http://example.test/pic.jpg")
    assert body == b"hello"
    assert ctype == "image/jpeg"
    assert final == "http://example.test/pic.jpg"


def test_too_many_redirects_rejected(monkeypatch):
    _public_dns(monkeypatch)
    seen: list = []
    monkeypatch.setattr(
        "services.safe_fetch.httpx.Client",
        _client_with(lambda: _OkResp(redirect="http://example.test/loop"), seen),
    )
    with pytest.raises(BlockedURLError, match="too many redirects"):
        safe_get("http://example.test/loop", max_redirects=2)


def test_connection_pinned_to_validated_ip_with_host_preserved(monkeypatch):
    """DNS-rebinding guard: the wire request goes to the validated IP while the
    original Host header (and vhost routing) is preserved."""
    _public_dns(monkeypatch, ip="93.184.216.34")
    seen: list = []
    monkeypatch.setattr(
        "services.safe_fetch.httpx.Client", _client_with(_OkResp(), seen)
    )
    safe_get("http://example.test/pic.jpg")
    assert seen[0]["url"].startswith("http://93.184.216.34/")
    assert seen[0]["headers"]["Host"] == "example.test"


def test_redirect_re_resolves_and_blocks_rebound_host(monkeypatch):
    """A redirect to a host that NOW resolves private is refused at that hop."""
    calls: list = []

    def fake_getaddrinfo(host, *a, **k):
        calls.append(host)
        ip = "10.9.9.9" if host == "rebound.evil.test" else "93.184.216.34"
        return [(2, 1, 6, "", (ip, 0))]

    monkeypatch.setattr("services.safe_fetch.socket.getaddrinfo", fake_getaddrinfo)
    seen: list = []
    monkeypatch.setattr(
        "services.safe_fetch.httpx.Client",
        _client_with(lambda: _OkResp(redirect="http://rebound.evil.test/x"), seen),
    )
    with pytest.raises(BlockedURLError):
        safe_get("http://example.test/start")
    assert "rebound.evil.test" in calls
