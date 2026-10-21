"""HTTP client for the scrape pipeline: polite, honest and rate-limited.

Policy: say who we are (a named client with a link back), read each host's robots.txt and
skip anything it disallows, one request per `min_interval` seconds (2 s by default), and back
off on 429/5xx (honoring Retry-After). Never sign in, never get round a block: a site that
refuses us is skipped, and the last good snapshot stays.
"""
from __future__ import annotations

import logging
import time
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

import httpx

log = logging.getLogger("wright.sourcing.http")

BOT_NAME = "WrightPriceCheck"
USER_AGENT = f"{BOT_NAME}/1.0 (+https://wright-web.onrender.com)"
BROWSER_HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}
RETRY_STATUSES = {429, 500, 502, 503, 504}
MAX_BACKOFF = 60.0


class PoliteClient:
    def __init__(self, min_interval: float = 2.0, timeout: float = 30.0, max_retries: int = 3, respect_robots: bool = True):
        self.min_interval = min_interval
        self.max_retries = max_retries
        self.respect_robots = respect_robots
        self._robots: dict[str, RobotFileParser | None] = {}
        self._last_request = 0.0
        self._client = httpx.Client(
            headers=BROWSER_HEADERS,
            timeout=timeout,
            follow_redirects=True,
        )

    def get(self, url: str, headers: dict[str, str] | None = None) -> httpx.Response | None:
        """GET with rate limit + retries. Returns None (and logs) instead of raising on
        exhausted retries or 4xx — one bad URL must not kill a run."""
        if not self.allowed(url):
            log.warning("GET %s: disallowed by robots.txt, skipped", url)
            return None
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

    def allowed(self, url: str) -> bool:
        """robots.txt says we may fetch this URL. A host with no robots.txt (404) allows all;
        one we can't read at all (network error, 401/403) is treated as a refusal."""
        if not self.respect_robots:
            return True
        parts = urlsplit(url)
        host = f"{parts.scheme}://{parts.netloc}"
        if host not in self._robots:
            parser: RobotFileParser | None = RobotFileParser()
            self._throttle()
            try:
                resp = self._client.get(f"{host}/robots.txt")
                if resp.status_code in (401, 403):
                    parser = None
                elif resp.status_code >= 400:
                    parser.parse([])
                else:
                    parser.parse(resp.text.splitlines())
            except httpx.HTTPError:
                parser = None
            self._robots[host] = parser
        parser = self._robots[host]
        return parser is not None and parser.can_fetch(BOT_NAME, url)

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
