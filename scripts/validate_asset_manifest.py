"""Validate the checked-in R2 asset manifest against catalog and local texture keys.

This is the offline half of the release gate.  ``verify_r2_assets.py`` performs
the network HEAD/SHA proof; this script makes sure that proof is comparing the
complete, current inventory rather than a stale or partial manifest.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "backend" / "data" / "assets.json"
TEXTURES = ROOT / "frontend" / "public" / "textures"
MANIFEST = ROOT / "backend" / "data" / "asset-manifest.json"
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}


def fail(message: str) -> None:
    raise ValueError(message)


def public_keys() -> set[str]:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    model_keys = {
        entry["glb_url"].lstrip("/")
        for entry in catalog
        if isinstance(entry.get("glb_url"), str) and entry["glb_url"].strip()
    }
    texture_keys = {
        path.relative_to(TEXTURES.parent).as_posix()
        for path in TEXTURES.rglob("*")
        if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES
    }
    return model_keys | texture_keys


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-base", help="require the manifest to use this R2 base URL")
    args = parser.parse_args()
    try:
        expected = public_keys()
        document = json.loads(MANIFEST.read_text(encoding="utf-8"))
        entries = document.get("entries")
        if not isinstance(entries, list):
            fail("entries must be a list")
        base = document.get("base_url")
        if not isinstance(base, str) or not base.startswith("https://"):
            fail("base_url must be an HTTPS URL")
        base = base.rstrip("/")
        if not urlsplit(base).netloc:
            fail("base_url must include a host")
        if args.expected_base and base != args.expected_base.rstrip("/"):
            fail("base_url does not match the configured R2 base")
        if document.get("count") != len(entries):
            fail(f"count {document.get('count')!r} does not match {len(entries)} entries")
        by_key: dict[str, dict] = {}
        for entry in entries:
            if not isinstance(entry, dict) or not isinstance(entry.get("key"), str):
                fail("every manifest entry needs a key")
            key = entry["key"]
            if key in by_key:
                fail(f"duplicate manifest key {key}")
            by_key[key] = entry
            if entry.get("url") != f"{base}/{key}":
                fail(f"{key}: URL does not match base_url")
            digest = entry.get("sha256")
            if not isinstance(digest, str) or len(digest) != hashlib.sha256().digest_size * 2:
                fail(f"{key}: invalid SHA-256")
            try:
                int(digest, 16)
            except ValueError:
                fail(f"{key}: SHA-256 is not hexadecimal")
            size = entry.get("bytes")
            streamed = entry.get("bytes_streamed")
            if not isinstance(size, int) or size <= 0:
                fail(f"{key}: bytes must be positive")
            if not isinstance(streamed, int) or streamed != size:
                fail(f"{key}: bytes_streamed does not match bytes")
            content_type = entry.get("content_type")
            if not isinstance(content_type, str):
                fail(f"{key}: missing content_type")
            if key.lower().endswith(".glb"):
                if "model/gltf-binary" not in content_type:
                    fail(f"{key}: wrong model MIME {content_type!r}")
            elif not content_type.startswith("image/"):
                fail(f"{key}: wrong texture MIME {content_type!r}")
            if "immutable" not in str(entry.get("cache_control", "")):
                fail(f"{key}: cache_control is not immutable")

        actual = set(by_key)
        missing = sorted(expected - actual)
        extra = sorted(actual - expected)
        if missing:
            fail(f"manifest missing {len(missing)} key(s), first: {missing[0]}")
        if extra:
            fail(f"manifest has {len(extra)} unexpected key(s), first: {extra[0]}")

        models = sum(key.startswith("assets/") for key in expected)
        textures = len(expected) - models
        print(
            json.dumps(
                {
                    "valid": True,
                    "count": len(expected),
                    "models": models,
                    "textures": textures,
                    "baseHost": urlsplit(base).netloc,
                    "secretValuesOmitted": True,
                },
                sort_keys=True,
            )
        )
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(json.dumps({"valid": False, "error": str(error)}, sort_keys=True))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
