"""Reference endpoints — the import + factual-index layer behind the Library (W2).

Three stateless operations:

  POST /api/refs/upload  — multipart image → fal-hosted URL. References need stable URLs
                           the resolver/render can consume; base64 never touches localStorage.
  POST /api/refs/fetch   — { url } → server-side fetch of a page (Pinterest pin, blog post),
                           og:image/twitter:image extraction (or the URL itself when it is
                           already an image), re-hosted on fal → { url }.
  POST /api/refs/index   — { image_url } → RefIndex: the one-time factual read of a reference
                           (caption/objects/materials/colors/room). This is the ONLY VLM use
                           at rest; retrieval at chat time is plain text matching. No taste
                           fields — facts only (the mood-keyword taste object is dead).

Failure modes are soft by design: an index failure returns 502 and the card simply is not
retrievable; an import failure surfaces as a toast client-side. Nothing here blocks the chat.
"""
from __future__ import annotations

import html
import json
import logging
import os
import re
from urllib.parse import urljoin

import fal_client
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import models
from auth import get_actor
from db import get_session
from services.quota import enforce_quota
from services.safe_fetch import BlockedURLError, safe_get
from services.usage import record_usage
from storage import store_local, store_bytes


def _host_image(data: bytes, content_type: str) -> str:
    """Host a user image and return its URL. Prefers our own R2 — content-addressed (so the key
    is non-enumerable), on storage we control and can delete — over FAL's public, uncontrollable
    upload (§04 High). Falls back to fal_client.upload only when R2 isn't configured (dev)."""
    hosted = store_bytes(data, content_type, key_prefix="user-content")
    if hosted:
        return hosted
    if os.environ.get("FAL_KEY"):
        return fal_client.upload(data, content_type)
    local = store_local(data, content_type, key_prefix="user-content")
    if local:
        return local
    raise StorageUnavailable("no image storage configured")


class StorageUnavailable(RuntimeError):
    """Production with neither R2 nor FAL configured: renders are simply not set up yet."""

router = APIRouter(prefix="/api/refs")
log = logging.getLogger("wright.refs")

# Same family the resolver's vision turns use; called once per reference, cost ≈ nothing.
INDEX_MODEL = os.environ.get("FAL_INDEX_MODEL", "google/gemini-2.5-flash")

FETCH_HEADERS = {
    # Pinterest & friends serve og tags to browser-looking agents only.
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.8",
}

MAX_IMAGE_BYTES = 15 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


def _looks_like(data: bytes, content_type: str) -> bool:
    """The bytes are the format the upload claims (its magic number), not just its label."""
    if content_type == "image/jpeg":
        return data[:3] == bytes([0xFF, 0xD8, 0xFF])
    if content_type == "image/png":
        return data[:8] == bytes([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
    return data[:4] == b"RIFF" and data[8:12] == b"WEBP"


class RefIndex(BaseModel):
    """Factual index of one reference image. Facts only — no mood/taste fields."""
    caption: str = ""
    objects: list[str] = Field(default_factory=list)
    materials: list[str] = Field(default_factory=list)
    colors: list[str] = Field(default_factory=list)
    room: str | None = None


@router.post("/upload")
async def upload(
    file: UploadFile,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_actor),
) -> dict:
    enforce_quota(db, user.id, "upload")
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(400, "empty file")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "image too large (15 MB max)")
    content_type = file.content_type or "image/jpeg"
    # Photographs only: an SVG (or anything else labelled image/) could carry script once served.
    if content_type not in ALLOWED_IMAGE_TYPES or not _looks_like(data, content_type):
        raise HTTPException(415, "only JPEG, PNG or WebP pictures can be uploaded")
    try:
        url = _host_image(data, content_type)
    except StorageUnavailable as exc:
        raise HTTPException(503, "Renders aren’t set up yet.") from exc
    except Exception as exc:  # noqa: BLE001 — surface as a clean 502, not a stack trace
        log.warning("refs upload failed: %s", exc)
        raise HTTPException(502, "upload failed") from exc
    record_usage(db, user.id, "upload")
    return {"url": url}


class FetchRequest(BaseModel):
    url: str


_OG_IMAGE = re.compile(
    r'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)(?::src)?["\'][^>]+content=["\']([^"\']+)["\']'
    r'|<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image|twitter:image)(?::src)?["\']',
    re.IGNORECASE,
)


@router.post("/fetch")
def fetch(
    req: FetchRequest,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_actor),
) -> dict:
    """Turn a pasted page URL into a hosted reference image URL. Every outbound request goes
    through the SSRF guard (scheme allowlist + no private/link-local/loopback hosts, redirects
    re-validated) — a user-pasted URL is attacker-controlled, so the page fetch AND the
    extracted og:image fetch are both guarded."""
    enforce_quota(db, user.id, "fetch")
    record_usage(db, user.id, "fetch")
    target = req.url.strip()
    try:
        page, ctype, _ = safe_get(target, headers=FETCH_HEADERS, timeout=20, max_bytes=MAX_IMAGE_BYTES)
        if ctype.startswith("image/"):
            data, image_type = page, ctype
        else:
            m = _OG_IMAGE.search(page.decode("utf-8", "replace"))
            image_url = html.unescape((m.group(1) or m.group(2))) if m else None
            if not image_url:
                raise HTTPException(422, "no image found at that URL")
            image_url = urljoin(target, image_url)  # og:image may be a relative path
            data, image_type, _ = safe_get(
                image_url, headers=FETCH_HEADERS, timeout=20, max_bytes=MAX_IMAGE_BYTES
            )
            image_type = image_type or "image/jpeg"
    except BlockedURLError as exc:
        # Refused before/at request time — this is user input, not a server fault.
        log.info("refs fetch blocked %r: %s", target, exc)
        raise HTTPException(422, "that URL isn't allowed") from exc
    except ValueError as exc:  # response too large (streamed cap)
        raise HTTPException(413, "image too large (15 MB max)") from exc
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 — network/parse failures are expected inputs here
        log.warning("refs fetch failed for %r: %s", target, exc)
        raise HTTPException(502, "could not fetch that URL") from exc

    if not (image_type or "").startswith("image/"):
        raise HTTPException(422, "no image found at that URL")
    try:
        url = _host_image(data, image_type or "image/jpeg")
    except Exception as exc:  # noqa: BLE001
        log.warning("refs fetch re-host failed: %s", exc)
        raise HTTPException(502, "upload failed") from exc
    return {"url": url}


class IndexRequest(BaseModel):
    image_url: str


_INDEX_SYSTEM = (
    "You index interior-design reference images. Reply with ONLY a JSON object — no markdown, "
    "no fences, no commentary — with exactly these keys:\n"
    '  "caption": one factual sentence describing the image\n'
    '  "objects": array of visible furniture/architectural elements, lowercase nouns '
    '(e.g. ["sofa","arched window","credenza"])\n'
    '  "materials": array of visible materials/finishes, lowercase '
    '(e.g. ["red brick","oak","linen"])\n'
    '  "colors": 3-5 dominant colors as lowercase hex strings (e.g. ["#8a4b32"])\n'
    '  "room": the room type if identifiable ("living room","bedroom",...), else null\n'
    "Be strictly factual: name only what is visible. No mood words, no style labels."
)


def _index_once(image_url: str) -> RefIndex:
    result = fal_client.subscribe(
        "fal-ai/any-llm/vision",
        arguments={
            "model": INDEX_MODEL,
            "system_prompt": _INDEX_SYSTEM,
            "prompt": "Index this interior reference image.",
            "image_url": image_url,
        },
    )
    raw = (result.get("output") or "").strip()
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw)
    return RefIndex(**json.loads(raw))


@router.post("/index")
def index(
    req: IndexRequest,
    db: Session = Depends(get_session),
    user: models.User = Depends(get_actor),
) -> RefIndex:
    """One factual read per reference; one retry on parse failure; 502 on give-up
    (the card stays unindexed — import is never blocked)."""
    enforce_quota(db, user.id, "index")
    last_exc: Exception | None = None
    for _ in range(2):
        try:
            result = _index_once(req.image_url)
            record_usage(db, user.id, "index")  # one metered vision read
            return result
        except Exception as exc:  # noqa: BLE001 — model output is untrusted; retry once
            last_exc = exc
    log.warning("refs index failed for %r: %s", req.image_url, last_exc)
    raise HTTPException(502, "index failed")
