"""The colours a generated model actually has, measured from its texture — so the catalogue can
describe the product as it is (a walnut console is walnut, whatever look it was filed under).

    C:/Users/omarl/wright-3d/.venv/Scripts/python scripts/mesh/colours.py backend/data/generated

For each <id>.glb: the texture's colour at every face, weighted by the face's area (what you see of
it), gathered into at most three colours. Lightness counts half, so a shadow isn't a second colour.
Written into <id>.json as `colours` (sRGB hex, largest share first) and `shares`.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import trimesh


def colours_of(path: Path, k: int = 3) -> tuple[list[str], list[float]]:
    from skimage.color import lab2rgb, rgb2lab
    scene = trimesh.load(path)
    geoms = list(scene.geometry.values()) if isinstance(scene, trimesh.Scene) else [scene]
    rgb, weight = [], []
    for g in geoms:
        material = getattr(g.visual, "material", None)
        tex, uv = getattr(material, "baseColorTexture", None), getattr(g.visual, "uv", None)
        area = g.area_faces
        if tex is not None and uv is not None:
            im = np.asarray(tex.convert("RGB"), dtype=float)
            c = uv[g.faces].mean(axis=1)
            px = (c[:, 0] % 1 * (im.shape[1] - 1)).astype(int)
            py = ((1 - c[:, 1] % 1) * (im.shape[0] - 1)).astype(int)
            rgb.append(im[py, px] / 255.0)
        else:
            f = getattr(material, "baseColorFactor", None)
            lin = (np.array(f[:3], dtype=float) / 255) if f is not None else np.array([0.6, 0.57, 0.5])
            rgb.append(np.tile(np.where(lin > 0.0031308, 1.055 * lin ** (1 / 2.4) - 0.055, lin * 12.92), (len(g.faces), 1)))
        weight.append(area)
    rgb, weight = np.concatenate(rgb), np.concatenate(weight)
    weight = weight / weight.sum()
    lab = rgb2lab(rgb[None])[0]
    feat = lab * np.array([0.5, 1.0, 1.0])
    # Weighted k-means, seeded from the lightest, the darkest and the most colourful face.
    seeds = [int(np.argmax(lab[:, 0])), int(np.argmin(lab[:, 0])), int(np.argmax(np.hypot(lab[:, 1], lab[:, 2])))][:k]
    centres = feat[seeds].copy()
    for _ in range(30):
        label = np.argmin(((feat[:, None] - centres[None]) ** 2).sum(-1), axis=1)
        for j in range(len(centres)):
            m = label == j
            if m.any():
                centres[j] = np.average(feat[m], axis=0, weights=weight[m])
    parts = []
    for j in range(len(centres)):
        m = label == j
        if m.any():
            order = np.argsort(lab[m][:, 0])
            cum = np.cumsum(weight[m][order])
            # The colour of its lit side: lightness at the upper third, hue at the middle.
            L = lab[m][order][np.searchsorted(cum, cum[-1] * 0.65), 0]
            a = np.average(lab[m][:, 1], weights=weight[m])
            b = np.average(lab[m][:, 2], weights=weight[m])
            parts.append([float(weight[m].sum()), np.array([L, a, b])])
    # The same material in different light is one colour; a sliver isn't a colour of the piece.
    parts.sort(key=lambda p: -p[0])
    merged: list[list] = []
    for share, c in parts:
        near = next((m for m in merged if np.hypot(*(m[1][1:] - c[1:])) < 9 and abs(m[1][0] - c[0]) < 20), None)
        if near is not None:
            near[1] = (near[1] * near[0] + c * share) / (near[0] + share)
            near[0] += share
        elif share >= 0.06 or not merged:
            merged.append([share, c])
        else:
            merged[0][0] += share
    merged.sort(key=lambda p: -p[0])
    hexes = ["#%02x%02x%02x" % tuple((lab2rgb(c[None, None])[0, 0] * 255).round().clip(0, 255).astype(int)) for _, c in merged]
    return hexes, [round(s, 3) for s, _ in merged]


def main() -> int:
    d = Path(sys.argv[1])
    n = 0
    for meta_path in sorted(d.glob("*.json")):
        glb = d / f"{meta_path.stem}.glb"
        if not glb.exists():
            continue
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        meta["colours"], meta["shares"] = colours_of(glb)
        meta_path.write_text(json.dumps(meta, indent=1), encoding="utf-8")
        n += 1
    print(f"{n} models measured")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
