"""
Wright — Manual-Mask-to-3D Pipeline Test
Converts an image + a pre-made mask into a production GLB asset.

Pipeline:
  1. Upload local image + mask to fal storage (if not already URLs)
  2. SAM 3D Objects — image + mask → GLB               ($0.020)

Install:
  pip install fal-client requests Pillow

Usage:
  python click_3d.py --image room.jpg --mask room_mask.png
  python click_3d.py --image https://example.com/room.jpg --mask https://example.com/mask.png
"""

import os
import sys
import time
import argparse
import requests
from pathlib import Path
import dotenv

from dotenv import load_dotenv

load_dotenv()

try:
    import fal_client
except ImportError:
    sys.exit("Missing dependency. Run: pip install fal-client")

try:
    from PIL import Image
except ImportError:
    sys.exit("Missing dependency. Run: pip install Pillow")


DEMO_IMAGE_URL = "C:/Users/omarl/OneDrive/Pictures/Screenshots/test.png"


def log(msg, level="info"):
    prefix = {"info": "->", "ok": "OK", "err": "ERR", "cost": "$"}.get(level, "·")
    print(f"  [{prefix}]  {msg}")


def upload_if_local(image_path: str) -> tuple:
    if image_path.startswith("http://") or image_path.startswith("https://"):
        log(f"Fetching image dimensions from URL...")
        resp = requests.get(image_path, stream=True, timeout=15)
        resp.raise_for_status()
        tmp = Path("/tmp/wright_input.jpg")
        tmp.write_bytes(resp.content)
        img = Image.open(tmp)
        w, h = img.size
        log(f"Image: {w}x{h}px (URL, no upload needed)", "ok")
        return image_path, w, h

    path = Path(image_path)
    if not path.exists():
        sys.exit(f"File not found: {image_path}")

    img = Image.open(path)
    w, h = img.size
    log(f"Image: {w}x{h}px -- uploading to fal storage...")
    url = fal_client.upload_file(str(path))
    log(f"Uploaded: {url}", "ok")
    return url, w, h


def run_3d_reconstruction(image_url: str, mask_url: str) -> dict:
    log("SAM 3D Objects -- reconstructing geometry...")
    t0 = time.time()

    result = fal_client.subscribe(
        "fal-ai/sam-3/3d-objects",
        arguments={
            "image_url": image_url,
            "mask_urls": [mask_url],
            "export_textured_glb": True,
        },
    )

    elapsed = time.time() - t0
    log(f"Reconstruction done in {elapsed:.1f}s", "ok")
    log("Cost: ~$0.020", "cost")

    glb_url = None
    if isinstance(result, dict):
        model_glb = result.get("model_glb")
        if isinstance(model_glb, dict):
            glb_url = model_glb.get("url")
        elif isinstance(model_glb, str):
            glb_url = model_glb

        if not glb_url:
            individual = result.get("individual_glbs") or []
            if individual and isinstance(individual[0], dict):
                glb_url = individual[0].get("url")

    if not glb_url:
        print("\n  [debug] Raw 3D response:")
        import json
        print(json.dumps(result, indent=2, default=str)[:2000])
        sys.exit("Could not find GLB URL in 3D response.")

    result["_glb_url"] = glb_url
    return result


def download_glb(glb_url: str, out_path: str):
    log(f"Downloading GLB to {out_path}...")
    resp = requests.get(glb_url, timeout=60)
    resp.raise_for_status()
    Path(out_path).write_bytes(resp.content)
    size_kb = len(resp.content) / 1024
    log(f"Saved {size_kb:.0f} KB -> {out_path}", "ok")


def main():
    parser = argparse.ArgumentParser(description="Wright manual-mask-to-3D pipeline")
    parser.add_argument("--image", default=DEMO_IMAGE_URL, help="Local file path or image URL")
    parser.add_argument("--mask", required=True, help="Local file path or URL of mask image (white = object, black = background)")
    parser.add_argument("--out", default="output.glb", help="Output GLB filename")
    args = parser.parse_args()

    api_key = os.environ.get("FAL_KEY")
    if not api_key:
        sys.exit("FAL_KEY environment variable not set.\nRun: export FAL_KEY=your_key_here")

    os.environ["FAL_KEY"] = api_key

    print("\n  Wright - Manual-Mask-to-3D Pipeline")
    print("  " + "-" * 36)

    image_url, _, _ = upload_if_local(args.image)
    mask_url, _, _ = upload_if_local(args.mask)

    t_total = time.time()

    result = run_3d_reconstruction(image_url, mask_url)
    glb_url = result["_glb_url"]
    download_glb(glb_url, args.out)

    total_elapsed = time.time() - t_total
    print(f"\n  Done in {total_elapsed:.1f}s  |  Total cost: ~$0.020")
    print(f"  GLB saved to: {args.out}")
    print(f"  Preview at:   https://gltf-viewer.donmccurdy.com/\n")


if __name__ == "__main__":
    main()