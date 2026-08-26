"""Upload the frontend's GLB assets + textures to Cloudflare R2 so the app serves them from
the CDN (VITE_ASSET_BASE_URL) instead of shipping them in the repo/build.

Keys mirror the app's URLs: frontend/public/assets/x.glb -> assets/x.glb, and
frontend/public/textures/<dir>/f.jpg -> textures/<dir>/f.jpg. Resumable: objects that already
exist (same size) are skipped, so a re-run after an interruption is cheap.

Run:  backend/.venv/Scripts/python.exe scripts/upload_assets_r2.py
Reads R2_* from backend/.env.
"""
import mimetypes
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "backend" / ".env")

import boto3  # noqa: E402
from botocore.config import Config  # noqa: E402

BUCKET = os.environ["R2_BUCKET"]
PUBLIC = os.environ.get("R2_PUBLIC_BASE_URL", "").rstrip("/")
PUBLIC_DIR = ROOT / "frontend" / "public"

client = boto3.client(
    "s3",
    endpoint_url=os.environ["R2_ENDPOINT"],
    aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
    aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    region_name="auto",
    config=Config(signature_version="s3v4"),
)


def _content_type(path: Path) -> str:
    if path.suffix.lower() == ".glb":
        return "model/gltf-binary"
    if path.suffix.lower() == ".ktx2":
        return "image/ktx2"
    return mimetypes.guess_type(str(path))[0] or "application/octet-stream"


def _exists_same_size(key: str, size: int) -> bool:
    try:
        head = client.head_object(Bucket=BUCKET, Key=key)
        return head["ContentLength"] == size
    except Exception:
        return False


def _iter_targets():
    # Prefer the Draco-compressed build (frontend/.asset-build, produced by
    # `npm run optimize:assets`); fall back to the raw GLBs if it's not there.
    build = ROOT / "frontend" / ".asset-build"
    glb_dir = build if any(build.glob("*.glb")) else (PUBLIC_DIR / "assets")
    for glb in sorted(glb_dir.glob("*.glb")):
        yield glb, f"assets/{glb.name}"
    tex = PUBLIC_DIR / "textures"
    for f in sorted(tex.rglob("*")):
        if f.is_file() and f.suffix.lower() != ".md":
            yield f, f"textures/{f.relative_to(tex).as_posix()}"


def main() -> None:
    targets = list(_iter_targets())
    total = len(targets)
    uploaded = skipped = 0
    sent_bytes = 0
    for i, (path, key) in enumerate(targets, 1):
        size = path.stat().st_size
        if _exists_same_size(key, size):
            skipped += 1
            continue
        client.put_object(
            Bucket=BUCKET,
            Key=key,
            Body=path.read_bytes(),
            ContentType=_content_type(path),
            CacheControl="public, max-age=31536000, immutable",
        )
        uploaded += 1
        sent_bytes += size
        print(f"[{i}/{total}] {key}  ({size/1024/1024:.1f} MB)", flush=True)

    print(
        f"\nDone. uploaded {uploaded}, skipped {skipped} (already there), "
        f"{sent_bytes/1024/1024:.0f} MB sent."
    )
    if PUBLIC:
        print(f"Set VITE_ASSET_BASE_URL={PUBLIC}  (e.g. a sample: {PUBLIC}/assets/{targets[0][0].name if targets else 'x.glb'})")


if __name__ == "__main__":
    sys.exit(main())
