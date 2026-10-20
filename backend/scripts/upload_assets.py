"""Upload the 3D's textures, art and backplates to R2 — where they live (never in git).

    python -m scripts.upload_assets [--dry-run]      (from backend/, with the R2_* settings in .env)

Copies the WebP files of app/public/{textures,art,backplates}/** (what the app loads) to the same paths in the bucket, so the app finds
them at NEXT_PUBLIC_TEXTURE_BASE_URL (= R2_PUBLIC_BASE_URL). Files already there at the same
size are skipped; browsers may keep them a month (their names never change for new content).
"""
import argparse
import mimetypes
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from storage import _client, _config  # noqa: E402

PUBLIC = Path(__file__).resolve().parents[2] / "app" / "public"
DIRS = ("textures", "art", "backplates")
TYPES = {".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}
CACHE = "public, max-age=2592000, stale-while-revalidate=86400"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="list what would be uploaded, upload nothing")
    ap.add_argument("--all", action="store_true", help="the JPEG/PNG originals too (the app loads only the WebP copies)")
    args = ap.parse_args()
    cfg = _config()
    if cfg is None:
        raise SystemExit("R2 is not configured: set R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL")
    s3 = _client(cfg)
    files = sorted(p for d in DIRS for p in (PUBLIC / d).rglob("*") if p.is_file() and (p.suffix.lower() == ".webp" or (args.all and p.suffix.lower() in TYPES)))
    sent = skipped = size = 0
    for p in files:
        key = p.relative_to(PUBLIC).as_posix()
        try:
            if s3.head_object(Bucket=cfg["bucket"], Key=key)["ContentLength"] == p.stat().st_size:
                skipped += 1
                continue
        except s3.exceptions.ClientError:
            pass
        size += p.stat().st_size
        sent += 1
        if args.dry_run:
            print(f"would upload {key}")
            continue
        s3.upload_file(str(p), cfg["bucket"], key, ExtraArgs={"ContentType": TYPES.get(p.suffix.lower()) or mimetypes.guess_type(p.name)[0], "CacheControl": CACHE})
        print(f"uploaded {key}")
    verb = "would upload" if args.dry_run else "uploaded"
    print(f"{verb} {sent} files ({size / 1048576:.1f} MB), {skipped} already there · base: {cfg['public_base']}")


if __name__ == "__main__":
    main()
