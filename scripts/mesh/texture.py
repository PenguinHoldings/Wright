"""Texture the generated models with the model's own paint stage (Hunyuan3D-Paint 2.0).

    C:/Users/omarl/wright-3d/.venv/Scripts/python scripts/mesh/texture.py jobs.json --keep C:/Users/omarl/wright-3d/keep --out backend/data/generated

For each job whose raw mesh and cut-out photo were kept by generate.py: the photo's lighting is
removed, the model paints the mesh from six views consistent with that photo, and the views are baked
into one texture. Then the same fitting as generate.py (one product, squared to the axes, real size,
on the floor), and a GLB with the texture as JPEG — small enough for a phone.

This replaces paint.py's flat colours-by-projection where it runs: real surfaces (grain, weave, two
materials meeting where they really meet) instead of one colour per part.

Memory: the two diffusion models are moved to the GPU only while they run (`enable_model_cpu_offload`),
which is what lets this fit an 8 GB card. The rasterizer is the CPU-only build (see HANDOFF).
"""
from __future__ import annotations

import argparse
import io
import json
import struct
import sys
import time
from pathlib import Path

import numpy as np

from generate import FACES, load_image, one_product, squared
from paint import only_this


def with_jpeg(glb: bytes, quality: int = 86, size: int = 1024) -> bytes:
    """A GLB with its embedded images re-encoded as JPEG at most `size` px: a 2K PNG is megabytes."""
    from PIL import Image
    n = struct.unpack("<I", glb[12:16])[0]
    gltf = json.loads(glb[20:20 + n])
    blob = bytearray(glb[20 + n + 8:])
    views = gltf.get("bufferViews", [])
    # Rebuild the binary chunk view by view, swapping image views for their JPEG.
    image_views = {im["bufferView"]: im for im in gltf.get("images", []) if "bufferView" in im}
    out = bytearray()
    for i, view in enumerate(views):
        data = bytes(blob[view.get("byteOffset", 0): view.get("byteOffset", 0) + view["byteLength"]])
        if i in image_views:
            im = Image.open(io.BytesIO(data)).convert("RGB")
            im.thumbnail((size, size))
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=quality, optimize=True)
            data = buf.getvalue()
            image_views[i]["mimeType"] = "image/jpeg"
        view["byteOffset"] = len(out)
        view["byteLength"] = len(data)
        out += data + b"\x00" * ((4 - len(data) % 4) % 4)
    gltf["buffers"] = [{"byteLength": len(out)}]
    body = json.dumps(gltf, separators=(",", ":")).encode()
    body += b" " * ((4 - len(body) % 4) % 4)
    total = 12 + 8 + len(body) + 8 + len(out)
    return b"glTF" + struct.pack("<II", 2, total) + struct.pack("<I", len(body)) + b"JSON" + body + struct.pack("<I", len(out)) + b"BIN\x00" + bytes(out)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("jobs")
    ap.add_argument("--keep", required=True, help="generate.py's keep folder: <id>-raw.glb and <id>.png")
    ap.add_argument("--out", required=True)
    ap.add_argument("--ids", default="")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--trace", action="store_true", help="print the traceback of a failure")
    ap.add_argument("--refit", action="store_true", help="stand the textured models again after a change to the fitting (no GPU)")
    ap.add_argument("--subfolder", default="hunyuan3d-paint-v2-0")
    args = ap.parse_args()

    keep, out = Path(args.keep), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    only = {x for x in args.ids.split(",") if x}
    jobs = [j for j in json.loads(Path(args.jobs).read_text(encoding="utf-8"))
            if (keep / f"{j['id']}-raw.glb").exists() and (keep / f"{j['id']}.png").exists() and (not only or j["id"] in only)]
    done = lambda j: (out / f"{j['id']}.json").exists() and json.loads((out / f"{j['id']}.json").read_text(encoding="utf-8")).get("textured")
    if args.refit:
        # The fitting changed, the painting didn't: stand each textured model again, no GPU.
        import trimesh
        n = 0
        for j in jobs:
            path, meta_path = out / f"{j['id']}.glb", out / f"{j['id']}.json"
            if not done(j) or not path.exists():
                continue
            mesh = trimesh.load(path, force="mesh")
            fitted, how = squared(trimesh.Trimesh(np.asarray(mesh.vertices), np.asarray(mesh.faces), process=False),
                                  j["w"], j["d"], j["h"], j.get("slot", ""), bool(j.get("exact")))
            mesh.vertices = fitted.vertices
            _ = mesh.vertex_normals
            path.write_bytes(with_jpeg(mesh.export(file_type="glb")))
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            was = meta.get("dims")
            meta.update({"dims": how["dims"], "yaw": how["yaw"]})
            meta_path.write_text(json.dumps(meta, indent=1), encoding="utf-8")
            n += 1
            if was != how["dims"]:
                print(f"{j['id']} ({j.get('slot', '')}): {was} -> {how['dims']}", flush=True)
        print(f"{n} refitted")
        return 0
    jobs = [j for j in jobs if args.force or not done(j)]
    if args.limit:
        jobs = jobs[: args.limit]
    if not jobs:
        print("nothing to do")
        return 0

    import torch
    import trimesh
    from hy3dgen.shapegen import FaceReducer
    from hy3dgen.texgen import Hunyuan3DPaintPipeline

    t0 = time.time()
    pipe = Hunyuan3DPaintPipeline.from_pretrained("tencent/Hunyuan3D-2", subfolder=args.subfolder)
    pipe.enable_model_cpu_offload()
    print(f"paint model ready in {time.time() - t0:.0f} s", flush=True)

    ok = 0
    for j in jobs:
        t = time.time()
        try:
            raw = trimesh.load(keep / f"{j['id']}-raw.glb", force="mesh")
            mesh, twins, others = one_product(raw)
            mesh = FaceReducer()(mesh, max_facenum=FACES)
            photo = load_image(str(keep / f"{j['id']}.png"))
            if twins:
                # The photo shows more than the one product kept: the paint stage must see only this one.
                photo = only_this(np.asarray(mesh.vertices), others, photo)
            torch.cuda.reset_peak_memory_stats()
            painted = pipe(mesh, image=photo)
            # Fit the painted mesh exactly as the plain one is fitted: same vertices in, same order out.
            fitted, how = squared(trimesh.Trimesh(np.asarray(painted.vertices), np.asarray(painted.faces), process=False),
                                  j["w"], j["d"], j["h"], j.get("slot", ""), bool(j.get("exact")))
            painted.vertices = fitted.vertices
            _ = painted.vertex_normals
            glb = with_jpeg(painted.export(file_type="glb"))
            (out / f"{j['id']}.glb").write_bytes(glb)
            meta = {"id": j["id"], "slot": j.get("slot"), "name": j.get("name"), "asked": {"w": j["w"], "d": j["d"], "h": j["h"]}, "faces": int(len(painted.faces)), "source": j["image"],
                    "model": "tencent/Hunyuan3D-2mini shape + Hunyuan3D-Paint 2.0", **how, "twins_removed": twins, "textured": True,
                    "kb": round(len(glb) / 1024), "seconds": round(time.time() - t, 1), "peak_vram_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2)}
            (out / f"{j['id']}.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
            ok += 1
            d = meta["dims"]
            print(f"{j['id']} ({j.get('slot', '')}): {d['w']} x {d['d']} x {d['h']} m · {meta['kb']} KB · {meta['seconds']} s · peak {meta['peak_vram_gb']} GB", flush=True)
        except Exception as e:  # one bad piece must not stop the batch
            print(f"{j['id']}: FAILED — {type(e).__name__}: {e}", file=sys.stderr, flush=True)
            if args.trace:
                import traceback
                traceback.print_exc()
            if "out of memory" in str(e).lower():
                torch.cuda.empty_cache()
    print(f"{ok}/{len(jobs)} textured in {time.time() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
