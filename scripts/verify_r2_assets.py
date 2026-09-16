"""Verify that every catalog model and local texture is publicly available on R2."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "backend" / "data" / "assets.json"
TEXTURES = ROOT / "frontend" / "public" / "textures"
MANIFEST = ROOT / "backend" / "data" / "asset-manifest.json"


def load_backend_env() -> None:
    path = ROOT / "backend" / ".env"
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def public_keys() -> list[str]:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    model_keys = {
        entry["glb_url"].lstrip("/")
        for entry in catalog
        if isinstance(entry.get("glb_url"), str) and entry["glb_url"].strip()
    }
    texture_keys = {
        path.relative_to(TEXTURES.parent).as_posix()
        for path in TEXTURES.rglob("*")
        if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    }
    return sorted(model_keys | texture_keys)


def verify(base: str, key: str) -> tuple[str, int | None, str, int, str]:
    url = f"{base}/{quote(key, safe='/')}"
    request = Request(
        url,
        method="HEAD",
        headers={"Accept": "*/*", "User-Agent": "Mozilla/5.0 Wright-R2-audit/1.0"},
    )
    for attempt in range(3):
        try:
            with urlopen(request, timeout=20) as response:
                return (
                    key,
                    response.status,
                    response.headers.get("Content-Type", ""),
                    int(response.headers.get("Content-Length") or 0),
                    response.headers.get("Cache-Control", ""),
                )
        except HTTPError as error:
            if error.code not in {403, 429} or attempt == 2:
                return key, error.code, error.headers.get("Content-Type", ""), 0, ""
        except (URLError, TimeoutError) as error:
            if attempt == 2:
                return key, None, str(error), 0, ""
        time.sleep(0.25 * (attempt + 1))
    return key, None, "unreachable", 0, ""


def sha256_of(base: str, key: str) -> str | None:
    url = f"{base}/{quote(key, safe='/')}"
    try:
        digest = hashlib.sha256()
        with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0 Wright-R2-audit/1.0"}), timeout=60) as response:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                digest.update(chunk)
        return digest.hexdigest()
    except Exception:  # noqa: BLE001 — caller records the mismatch
        return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--sha",
        action="store_true",
        help="stream every body and compare SHA-256 against the manifest (~300 MB)",
    )
    args = parser.parse_args()

    load_backend_env()
    base = os.environ.get("R2_PUBLIC_BASE_URL", "").rstrip("/")
    if not base:
        raise SystemExit("R2_PUBLIC_BASE_URL is not configured")

    manifest: dict[str, dict] = {}
    if MANIFEST.exists():
        manifest = {e["key"]: e for e in json.loads(MANIFEST.read_text(encoding="utf-8"))["entries"]}

    keys = public_keys()
    failures: list[tuple[str, int | None, str]] = []
    sizes: dict[str, int] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(verify, base, key) for key in keys]
        for future in as_completed(futures):
            key, status, content_type, length, cache = future.result()
            sizes[key] = length
            expected = "model/gltf-binary" if key.endswith(".glb") else "image/"
            if status != 200 or expected not in content_type:
                failures.append((key, status, content_type))
                continue
            if length <= 0:
                failures.append((key, status, "zero-length body"))
            elif manifest and (want := manifest.get(key)) is not None:
                if want.get("bytes") and length != want["bytes"]:
                    failures.append((key, status, f"size {length} != manifest {want['bytes']}"))
                if "immutable" not in (cache or ""):
                    failures.append((key, status, f"cache not immutable: {cache!r}"))

    if args.sha:
        if not manifest:
            raise SystemExit("--sha needs backend/data/asset-manifest.json (run build_asset_manifest.py)")
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = {pool.submit(sha256_of, base, key): key for key in keys}
            for future in as_completed(futures):
                key = futures[future]
                if future.result() != manifest[key]["sha256"]:
                    failures.append((key, 200, "SHA-256 mismatch"))

    models = sum(key.startswith("assets/") for key in keys)
    textures = len(keys) - models
    print(f"checked {models} catalog models and {textures} textures at {base}")
    if manifest:
        print(f"compared sizes and cache headers against {MANIFEST.name}" + (" plus SHA-256" if args.sha else ""))
    if failures:
        # Network failures use ``status=None`` while HTTP failures use an int;
        # sort by the stable object key so a blocked network produces a useful
        # nonzero audit result instead of a TypeError in the reporter.
        for key, status, detail in sorted(failures, key=lambda item: item[0]):
            print(f"FAIL {status or 'network'} {key}: {detail}")
        return 1
    print("all public R2 objects are present with the expected media type")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
