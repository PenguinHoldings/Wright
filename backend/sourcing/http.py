"""Polite HTTP client for the scrape pipeline: rate-limited, retrying, robots-aware.

Policy: identify ourselves, one request per `min_interval` seconds per client, honor
robots.txt Disallow rules, back off on 429/5xx. Retailers are partners in Wright's model —
scrape like someone who wants the relationship.
"""
from __future__ import annotations

import logging
import time
import urllib.robotparser
from urllib.parse import urlparse

import httpx

log = logging.getLogger("wright.sourcing.http")

USER_AGENT = "WrightPriceBot/0.1 (fit-out sourcing; contact: omar.akaddah@gmail.com)"
RETRY_STATUSES = {429, 500, 502, 503, 504}


class PoliteClient:
    def __init__(self, min_interval: float = 1.0, timeout: float = 30.0, max_retries: int = 3):
        self.min_interval = min_interval
        self.max_retries = max_retries
        self._last_request = 0.0
        self._robots: dict[str, urllib.robotparser.RobotFileParser | None] = {}
        self._client = httpx.Client(
            headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
            timeout=timeout,
            follow_redirects=True,
        )

    def get(self, url: str) -> httpx.Response | None:
        """GET with rate limit + retries. Returns None (and logs) instead of raising on
        robots denial, exhausted retries, or 4xx — one bad URL must not kill a run."""
        if not self._robots_allowed(url):
            log.warning("robots.txt disallows %s — skipping", url)
            return None
        delay = 2.0
        for attempt in range(self.max_retries + 1):
            self._throttle()
            try:
                resp = self._client.get(url)
            except httpx.HTTPError as exc:
                log.warning("GET %s failed (%s), attempt %d", url, exc, attempt + 1)
                resp = None
            if resp is not None and resp.status_code not in RETRY_STATUSES:
                if resp.status_code >= 400:
                    log.warning("GET %s -> %d", url, resp.status_code)
                    return None
                return resp
            if attempt < self.max_retries:
                time.sleep(delay)
                delay *= 2
        log.error("GET %s: retries exhausted", url)
        return None

    def get_json(self, url: str) -> object | None:
        resp = self.get(url)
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

    def _robots_allowed(self, url: str) -> bool:
        host = urlparse(url).netloc
        if host not in self._robots:
            rp = urllib.robotparser.RobotFileParser()
            try:
                self._throttle()
                resp = self._client.get(f"https://{host}/robots.txt")
                if resp.status_code == 200:
                    rp.parse(resp.text.splitlines())
                    self._robots[host] = rp
                else:  # no robots file — everything is fair game
                    self._robots[host] = None
            except httpx.HTTPError:
                self._robots[host] = None
        rp = self._robots[host]
        return rp is None or rp.can_fetch(USER_AGENT, url)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "PoliteClient":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()
