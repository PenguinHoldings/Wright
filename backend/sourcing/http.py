"""HTTP client for the scrape pipeline: rate-limited, retrying, presents as a browser.

Policy: look like an ordinary Chrome visitor, one request per `min_interval` seconds per
client, back off on 429/5xx (honoring Retry-After). We don't gate on robots.txt — the data
is public product listings and we need it. Keep the pacing so we don't get IP-banned.
"""
from __future__ import annotations

import logging
import time

import httpx

log = logging.getLogger("wright.sourcing.http")

# Present as a mainstream desktop Chrome. Retailers behind bot-protection (Ariika, etc.)
# hard-block a self-identifying UA with 429 regardless of pacing, so we blend in instead.
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
BROWSER_HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Sec-Ch-Ua": '"Chromium";v="126", "Google Chrome";v="126", "Not-A.Brand";v="24"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Upgrade-Insecure-Requests": "1",
}
RETRY_STATUSES = {429, 500, 502, 503, 504}
MAX_BACKOFF = 60.0


class PoliteClient:
    def __init__(self, min_interval: float = 1.0, timeout: float = 30.0, max_retries: int = 3):
        self.min_interval = min_interval
        self.max_retries = max_retries
        self._last_request = 0.0
        self._client = httpx.Client(
            headers=BROWSER_HEADERS,
            timeout=timeout,
            follow_redirects=True,
        )

    def get(self, url: str, headers: dict[str, str] | None = None) -> httpx.Response | None:
        """GET with rate limit + retries. Returns None (and logs) instead of raising on
        exhausted retries or 4xx — one bad URL must not kill a run."""
        delay = 2.0
        for attempt in range(self.max_retries + 1):
            self._throttle()
            try:
                resp = self._client.get(url, headers=headers)
            except httpx.HTTPError as exc:
                log.warning("GET %s failed (%s), attempt %d", url, exc, attempt + 1)
                resp = None
            if resp is not None and resp.status_code not in RETRY_STATUSES:
                if resp.status_code >= 400:
                    log.warning("GET %s -> %d", url, resp.status_code)
                    return None
                return resp
            if attempt < self.max_retries:
                wait = self._retry_after(resp) if resp is not None else delay
                time.sleep(wait)
                delay = min(delay * 2, MAX_BACKOFF)
        log.error("GET %s: retries exhausted", url)
        return None

    @staticmethod
    def _retry_after(resp: httpx.Response, fallback: float = 2.0) -> float:
        """Honor a Retry-After header (seconds form) when the server sends one."""
        raw = resp.headers.get("Retry-After")
        if raw and raw.isdigit():
            return min(float(raw), MAX_BACKOFF)
        return fallback

    def get_json(self, url: str, headers: dict[str, str] | None = None) -> object | None:
        resp = self.get(url, headers=headers)
        if resp is None:
            return None
        try:
            return resp.json()
        except ValueError:
            log.warning("GET %s: response is not JSON", url)
            return None

    def _throttle(self) -> None:
        wait = self._last_request + self.min_interval - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        self._last_request = time.monotonic()

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "PoliteClient":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()
