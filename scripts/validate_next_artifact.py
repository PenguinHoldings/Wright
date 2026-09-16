"""Check the Pascal standalone output produced by ``next build``.

This check is deliberately local and dependency-free.  It catches the two
deployment regressions that are easy to miss in a successful Next build: a
server bundle that still rewrites to localhost and an image context that has
silently pulled in the legacy public asset tree.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path


LOCAL_ORIGINS = (
    b"http://127.0.0.1:8000",
    b"http://localhost:8000",
)


TEXT_SUFFIXES = {".cjs", ".css", ".html", ".js", ".json", ".mjs", ".txt"}


def candidate_files(root: Path) -> list[Path]:
    """Return text-like build files while avoiding the dependency/cache tree."""

    if root.is_file():
        return [root]
    files: list[Path] = []
    for path in root.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        if any(part in {"cache", "node_modules", "trace"} for part in path.parts):
            continue
        files.append(path)
    return files


def scan_for_bytes(roots: list[Path], needles: tuple[bytes, ...]) -> list[str]:
    found: list[str] = []
    for root in roots:
        if not root.exists():
            continue
        for path in candidate_files(root):
            try:
                with path.open("rb") as stream:
                    data = stream.read()
                    if any(needle in data for needle in needles):
                        found.append(path.relative_to(root.parent).as_posix())
            except OSError as error:
                raise RuntimeError(f"cannot read {path}: {error}") from error
    return found


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default="pascal-experiment", help="Pascal app directory")
    parser.add_argument("--expected-api-origin", required=True)
    args = parser.parse_args()
    app_root = Path(args.root).resolve()
    build_root = app_root / ".next"
    standalone = build_root / "standalone"
    required = {
        "standaloneServer": standalone / "server.js",
        "standaloneDirectory": standalone,
        "staticDirectory": build_root / "static",
        "publicDirectory": app_root / "public",
    }
    missing = [name for name, path in required.items() if not path.exists()]
    if missing:
        print(json.dumps({"valid": False, "error": f"missing: {', '.join(missing)}", "secretValuesOmitted": True}))
        return 1

    scanned = [
        standalone / "server.js",
        build_root / "routes-manifest.json",
        build_root / "required-server-files.json",
        build_root / "static",
        standalone / ".next" / "server",
        standalone / ".next" / "static",
    ]
    local_hits = sorted(
        {
            path
            for path in scan_for_bytes(scanned, LOCAL_ORIGINS)
        }
    )
    if local_hits:
        print(json.dumps({"valid": False, "error": "baked local origin", "files": local_hits, "secretValuesOmitted": True}))
        return 1

    expected_origin = args.expected_api_origin.encode("utf-8")
    expected_hits = sorted(
        {
            path
            for path in scan_for_bytes(scanned, (expected_origin,))
        }
    )
    if not expected_hits:
        print(json.dumps({"valid": False, "error": "expected API origin was not baked into the build", "secretValuesOmitted": True}))
        return 1

    forbidden = [
        standalone / "frontend" / "public" / "assets",
        standalone / "public" / "assets",
    ]
    forbidden_present = [str(path.relative_to(app_root)).replace(os.sep, "/") for path in forbidden if path.exists()]
    if forbidden_present:
        print(json.dumps({"valid": False, "error": "legacy public asset tree included", "paths": forbidden_present, "secretValuesOmitted": True}))
        return 1

    local_models = sorted(path.relative_to(standalone).as_posix() for path in standalone.rglob("*") if path.is_file() and path.suffix.lower() in {".glb", ".gltf"})
    if local_models:
        print(json.dumps({"valid": False, "error": "local model files included in standalone output", "count": len(local_models), "secretValuesOmitted": True}))
        return 1

    print(
        json.dumps(
            {
                "valid": True,
                "standaloneServer": True,
                "staticDirectory": True,
                "publicDirectory": True,
                "expectedApiOriginFoundInFiles": len(expected_hits),
                "localModelFiles": 0,
                "secretValuesOmitted": True,
            },
            sort_keys=True,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
