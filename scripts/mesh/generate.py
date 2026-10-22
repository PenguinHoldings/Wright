"""Generate a 3D model of a real product from its photograph (image-to-3D, on the owner's GPU).

    C:/Users/omarl/wright-3d/.venv/Scripts/python scripts/mesh/generate.py jobs.json --out backend/data/library

`jobs.json` is a list of {id, image (URL or path), w, d, h (metres), slot, exact?}. With `exact` the
mesh is stretched to that size (a product with published measurements); otherwise it keeps its own
proportions and is scaled to fit inside it. For each: fetch the
photo, cut out the product, run Hunyuan3D-2mini (shape only: 8 GB of GPU memory is enough), then make
the raw mesh a usable asset:
  - upright, squared to the room's axes (the photo was shot three-quarter on; the mesh is turned so
    its footprint lines up with its width and depth), back to the back, standing on the floor;
  - sized to the product's real dimensions (the catalogue's, not the model's guess);
  - reduced to a few tens of thousands of triangles, smooth normals;
  - written as <out>/<id>.glb, with <out>/<id>.json holding its size and how it was made.
The mesh carries no texture: the viewer gives it the piece's material and colour, like any other.

Licence: Tencent Hunyuan 3D 2.0 Community License (not for use in the EU, UK or South Korea; outputs
are ours). Kept out of the repo: the environment and weights live in C:/Users/omarl/wright-3d.
"""
from __future__ import annotations

import argparse
import io
import json
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import numpy as np

from paint import paint

MODEL = "tencent/Hunyuan3D-2mini"
SUBFOLDER = "hunyuan3d-dit-v2-mini"
FACES = 24_000


def load_image(src: str):
    from PIL import Image
    if src.startswith("http"):
        req = urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0 (Wright asset build)"})
        with urllib.request.urlopen(req, timeout=60) as r:
            return Image.open(io.BytesIO(r.read())).convert("RGBA")
    return Image.open(src).convert("RGBA")


def one_product(mesh):
    """Product photos often show two of a thing (two colours side by side). Keep one: any separate
    part that is comparable in size to the largest and stands beside it, not on or under it, goes.
    Small separate parts (a lamp's shade, a loose cushion) stay. → (the product, how many went, their vertices)."""
    import trimesh
    parts = mesh.split(only_watertight=False)
    if len(parts) < 2:
        return mesh, 0, None
    vol = lambda m: float(np.prod(np.maximum(m.extents, 1e-4)))
    parts = sorted(parts, key=vol, reverse=True)
    main = parts[0]
    lo, hi = main.bounds[:, [0, 2]]
    keep, dropped, gone = [main], 0, []
    for p in parts[1:]:
        plo, phi = p.bounds[:, [0, 2]]
        overlap = np.all(np.minimum(hi, phi) - np.maximum(lo, plo) > 0.15 * np.minimum(hi - lo, phi - plo))
        if vol(p) >= 0.3 * vol(main) and not overlap:
            dropped += 1
            gone.append(np.asarray(p.vertices))
        elif len(p.faces) >= 30:
            keep.append(p)
    return (trimesh.util.concatenate(keep) if len(keep) > 1 else main), dropped, (np.concatenate(gone) if gone else None)


def squared(mesh, w: float, d: float, h: float, slot: str, exact: bool = False):
    """Turn the raw mesh into the product at its real size, squared to the axes, on the floor.

    The model's up is +y. Around that axis the mesh sits at whatever angle the photo was shot from,
    so the footprint's tightest rectangle gives the piece's own axes; then width and depth are
    matched to the product's (the longer side to the longer), and the taller end is the back.
    """
    import trimesh
    v = mesh.vertices - mesh.bounds.mean(axis=0)
    # Footprint in plan (x, z): the yaw whose bounding rectangle is smallest.
    pts = v[:, [0, 2]]
    if len(pts) > 20_000:
        pts = pts[np.random.default_rng(0).choice(len(pts), 20_000, replace=False)]
    best, best_area = 0.0, np.inf
    for deg in np.arange(0, 90, 1.0):
        a = np.radians(deg)
        r = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
        q = pts @ r.T
        area = np.ptp(q[:, 0]) * np.ptp(q[:, 1])
        if area < best_area:
            best, best_area = deg, area
    a = np.radians(best)
    rot = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])
    v = v @ rot.T
    ext = np.ptp(v, axis=0)
    quarter = lambda p: p[:, [2, 1, 0]] * np.array([1, 1, -1])
    if slot in {"sofa", "armchair", "lounge_chair", "dining_chair", "bed"}:
        # A seat or a bed has a back: the tall part (a backrest, a headboard). Of the four ways it can
        # stand squared, the right one has that part furthest to the back (-z). This, not the footprint,
        # decides — a bed photographed head-on comes out too short, and its width must not pass for depth.
        def back_of(p):
            top = p[:, 1] > np.percentile(p[:, 1], 85)
            return -p[top, 2].mean() / max(np.ptp(p[:, 2]), 1e-6) if top.sum() > 30 else 0.0
        turns = [v]
        for _ in range(3):
            turns.append(quarter(turns[-1]))
        v = max(turns, key=back_of)
        ext = np.ptp(v, axis=0)
        # A bed's size is its mattress's: known, and not the photo's to decide.
        exact = exact or slot == "bed"
    elif (ext[0] >= ext[2]) != (w >= d):
        # Anything else: the longer plan side lies along x when the product is wider than deep.
        v = quarter(v)
        ext = np.ptp(v, axis=0)
    if exact:
        v = v / ext * np.array([w, h, d])
    else:
        # A product without published measurements: the catalogue's size is a typical one for its kind.
        # Its height is the dependable part (a console is console-high), and the photo fixes width to
        # height; so it stands at that height in its own proportions (no wider than a quarter over the
        # typical width). Depth is what one photograph can't show, and the model tends to overdo it:
        # depth alone is pressed in to the typical depth.
        s = min(h / ext[1], 1.25 * w / ext[0])
        v = v * s
        if ext[2] * s > d * 1.1:
            v[:, 2] *= d / (ext[2] * s)
    size = np.ptp(v, axis=0)
    v[:, 1] -= v[:, 1].min()
    v[:, [0, 2]] -= (v[:, [0, 2]].max(axis=0) + v[:, [0, 2]].min(axis=0)) / 2
    out = trimesh.Trimesh(vertices=v, faces=mesh.faces, process=False)
    out.fix_normals()
    return out, {"yaw": float(best), "raw_extent": [float(x) for x in ext],
                 "dims": {"w": round(float(size[0]), 3), "d": round(float(size[2]), 3), "h": round(float(size[1]), 3)}}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("jobs")
    ap.add_argument("--out", required=True)
    ap.add_argument("--steps", type=int, default=30)
    ap.add_argument("--octree", type=int, default=256)
    ap.add_argument("--seed", type=int, default=12345, help="another seed gives another try at a product turned down on review")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--keep", help="folder for the cut-out photos and raw meshes: to look at, and to refit from")
    ap.add_argument("--refit", action="store_true", help="fit the kept raw meshes again instead of generating (implies --force)")
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    jobs = json.loads(Path(args.jobs).read_text(encoding="utf-8"))
    jobs = [j for j in jobs if args.force or args.refit or not (out / f"{j['id']}.glb").exists()]
    if args.refit:
        jobs = [j for j in jobs if (Path(args.keep) / f"{j['id']}-raw.glb").exists()]
    if args.limit:
        jobs = jobs[: args.limit]
    if not jobs:
        print("nothing to do")
        return 0

    import trimesh
    from hy3dgen.shapegen import FaceReducer, FloaterRemover, DegenerateFaceRemover

    keep = Path(args.keep) if args.keep else None
    if keep:
        keep.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    torch = pipe = cut = None
    if not args.refit:
        import torch
        from hy3dgen.rembg import BackgroundRemover
        from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline
        pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(MODEL, subfolder=SUBFOLDER, use_safetensors=True, variant="fp16", device="cuda")
        cut = BackgroundRemover()
        print(f"model ready in {time.time() - t0:.0f} s · {torch.cuda.get_device_name(0)}", flush=True)

    done = 0
    for j in jobs:
        t = time.time()
        try:
            if args.refit:
                # The raw mesh was kept: fit it again (a change to the fitting, no GPU needed).
                mesh = trimesh.load(keep / f"{j['id']}-raw.glb", force="mesh")
            else:
                image = load_image(j["image"])
                # A product photo on a studio background: cut the product out (photos already cut out keep their alpha).
                if np.asarray(image)[..., 3].min() > 250:
                    image = cut(image.convert("RGB"))
                if keep:
                    image.save(keep / f"{j['id']}.png")
                torch.cuda.reset_peak_memory_stats()
                mesh = pipe(image=image, num_inference_steps=args.steps, octree_resolution=args.octree, num_chunks=20000,
                            generator=torch.manual_seed(args.seed), output_type="trimesh")[0]
                mesh = FloaterRemover()(mesh)
                mesh = DegenerateFaceRemover()(mesh)
                if keep:
                    FaceReducer()(mesh.copy(), max_facenum=FACES * 2).export(keep / f"{j['id']}-raw.glb")
            everything = np.asarray(mesh.vertices)
            mesh, twins, _others = one_product(mesh)
            mesh = FaceReducer()(mesh, max_facenum=FACES)
            # Its colours, and its parts, from the photograph (paint.py) — on the mesh as generated.
            photo = image if not args.refit else (load_image(str(keep / f"{j['id']}.png")) if (keep / f"{j['id']}.png").exists() else None)
            part, colours, painted = (paint(np.asarray(mesh.vertices), np.asarray(mesh.faces), photo, context=everything if twins else None) if photo is not None
                                      else (np.zeros(len(mesh.faces), int), ["#c8c0b4"], {"note": "no photo kept"}))
            fitted, how = squared(mesh, j["w"], j["d"], j["h"], j.get("slot", ""), bool(j.get("exact")))
            how["twins_removed"] = twins
            # One primitive per part, each a plain material in the part's own colour (linear, as glTF wants).
            scene = trimesh.Scene()
            for k, colour in enumerate(colours):
                sub = fitted.submesh([np.where(part == k)[0]], append=True, repair=False)
                srgb = np.array([int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)])
                linear = np.where(srgb > 0.04045, ((srgb + 0.055) / 1.055) ** 2.4, srgb / 12.92)
                sub.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
                    name=f"part{k}", baseColorFactor=[*(linear * 255).round().astype(int), 255], roughnessFactor=0.75, metallicFactor=0.0))
                _ = sub.vertex_normals  # exported only once computed; the viewer shades with them
                scene.add_geometry(sub, geom_name=f"part{k}", node_name=f"part{k}")
            scene.export(out / f"{j['id']}.glb")
            meta = {"id": j["id"], "slot": j.get("slot"), "name": j.get("name"), "asked": {"w": j["w"], "d": j["d"], "h": j["h"]}, "faces": int(len(fitted.faces)), "source": j["image"],
                    "model": f"{MODEL}/{SUBFOLDER}", "steps": args.steps, "octree": args.octree, **how, "colours": colours, "painted": painted,
                    "seconds": round(time.time() - t, 1), "peak_vram_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2) if torch else None}
            (out / f"{j['id']}.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
            done += 1
            d = meta["dims"]
            print(f"{j['id']} ({j.get('slot', '')}): {d['w']} x {d['d']} x {d['h']} m · {' '.join(colours)} · view match {painted.get('match', '-')} · {meta['seconds']} s{' · one of ' + str(twins + 1) + ' kept' if twins else ''}", flush=True)
        except Exception as e:  # one bad photo must not stop the batch
            print(f"{j['id']}: FAILED — {type(e).__name__}: {e}", file=sys.stderr, flush=True)
        # Hunyuan's mesh clean-up leaves every intermediate mesh in the temp folder (about 5 MB to
        # 50 MB each, several a product — 13 GB over one batch): clear this run's as it goes.
        for f in Path(tempfile.gettempdir()).glob("tmp*.ply"):
            try:
                if f.stat().st_mtime >= t0:
                    f.unlink()
            except OSError:
                pass
    print(f"{done}/{len(jobs)} generated in {time.time() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
