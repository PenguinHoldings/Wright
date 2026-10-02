"""The colours of a generated model, from the photograph it was made from.

The shape model gives geometry only. The product's photo holds its colours, and which part is which
(dark legs under pale upholstery, a walnut top on black steel). So:
  1. find the camera: the angle around the piece, and the height, whose silhouette best matches the
     cut-out photo (the mesh stands upright; the photographer's angle is unknown);
  2. project the photo onto what that camera sees; what it doesn't see takes the colour of the
     nearest surface it does;
  3. gather the colours into a few parts (two or three, usually), smooth them over the surface so a
     highlight isn't a part, and name each part's colour.
The result is a part for every face and a colour for every part, largest part first.
"""
from __future__ import annotations

import numpy as np

GRID = 96


def _rot(az: float, el: float) -> np.ndarray:
    a, b = np.radians(az), np.radians(el)
    ry = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    rx = np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]])
    return rx @ ry


def _fill(m: np.ndarray) -> np.ndarray:
    from scipy.ndimage import binary_closing, binary_fill_holes
    return binary_fill_holes(binary_closing(m, iterations=2))


def _norm(xy: np.ndarray, n: int) -> np.ndarray:
    """Points → pixels, the bounding box stretched to the whole grid (so only the outline's shape counts)."""
    lo, hi = xy.min(0), xy.max(0)
    ij = ((xy - lo) / np.maximum(hi - lo, 1e-9) * (n - 1)).round().astype(int)
    return np.stack([ij[:, 0], n - 1 - ij[:, 1]], 1)


def _mask(alpha: np.ndarray, n: int) -> np.ndarray:
    from PIL import Image
    ys, xs = np.where(alpha)
    crop = alpha[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return np.asarray(Image.fromarray((crop * 255).astype(np.uint8)).resize((n, n))) > 128


def find_view(v: np.ndarray, alpha: np.ndarray) -> tuple[float, float, float]:
    """The camera (degrees round the piece, degrees above it) whose outline best matches the photo's."""
    target = _mask(alpha, GRID)
    pts = v if len(v) < 30_000 else v[np.random.default_rng(0).choice(len(v), 30_000, replace=False)]

    def score(az: float, el: float) -> float:
        p = pts @ _rot(az, el).T
        ij = _norm(p[:, :2], GRID)
        m = np.zeros((GRID, GRID), bool)
        m[ij[:, 1], ij[:, 0]] = True
        m = _fill(m)
        return float((m & target).sum() / max(1, (m | target).sum()))

    best = max(((score(az, el), az, el) for az in range(0, 360, 15) for el in (0, 12, 24)), key=lambda t: t[0])
    best = max([best, *((score(best[1] + da, best[2] + de), best[1] + da, best[2] + de) for da in (-8, -4, 4, 8) for de in (-6, 0, 6))], key=lambda t: t[0])
    return best[1] % 360, best[2], best[0]


def paint(vertices: np.ndarray, faces: np.ndarray, image, max_parts: int = 3, context: np.ndarray | None = None) -> tuple[np.ndarray, list[str], dict]:
    """→ (part index per face, one sRGB hex per part — largest first, how it went).

    `context`: everything the photo shows, when the model is only one of several things in it (a
    product shot in two colours side by side): the camera and the photo's frame are found on the whole,
    and the model takes the colours of its own place in the picture.
    """
    from scipy.ndimage import binary_erosion
    from scipy.spatial import cKDTree
    from skimage.color import lab2rgb, rgb2lab

    rgba = np.asarray(image.convert("RGBA"))
    alpha = rgba[..., 3] > 128
    whole = vertices if context is None else np.concatenate([vertices, context])
    centre = (whole.max(0) + whole.min(0)) / 2
    v = vertices - centre
    az, el, iou = find_view(whole - centre, alpha)
    p = v @ _rot(az, el).T
    pw = (whole - centre) @ _rot(az, el).T

    # The photo's cut-out box ↔ the model's box in that view; colours from well inside the cut-out.
    ys, xs = np.where(alpha)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    safe = binary_erosion(alpha, iterations=max(1, int(0.006 * max(alpha.shape))))
    lo, hi = pw[:, :2].min(0), pw[:, :2].max(0)
    u = (p[:, 0] - lo[0]) / max(hi[0] - lo[0], 1e-9)
    w = (p[:, 1] - lo[1]) / max(hi[1] - lo[1], 1e-9)
    px = (x0 + u * (x1 - x0)).round().astype(int).clip(0, alpha.shape[1] - 1)
    py = (y1 - w * (y1 - y0)).round().astype(int).clip(0, alpha.shape[0] - 1)

    # What the camera sees: the nearest vertex in each cell of a depth grid (and those just behind it).
    n = 200
    cell = lambda q: np.stack([((q[:, 0] - lo[0]) / max(hi[0] - lo[0], 1e-9) * (n - 1)).round().astype(int), n - 1 - ((q[:, 1] - lo[1]) / max(hi[1] - lo[1], 1e-9) * (n - 1)).round().astype(int)], 1)
    ij, ijw = cell(p), cell(pw)
    depth = np.full((n, n), -np.inf)
    np.maximum.at(depth, (ijw[:, 1], ijw[:, 0]), pw[:, 2])
    from scipy.ndimage import maximum_filter
    depth = maximum_filter(depth, size=3)
    span = float(np.ptp(pw[:, 2])) or 1.0
    seen = (p[:, 2] >= depth[ij[:, 1], ij[:, 0]] - 0.03 * span) & safe[py, px]
    if seen.sum() < 50:
        return np.zeros(len(faces), int), ["#c8c0b4"], {"view": [az, el], "match": round(iou, 3), "seen": 0.0, "note": "nothing seen"}

    lab = np.zeros((len(v), 3))
    lab[seen] = rgb2lab(rgba[py[seen], px[seen], :3][None] / 255.0)[0]
    # The unseen side takes the nearest seen surface's colour (the back of a chair is its front's fabric).
    _, near = cKDTree(v[seen]).query(v[~seen])
    lab[~seen] = lab[seen][near]

    # Parts: k-means on colour, lightness counting half (a shadow is not a material).
    feat = lab * np.array([0.5, 1.0, 1.0])
    rng = np.random.default_rng(0)
    centres = feat[rng.choice(len(feat), max_parts, replace=False)]
    for _ in range(25):
        lab_of = np.argmin(((feat[:, None] - centres[None]) ** 2).sum(-1), axis=1)
        centres = np.array([feat[lab_of == k].mean(0) if (lab_of == k).any() else centres[k] for k in range(max_parts)])
    # Smooth over the surface: a vertex takes the commonest part among itself and its neighbours.
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    # Many rounds, the vertex's own say worth little: boundaries settle to short, clean lines (the photo
    # is in perspective and the projection isn't, so colours arrive ragged at a part's edge).
    for _ in range(40):
        votes = np.zeros((len(v), max_parts))
        np.add.at(votes, (edges[:, 0], lab_of[edges[:, 1]]), 1)
        votes[np.arange(len(v)), lab_of] += 0.4
        lab_of = votes.argmax(1)

    # Merge parts that are the same material in different light, and slivers into their nearest part.
    area = np.bincount(lab_of, minlength=max_parts) / len(v)
    colour = np.array([np.median(lab[lab_of == k], axis=0) if (lab_of == k).any() else [0, 0, 0] for k in range(max_parts)])
    alive = [k for k in range(max_parts) if area[k] > 0]
    changed = True
    while changed and len(alive) > 1:
        changed = False
        for a in alive:
            for b in alive:
                if a >= b:
                    continue
                d = colour[a] - colour[b]
                close = np.hypot(d[1], d[2]) < 9 and abs(d[0]) < 22
                small = min(area[a], area[b]) < 0.035
                if close or small:
                    keep, drop = (a, b) if area[a] >= area[b] else (b, a)
                    lab_of[lab_of == drop] = keep
                    area[keep] += area[drop]
                    area[drop] = 0
                    colour[keep] = np.median(lab[lab_of == keep], axis=0)
                    alive.remove(drop)
                    changed = True
                    break
            if changed:
                break
    order = sorted(alive, key=lambda k: -area[k])
    remap = {k: i for i, k in enumerate(order)}
    vert_part = np.array([remap[k] for k in lab_of])
    # Furniture mostly changes material at a height: legs or a plinth below, a top above. Where a
    # lesser part is nearly all on one side of a level, and nearly all there is, the boundary IS that
    # level — a clean line instead of the ragged one the projection leaves.
    snapped = []
    y = v[:, 1]
    for k in range(1, len(order)):
        mine = vert_part == k
        if mine.sum() < 20:
            continue
        best = (0.0, 0.0, 0)
        for t in np.quantile(y[mine], np.linspace(0.5, 0.98, 25)):
            for side in (-1, 1):
                region = (y <= t) if side < 0 else (y >= t)
                hit = (mine & region).sum()
                f1 = 2 * hit / (mine.sum() + region.sum())
                if f1 > best[0]:
                    best = (f1, float(t), side)
        for t in np.quantile(y[mine], np.linspace(0.02, 0.5, 25)):
            region = y >= t
            f1 = 2 * (mine & region).sum() / (mine.sum() + region.sum())
            if f1 > best[0]:
                best = (f1, float(t), 1)
        if best[0] >= 0.7:
            region = (y <= best[1]) if best[2] < 0 else (y >= best[1])
            others = vert_part[~region & ~mine]
            fallback = int(np.bincount(others).argmax()) if len(others) else 0
            vert_part = np.where(region, k, np.where(mine, fallback, vert_part))
            snapped.append({"part": k, "side": "below" if best[2] < 0 else "above", "fit": round(best[0], 2)})
        else:
            snapped.append({"part": k, "side": None, "fit": round(best[0], 2)})
    # A face belongs to the part two of its corners agree on.
    fp = vert_part[faces]
    face_part = np.where(fp[:, 0] == fp[:, 1], fp[:, 0], np.where(fp[:, 1] == fp[:, 2], fp[:, 1], fp[:, 0]))
    rgb = (lab2rgb(colour[order][None])[0] * 255).round().clip(0, 255).astype(int)
    hexes = ["#%02x%02x%02x" % tuple(c) for c in rgb]
    return face_part, hexes, {"view": [round(az, 1), round(el, 1)], "match": round(iou, 3), "seen": round(float(seen.mean()), 3),
                              "parts": [{"colour": h, "share": round(float(area[k]), 3)} for h, k in zip(hexes, order)], "snapped": snapped}


def only_this(vertices: np.ndarray, context: np.ndarray, image):
    """The photo cut down to one product, when it shows several and the model is one of them:
    everything outside this product's own outline (as the photo's camera sees it) is made
    transparent, and the picture is cropped to it — so the paint stage sees one thing, in one colour."""
    from PIL import Image
    from scipy.ndimage import binary_closing, binary_dilation, binary_fill_holes

    rgba = np.asarray(image.convert("RGBA")).copy()
    alpha = rgba[..., 3] > 128
    whole = np.concatenate([vertices, context])
    centre = (whole.max(0) + whole.min(0)) / 2
    az, el, _ = find_view(whole - centre, alpha)
    rot = _rot(az, el).T
    p, pw = (vertices - centre) @ rot, (whole - centre) @ rot
    ys, xs = np.where(alpha)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    lo, hi = pw[:, :2].min(0), pw[:, :2].max(0)
    px = (x0 + (p[:, 0] - lo[0]) / max(hi[0] - lo[0], 1e-9) * (x1 - x0)).round().astype(int).clip(0, alpha.shape[1] - 1)
    py = (y1 - (p[:, 1] - lo[1]) / max(hi[1] - lo[1], 1e-9) * (y1 - y0)).round().astype(int).clip(0, alpha.shape[0] - 1)
    mine = np.zeros_like(alpha)
    mine[py, px] = True
    r = max(2, int(0.012 * max(alpha.shape)))
    mine = binary_dilation(binary_fill_holes(binary_closing(mine, iterations=r)), iterations=r)
    # Where the other product stands in front of this one, the photo shows the other: leave that out too.
    other = context @ rot.T - centre @ rot.T
    ox = (x0 + (other[:, 0] - lo[0]) / max(hi[0] - lo[0], 1e-9) * (x1 - x0)).round().astype(int).clip(0, alpha.shape[1] - 1)
    oy = (y1 - (other[:, 1] - lo[1]) / max(hi[1] - lo[1], 1e-9) * (y1 - y0)).round().astype(int).clip(0, alpha.shape[0] - 1)
    theirs = np.zeros_like(alpha)
    theirs[oy, ox] = True
    theirs = binary_fill_holes(binary_closing(theirs, iterations=r))
    keep = alpha & mine & ~(theirs & ~mine)
    rgba[..., 3] = np.where(keep, rgba[..., 3], 0)
    ys, xs = np.where(keep)
    if len(ys) < 100:
        return image
    m = int(0.04 * max(alpha.shape))
    return Image.fromarray(rgba).crop((max(0, xs.min() - m), max(0, ys.min() - m), min(alpha.shape[1], xs.max() + m), min(alpha.shape[0], ys.max() + m)))
