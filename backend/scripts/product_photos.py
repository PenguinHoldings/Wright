"""WebP copies of the product photos whose stores don't resize them (Shabana, Cleopatra — WordPress;
Carrefour), on R2 (owner approved, 2026-10-21). IKEA, Ariika (Shopify) and B.TECH resize on their own CDNs.

    python -m scripts.product_photos [--dry-run]      (from backend/, with the R2_* settings in .env)

Reads every photo URL the catalog and finishes use (data/*.json), fetches each once with the polite
client, writes WebP at 256 and 640 px wide (never upscaled), uploads them to products/<hash>-<w>.webp,
and writes app/lib/product-photos.json (store URL → R2 URLs), which `photo()` in
app/components/unit/ui.tsx reads. Copies already on R2 are skipped. Run again after `npm run data`.
"""
import argparse
import hashlib
import io
import json
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from PIL import Image  # noqa: E402

from sourcing.http import PoliteClient  # noqa: E402
from storage import _client, _config  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
HOSTS = ("www.shabanastores.com", "www.cleopatraceramics.store", "cdn.mafrservices.com")
WIDTHS = (256, 640)
CACHE = "public, max-age=31536000, immutable"
OUT = ROOT / "app" / "lib" / "product-photos.json"
BROWSER = {"User-Agent": "Mozilla/5.0 (compatible; WrightPriceCheck/1.0; +https://wright-web.onrender.com)", "Accept": "image/*"}


def photo_urls() -> list[str]:
    urls: set[str] = set()
    for name in ("catalog.json", "open.json", "finishes.json"):
        d = json.loads((ROOT / "data" / name).read_text(encoding="utf-8"))
        for e in d.get("entries") or d.get("products") or []:
            u = e.get("image")
            if u and u.split("/")[2] in HOSTS:
                urls.add(u)
    return sorted(urls)


def webp(data: bytes, width: int) -> bytes:
    im = Image.open(io.BytesIO(data))
    im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=78, method=6)
    return buf.getvalue()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    cfg = _config()
    if cfg is None:
        raise SystemExit("R2 is not configured (R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL)")
    s3 = _client(cfg)
    base = cfg["public_base"]
    mapping = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    urls = photo_urls()
    sent = kept = failed = 0
    with PoliteClient(min_interval=2.0) as http:
        for url in urls:
            h = hashlib.sha1(url.encode()).hexdigest()[:16]
            keys = {w: f"products/{h}-{w}.webp" for w in WIDTHS}
            if url in mapping and all(_exists(s3, cfg["bucket"], k) for k in keys.values()):
                kept += 1
                continue
            resp = http.get(url, headers=BROWSER)
            if resp is None or not resp.headers.get("content-type", "").startswith("image/"):
                print(f"could not fetch {url}")
                failed += 1
                continue
            for w, key in keys.items():
                body = webp(resp.content, w)
                if not args.dry_run:
                    s3.put_object(Bucket=cfg["bucket"], Key=key, Body=body, ContentType="image/webp", CacheControl=CACHE)
            mapping[url] = {str(w): f"{base}/{k}" for w, k in keys.items()}
            sent += 1
    if not args.dry_run:
        OUT.write_text(json.dumps(dict(sorted(mapping.items())), indent=1) + "\n", encoding="utf-8")
    print(f"{len(urls)} photos: {sent} uploaded, {kept} already on R2, {failed} could not be fetched")


def _exists(s3, bucket: str, key: str) -> bool:
    try:
        s3.head_object(Bucket=bucket, Key=key)
        return True
    except Exception:
        return False


if __name__ == "__main__":
    main()
