"""Upload the frontend's GLB assets + textures to Cloudflare R2 so the app serves them from
the CDN (VITE_ASSET_BASE_URL) instead of shipping them in the repo/build.

Keys mirror the app's URLs: frontend/public/assets/x.glb -> assets/x.glb, and
frontend/public/textures/<dir>/f.jpg -> textures/<dir>/f.jpg. Resumable: objects that already
exist (same size) are skipped, so a re-run after an interruption is cheap.

Run:  backend/.venv/Scripts/python.exe scripts/upload_assets_r2.py [--prune] [--yes]

PRUNING. Uploads are additive: this script has only ever added or skipped, never deleted. So
every catalogue rebuild left its predecessor behind, and by the time the generated meshes were
retired for real IKEA products, 206 dead objects — 61% of the asset store — were still being
paid for and served. `--prune` lists objects under assets/ that the current catalogue does not
reference, and deletes them with `--yes`.

Two things are deliberately never pruned: textures/, which is referenced by code rather than
by the catalogue and so cannot be checked this way, and anything when the catalogue itself
failed to load. Deleting on the strength of an empty reference set would empty the bucket.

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
    # rglob, not glob: assets live in subdirectories now (assets/ikea/*.glb for the
    # manufacturer-published models), and a flat glob silently uploaded none of them.
    for glb in sorted(glb_dir.rglob("*.glb")):
        yield glb, f"assets/{glb.relative_to(glb_dir).as_posix()}"
    tex = PUBLIC_DIR / "textures"
    for f in sorted(tex.rglob("*")):
        if f.is_file() and f.suffix.lower() != ".md":
            yield f, f"textures/{f.relative_to(tex).as_posix()}"


def _catalog_keys() -> set[str]:
    """Object keys the catalogue actually points at, e.g. assets/ikea/00570241.glb."""
    import json
    cat = json.loads((ROOT / "backend" / "data" / "assets.json").read_text(encoding="utf-8"))
    keys = {a["glb_url"].lstrip("/") for a in cat if a.get("glb_url")}
    if not keys:
        raise SystemExit("catalogue has no glb_url entries — refusing to prune against it")
    return keys


def _all_objects() -> dict[str, int]:
    out, token = {}, None
    while True:
        r = client.list_objects_v2(Bucket=BUCKET, ContinuationToken=token) if token else client.list_objects_v2(Bucket=BUCKET)
        for o in r.get("Contents", []):
            out[o["Key"]] = o["Size"]
        if not r.get("IsTruncated"):
            break
        token = r["NextContinuationToken"]
    return out


def prune(confirm: bool) -> None:
    used = _catalog_keys()
    objects = _all_objects()
    # textures/ is referenced from code, not the catalogue; it cannot be checked here.
    dead = {k: v for k, v in objects.items() if k.startswith("assets/") and k not in used}
    missing = sorted(used - set(objects))
    print(f"catalogue references {len(used)} GLBs; {len(missing)} of them are NOT on R2")
    for k in missing[:10]:
        print(f"  MISSING  {k}")
    print("")
    print(f"{len(dead)} dead objects under assets/  ({sum(dead.values())/1e6:.0f} MB)")
    for k in sorted(dead)[:10]:
        print(f"  dead  {k}")
    if len(dead) > 10:
        print(f"  ... and {len(dead)-10} more")
    if not confirm:
        print("")
        print("dry run — pass --yes to delete")
        return
    keys = sorted(dead)
    for i in range(0, len(keys), 1000):
        client.delete_objects(Bucket=BUCKET, Delete={"Objects": [{"Key": k} for k in keys[i:i+1000]]})
    print("")
    print(f"deleted {len(keys)} objects, freed {sum(dead.values())/1e6:.0f} MB")


def main() -> None:
    if "--prune" in sys.argv:
        prune("--yes" in sys.argv)
        return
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
