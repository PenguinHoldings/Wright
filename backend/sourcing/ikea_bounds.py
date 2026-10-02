"""The real size of each IKEA 3D model, read from the model itself.

IKEA's published measurements describe the product ("width 240, depth 95"); the model is what the
room shows. They differ where it matters — an L-shaped sofa's chaise, a lamp's arm, a bed with its
headboard — and then pieces that fit on the plan stand inside each other in 3D. So: for every product
with a model, the model's own bounding box (metres: w across, d front to back, h tall) and how far its
centre sits from its origin.

    python -m sourcing.ikea_bounds            # models not yet measured
    python -m sourcing.ikea_bounds --limit 20

Only the start of each file is fetched: a GLB opens with its scene description, which holds every
mesh's extent. Written into ikea_eg_models.json as `bounds`.
"""
from __future__ import annotations

import argparse
import json
import logging
import struct

import httpx
import numpy as np

from sourcing.ikea_models import OUT, load_cache

log = logging.getLogger("wright.sourcing.ikea_bounds")
FIRST = 400_000


def _matrix(node: dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=float).reshape(4, 4).T
    m = np.eye(4)
    if "scale" in node:
        m = m @ np.diag([*node["scale"], 1.0])
    if "rotation" in node:
        x, y, z, w = node["rotation"]
        r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        rm = np.eye(4)
        rm[:3, :3] = r
        m = rm @ m
    if "translation" in node:
        t = np.eye(4)
        t[:3, 3] = node["translation"]
        m = t @ m
    return m


def bounds_of(gltf: dict) -> dict | None:
    """Scene description → {w, d, h, centre: [x, z]} in metres. Pure."""
    nodes, meshes, accessors = gltf.get("nodes", []), gltf.get("meshes", []), gltf.get("accessors", [])
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)

    def walk(i: int, parent: np.ndarray) -> None:
        nonlocal lo, hi
        node = nodes[i]
        m = parent @ _matrix(node)
        if "mesh" in node:
            for prim in meshes[node["mesh"]].get("primitives", []):
                acc = accessors[prim.get("attributes", {}).get("POSITION", -1)] if "POSITION" in prim.get("attributes", {}) else None
                if not acc or "min" not in acc or "max" not in acc:
                    continue
                a, b = acc["min"], acc["max"]
                corners = np.array([[x, y, z, 1.0] for x in (a[0], b[0]) for y in (a[1], b[1]) for z in (a[2], b[2])]) @ m.T
                lo, hi = np.minimum(lo, corners[:, :3].min(0)), np.maximum(hi, corners[:, :3].max(0))
        for c in node.get("children", []):
            walk(c, m)

    scenes = gltf.get("scenes") or [{"nodes": list(range(len(nodes)))}]
    for root in scenes[gltf.get("scene", 0)].get("nodes", []):
        walk(root, np.eye(4))
    if not np.all(np.isfinite(lo)):
        return None
    size, mid = hi - lo, (hi + lo) / 2
    return {"w": round(float(size[0]), 3), "d": round(float(size[2]), 3), "h": round(float(size[1]), 3),
            "centre": [round(float(mid[0]), 3), round(float(mid[2]), 3)], "floor": round(float(lo[1]), 3)}


def scene_json(client: httpx.Client, url: str) -> dict | None:
    r = client.get(url, headers={"Range": f"bytes=0-{FIRST - 1}"})
    r.raise_for_status()
    head = r.content
    if head[:4] != b"glTF":
        return None
    n = struct.unpack("<I", head[12:16])[0]
    if 20 + n > len(head):
        r = client.get(url, headers={"Range": f"bytes=0-{20 + n - 1}"})
        r.raise_for_status()
        head = r.content
    return json.loads(head[20:20 + n])


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--redo", action="store_true")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    cache = load_cache()
    todo = [(k, v) for k, v in sorted(cache["items"].items()) if v.get("model_url") and (args.redo or "bounds" not in v)]
    if args.limit:
        todo = todo[: args.limit]
    log.info("ikea bounds: %d models to measure", len(todo))
    done = 0
    with httpx.Client(timeout=40, follow_redirects=True) as client:
        for i, (sku, item) in enumerate(todo, 1):
            try:
                g = scene_json(client, item["model_url"])
                item["bounds"] = bounds_of(g) if g else None
                done += item["bounds"] is not None
            except (httpx.HTTPError, ValueError, KeyError, IndexError, struct.error) as exc:
                log.warning("  %s: %s", sku, exc)
            if i % 50 == 0 or i == len(todo):
                OUT.write_text(json.dumps(cache, indent=1, sort_keys=True), encoding="utf-8")
                log.info("  %d/%d — %d measured", i, len(todo), done)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
