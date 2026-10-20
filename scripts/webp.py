"""WebP copies of what the 3D loads from app/public: textures, window backplates, wall art.

The JPEGs stay (they are what the texture scripts write and what the flat pages show); the viewer
loads the .webp beside each (app/viewer/materials.ts). Run after adding or changing a texture:
    backend/.venv/Scripts/python scripts/webp.py [--force]
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "app" / "public"
FORCE = "--force" in sys.argv
# Normal maps band when squeezed hard; colour and roughness take more.
QUALITY = {"nor": 90, "diff": 80, "rough": 78}

before = after = n = 0
for folder in ("textures", "backplates", "art"):
    for src in sorted((ROOT / folder).rglob("*.jpg")):
        out = src.with_suffix(".webp")
        if FORCE or not out.exists() or out.stat().st_mtime < src.stat().st_mtime:
            im = Image.open(src)
            # Roughness varies slowly and a view through a window is never in focus: both take half the pixels.
            side = 512 if src.stem == "rough" else 1280 if folder == "backplates" else 0
            if side and max(im.size) > side:
                im = im.resize((round(im.width * side / max(im.size)), round(im.height * side / max(im.size))), Image.LANCZOS)
            im.save(out, "WEBP", quality=QUALITY.get(src.stem, 80), method=6)
        before += src.stat().st_size
        after += out.stat().st_size
        n += 1
print(f"{n} images: {before / 1e6:.1f} MB as JPEG, {after / 1e6:.1f} MB as WebP")
