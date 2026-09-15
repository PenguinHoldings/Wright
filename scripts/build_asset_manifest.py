"""Build the checked-in R2 asset manifest: URL, bytes, SHA-256, MIME, cache, dimensions.

Derives keys exactly like verify_r2_assets.py (catalog glb_url + local image textures),
then HEADs each object (MIME, byte size, cache headers) and streams the body once to
hash it. Bodies are hashed in 1 MiB chunks and never stored — only ~297 small HEADs
plus streamed GETs hit the network.

Output: backend/data/asset-manifest.json. Catalog source/rights fields are passed
through where the catalog has them; texture provenance stays null until the legal
manifest (HANDOFF step 3) records it.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
from verify_r2_assets import TEXTURES, load_backend_env, public_keys  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "backend" / "data" / "assets.json"
MANIFEST = ROOT / "backend" / "data" / "asset-manifest.json"

UA = {"Accept": "*/*", "User-Agent": "Mozilla/5.0 Wright-R2-audit/1.0"}
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}


def catalog_sources() -> dict[str, dict]:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    sources = {}
    for entry in catalog:
        url = entry.get("glb_url")
        if isinstance(url, str) and url.strip():
            sources[url.lstrip("/")] = {
                "key": entry.get("key"),
                "name": entry.get("name"),
                "retailer": entry.get("retailer"),
                "source": entry.get("source"),
                "price_egp": entry.get("price_egp"),
            }
    return sources


def head(base: str, key: str) -> dict:
    url = f"{base}/{quote(key, safe='/')}"
    request = Request(url, method="HEAD", headers=UA)
    last: Exception | None = None
    for attempt in range(3):
        try:
            with urlopen(request, timeout=20) as response:
                return {
                    "content_type": response.headers.get("Content-Type", ""),
                    "bytes": int(response.headers.get("Content-Length") or 0),
                    "cache_control": response.headers.get("Cache-Control", ""),
                }
        except HTTPError as error:
            return {"error": f"HTTP {error.code}"}
        except (URLError, TimeoutError, ValueError) as error:
            last = error
        time.sleep(0.25 * (attempt + 1))
    return {"error": str(last)}


def sha256_of(url: str) -> tuple[str, int]:
    digest = hashlib.sha256()
    total = 0
    request = Request(url, headers=UA)
    with urlopen(request, timeout=60) as response:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
            total += len(chunk)
    return digest.hexdigest(), total


def dimensions(key: str, base: str) -> dict | None:
    if Path(key).suffix.lower() not in IMAGE_SUFFIXES:
        return None
    try:
        from PIL import Image

        url = f"{base}/{quote(key, safe='/')}"
        with urlopen(Request(url, headers=UA), timeout=60) as response:
            with Image.open(io.BytesIO(response.read())) as image:
                return {"width": image.width, "height": image.height}
    except Exception:  # noqa: BLE001 — dimensions are advisory; the hash is the gate
        return None


def build(base: str, key: str, sources: dict[str, dict]) -> dict:
    meta = head(base, key)
    if "error" in meta:
        return {"key": key, "url": f"{base}/{key}", "error": meta["error"]}
    url = f"{base}/{quote(key, safe='/')}"
    try:
        digest, streamed = sha256_of(url)
    except Exception as error:  # noqa: BLE001 — record, don't abort the batch
        return {"key": key, "url": url, **meta, "error": f"hash failed: {error}"}
    entry = {
        "key": key,
        "url": url,
        "bytes": meta["bytes"] or streamed,
        "bytes_streamed": streamed,
        "sha256": digest,
        "content_type": meta["content_type"],
        "cache_control": meta["cache_control"],
        "dimensions": dimensions(key, base),
        "catalog": sources.get(key),
    }
    return entry


def main() -> int:
    load_backend_env()
    base = os.environ.get("R2_PUBLIC_BASE_URL", "").rstrip("/")
    if not base:
        raise SystemExit("R2_PUBLIC_BASE_URL is not configured")

    keys = public_keys()
    sources = catalog_sources()
    entries: list[dict] = []
    failures = 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(build, base, key, sources): key for key in keys}
        for future in as_completed(futures):
            entry = future.result()
            entries.append(entry)
            if entry.get("error") or not entry.get("sha256"):
                failures += 1
                print(f"FAIL {entry['key']}: {entry.get('error', 'no hash')}")
    entries.sort(key=lambda e: e["key"])
    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_url": base,
        "count": len(entries),
        "entries": entries,
    }
    MANIFEST.write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8")
    models = sum(e["key"].startswith("assets/") for e in entries)
    print(f"wrote {MANIFEST} with {models} models and {len(entries) - models} textures")
    total = sum(e.get("bytes_streamed", 0) for e in entries)
    print(f"streamed {total / 1e6:.1f} MB for hashing")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
