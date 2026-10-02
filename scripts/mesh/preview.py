"""Contact sheet of generated models: each product's cut-out photo beside its mesh from the front
three-quarter and from above — to look at a batch before it goes into the library.

    C:/Users/omarl/wright-3d/.venv/Scripts/python scripts/mesh/preview.py backend/data/generated --photos <keep dir> --out sheet.png [--ids a,b]

A small software renderer (z-buffer, one light): no display or GPU needed.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image, ImageDraw

S = 360


def load(path) -> tuple[trimesh.Trimesh, np.ndarray]:
    """A model as one mesh, with each face's colour (sRGB) from its part's material."""
    scene = trimesh.load(path)
    geoms = list(scene.geometry.values()) if isinstance(scene, trimesh.Scene) else [scene]
    cols = []
    for g in geoms:
        f = getattr(getattr(g.visual, "material", None), "baseColorFactor", None)
        lin = (np.array(f[:3], dtype=float) / 255) if f is not None else np.array([0.6, 0.57, 0.5])
        srgb = np.where(lin > 0.0031308, 1.055 * lin ** (1 / 2.4) - 0.055, lin * 12.92)
        cols.append(np.tile(srgb * 255, (len(g.faces), 1)))
    mesh = trimesh.util.concatenate([trimesh.Trimesh(g.vertices, g.faces, process=False) for g in geoms])
    return mesh, np.concatenate(cols)


def render(mesh: trimesh.Trimesh, colours: np.ndarray, yaw: float, pitch: float) -> Image.Image:
    v = np.asarray(mesh.vertices, dtype=np.float64)
    v = v - (v.max(axis=0) + v.min(axis=0)) / 2
    a, b = np.radians(yaw), np.radians(pitch)
    ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    v = v @ ry.T @ rx.T
    scale = (S * 0.44) / np.abs(v[:, :2]).max()
    xy = np.stack([v[:, 0] * scale + S / 2, S / 2 - v[:, 1] * scale], axis=1)
    f = np.asarray(mesh.faces)
    tri = v[f]
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    light = np.array([0.35, 0.6, 0.72])
    shade = 0.45 + 0.55 * np.clip(np.abs(n @ light), 0, 1)
    img = np.full((S, S, 3), 246, dtype=np.uint8)
    zbuf = np.full((S, S), -np.inf)
    p = xy[f]
    z = tri[:, :, 2]
    for i in np.argsort(z.mean(axis=1)):
        (x0, y0), (x1, y1), (x2, y2) = p[i]
        lo_x, hi_x = int(max(0, min(x0, x1, x2))), int(min(S - 1, max(x0, x1, x2)) + 1)
        lo_y, hi_y = int(max(0, min(y0, y1, y2))), int(min(S - 1, max(y0, y1, y2)) + 1)
        if hi_x <= lo_x or hi_y <= lo_y:
            continue
        gx, gy = np.meshgrid(np.arange(lo_x, hi_x + 1), np.arange(lo_y, hi_y + 1))
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-9:
            continue
        w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) / den
        w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) / den
        w2 = 1 - w0 - w1
        inside = (w0 >= -0.01) & (w1 >= -0.01) & (w2 >= -0.01)
        depth = w0 * z[i, 0] + w1 * z[i, 1] + w2 * z[i, 2]
        sub = zbuf[lo_y:hi_y + 1, lo_x:hi_x + 1]
        hit = inside & (depth > sub[: gy.shape[0], : gx.shape[1]])
        if not hit.any():
            continue
        yy, xx = gy[hit].clip(0, S - 1), gx[hit].clip(0, S - 1)
        zbuf[yy, xx] = depth[hit]
        img[yy, xx] = (colours[i] * shade[i]).astype(np.uint8)
    return Image.fromarray(img)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("dir")
    ap.add_argument("--photos")
    ap.add_argument("--out", required=True)
    ap.add_argument("--ids", default="")
    args = ap.parse_args()
    d = Path(args.dir)
    ids = [x for x in args.ids.split(",") if x] or sorted(p.stem for p in d.glob("*.glb"))
    sheet = Image.new("RGB", (S * 4, (S + 26) * len(ids)), (255, 255, 255))
    draw = ImageDraw.Draw(sheet)
    for row, i in enumerate(ids):
        y = row * (S + 26)
        meta = json.loads((d / f"{i}.json").read_text(encoding="utf-8")) if (d / f"{i}.json").exists() else {}
        dims = meta.get("dims", {})
        draw.text((6, y + 4), f"{i}   {dims.get('w', '?')} x {dims.get('d', '?')} x {dims.get('h', '?')} m   yaw {meta.get('yaw', '?')}", fill=(40, 40, 40))
        photo = Path(args.photos) / f"{i}.png" if args.photos else None
        if photo and photo.exists():
            im = Image.open(photo).convert("RGBA")
            im.thumbnail((S, S))
            bg = Image.new("RGBA", (S, S), (246, 246, 246, 255))
            bg.alpha_composite(im, ((S - im.width) // 2, (S - im.height) // 2))
            sheet.paste(bg.convert("RGB"), (0, y + 26))
        mesh, colours = load(d / f"{i}.glb")
        # The model's front is +z: front three-quarter, straight on, from above.
        for col, (yaw, pitch) in enumerate([(-35, 18), (0, 5), (0, 89)]):
            sheet.paste(render(mesh, colours, yaw, pitch), (S * (col + 1), y + 26))
    sheet.save(args.out)
    print(args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
