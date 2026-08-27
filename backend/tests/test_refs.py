"""Route-level guard for /api/refs/fetch — the SSRF fix must actually reject a blocked URL with
a 4xx (not fetch it), end-to-end through the endpoint, not just in the helper."""
import pytest
from fastapi.testclient import TestClient

from app import app

client = TestClient(app)


@pytest.mark.parametrize("url", [
    "http://169.254.169.254/latest/meta-data/",  # cloud metadata
    "http://localhost:8000/api/refs/upload",       # loopback back into ourselves
    "http://127.0.0.1/",                            # loopback literal
    "http://10.0.0.5/internal",                     # private range
    "file:///etc/passwd",                           # non-http scheme
])
def test_fetch_rejects_ssrf_targets(url):
    r = client.post("/api/refs/fetch", json={"url": url})
    # Refused as bad user input — never a 5xx, never a success that would mean we fetched it.
    assert r.status_code == 422


def test_fetch_still_validates_shape():
    r = client.post("/api/refs/fetch", json={})  # missing url
    assert r.status_code == 422
