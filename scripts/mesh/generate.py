"""Generate a 3D model of a real product from its photograph (image-to-3D, on the owner's GPU).

    C:/Users/omarl/wright-3d/.venv/Scripts/python scripts/mesh/generate.py jobs.json --out backend/data/library

`jobs.json` is a list of {id, image (URL or path), w, d, h (metres), slot}. For each: fetch the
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
import time
import urllib.request
from pathlib import Path

import numpy as np

MODEL = "tencent/Hunyuan3D-2mini"
SUBFOLDER = "hunyuan3d-dit-v2-mini"
FACES = 40_000


def load_image(src: str):
    from PIL import Image
    if src.startswith("http"):
        req = urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0 (Wright asset build)"})
        with urllib.request.urlopen(req, timeout=60) as r:
            return Image.open(io.BytesIO(r.read())).convert("RGBA")
    return Image.open(src).convert("RGBA")


def squared(mesh, w: float, d: float, h: float, slot: str):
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
    # The product's longer plan side lies along x when it is wider than deep.
    if (ext[0] >= ext[2]) != (w >= d):
        v = v[:, [2, 1, 0]] * np.array([1, 1, -1])
        ext = np.ptp(v, axis=0)
    # Back to the back (-z): seats and case goods are taller, and heavier up high, at the back.
    top = v[:, 1] > np.percentile(v[:, 1], 80)
    if slot in {"sofa", "armchair", "lounge_chair", "dining_chair", "bed"} and top.sum() > 50 and v[top, 2].mean() > 0:
        v = v * np.array([-1, 1, -1])
    v = v / ext * np.array([w, h, d])
    v[:, 1] -= v[:, 1].min()
    v[:, [0, 2]] -= (v[:, [0, 2]].max(axis=0) + v[:, [0, 2]].min(axis=0)) / 2
    out = trimesh.Trimesh(vertices=v, faces=mesh.faces, process=False)
    out.fix_normals()
    return out, {"yaw": float(best), "raw_extent": [float(x) for x in ext]}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("jobs")
    ap.add_argument("--out", required=True)
    ap.add_argument("--steps", type=int, default=30)
    ap.add_argument("--octree", type=int, default=256)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--keep", help="folder for the cut-out photos and raw meshes, to look at")
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    jobs = json.loads(Path(args.jobs).read_text(encoding="utf-8"))
    jobs = [j for j in jobs if args.force or not (out / f"{j['id']}.glb").exists()]
    if args.limit:
        jobs = jobs[: args.limit]
    if not jobs:
        print("nothing to do")
        return 0

    import torch
    import trimesh
    from hy3dgen.rembg import BackgroundRemover
    from hy3dgen.shapegen import FaceReducer, FloaterRemover, DegenerateFaceRemover, Hunyuan3DDiTFlowMatchingPipeline

    t0 = time.time()
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(MODEL, subfolder=SUBFOLDER, use_safetensors=True, variant="fp16", device="cuda")
    cut = BackgroundRemover()
    print(f"model ready in {time.time() - t0:.0f} s · {torch.cuda.get_device_name(0)}", flush=True)
    keep = Path(args.keep) if args.keep else None
    if keep:
        keep.mkdir(parents=True, exist_ok=True)

    done = 0
    for j in jobs:
        t = time.time()
        try:
            image = load_image(j["image"])
            # A product photo on a studio background: cut the product out (photos already cut out keep their alpha).
            if np.asarray(image)[..., 3].min() > 250:
                image = cut(image.convert("RGB"))
            if keep:
                image.save(keep / f"{j['id']}.png")
            torch.cuda.reset_peak_memory_stats()
            mesh = pipe(image=image, num_inference_steps=args.steps, octree_resolution=args.octree, num_chunks=20000,
                        generator=torch.manual_seed(12345), output_type="trimesh")[0]
            mesh = FloaterRemover()(mesh)
            mesh = DegenerateFaceRemover()(mesh)
            mesh = FaceReducer()(mesh, max_facenum=FACES)
            if keep:
                mesh.export(keep / f"{j['id']}-raw.glb")
            fitted, how = squared(mesh, j["w"], j["d"], j["h"], j.get("slot", ""))
            fitted.visual = trimesh.visual.ColorVisuals(fitted, vertex_colors=np.tile([200, 200, 200, 255], (len(fitted.vertices), 1)))
            fitted.export(out / f"{j['id']}.glb")
            meta = {"id": j["id"], "dims": {"w": j["w"], "d": j["d"], "h": j["h"]}, "faces": int(len(fitted.faces)), "source": j["image"],
                    "model": f"{MODEL}/{SUBFOLDER}", "steps": args.steps, "octree": args.octree, **how,
                    "seconds": round(time.time() - t, 1), "peak_vram_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2)}
            (out / f"{j['id']}.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
            done += 1
            print(f"{j['id']}: {meta['faces']} faces · {meta['seconds']} s · peak {meta['peak_vram_gb']} GB", flush=True)
        except Exception as e:  # one bad photo must not stop the batch
            print(f"{j['id']}: FAILED — {type(e).__name__}: {e}", file=sys.stderr, flush=True)
    print(f"{done}/{len(jobs)} generated in {time.time() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
