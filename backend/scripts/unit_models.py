"""The 3D models of the products the unit pages show, on R2 (owner approved, 2026-10-22), so the
room's 3D loads them from storage instead of waking the free API.

    npx tsx engine/scripts/unit-models.ts            (from the repo root: the ids → .eval/unit-models.json)
    python -m scripts.unit_models [--dry-run]       (from backend/, with the R2_* settings in .env)

Fetches each model once from IKEA with the polite client (the same URL the API proxies), slims its
textures as the API does (1024 px, services/glb_slim.py), uploads it to models/ikea/<id>.glb and
uploads the meshes generated from product photos (their web copies in backend/data/generated-web,
scripts/mesh/web.mjs) to models/gen/<id>.glb, and writes app/lib/unit-models.json (the base URL and
the ids on R2), which the light viewer reads.
Models already on R2 are skipped. Run again after `npm run data`.
"""
import argparse
import json
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from routes.models import CACHE, FURNITURE_SIDE, GENERATED_WEB, MAX_BYTES, _known, _slimmed  # noqa: E402
from sourcing.http import PoliteClient  # noqa: E402
from storage import _client, _config  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
IDS = ROOT / ".eval" / "unit-models.json"
OUT = ROOT / "app" / "lib" / "unit-models.json"
IMMUTABLE = "public, max-age=31536000, immutable"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    cfg = _config()
    if cfg is None:
        raise SystemExit("R2 is not configured (R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL)")
    if not IDS.exists():
        raise SystemExit(f"{IDS} is missing: run `npx tsx engine/scripts/unit-models.ts` first")
    s3 = _client(cfg)
    wanted = json.loads(IDS.read_text(encoding="utf-8"))
    ids: list[str] = wanted["ikea"]
    known = _known()
    before = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    on_r2: set[str] = set(before.get("ikea", []))
    gen_on_r2: set[str] = set(before.get("gen", []))
    sent = kept = failed = 0
    size = 0
    with PoliteClient(min_interval=2.0) as http:
        for item in ids:
            key = f"models/ikea/{item}.glb"
            if item in on_r2 and _exists(s3, cfg["bucket"], key):
                kept += 1
                continue
            url = known.get(item)
            path = CACHE / f"{item}.glb"
            if not path.exists():
                resp = http.get(url) if url else None
                if resp is None or len(resp.content) > MAX_BYTES or not resp.content.startswith(b"glTF"):
                    print(f"could not fetch {item}")
                    failed += 1
                    continue
                CACHE.mkdir(parents=True, exist_ok=True)
                path.write_bytes(resp.content)
            body = _slimmed(path, FURNITURE_SIDE).read_bytes()
            size += len(body)
            if not args.dry_run:
                s3.put_object(Bucket=cfg["bucket"], Key=key, Body=body, ContentType="model/gltf-binary", CacheControl=IMMUTABLE)
            on_r2.add(item)
            sent += 1
    print(f"{len(ids)} IKEA models: {sent} uploaded ({size / 1e6:.1f} MB), {kept} already on R2, {failed} could not be fetched")

    sent = kept = failed = 0
    size = 0
    for item in wanted["gen"]:
        key = f"models/gen/{item}.glb"
        path = GENERATED_WEB / f"{item}.glb"
        if not path.exists():
            print(f"no web copy of {item}: run node scripts/mesh/web.mjs")
            failed += 1
            continue
        if item in gen_on_r2 and _exists(s3, cfg["bucket"], key):
            kept += 1
            continue
        body = path.read_bytes()
        size += len(body)
        if not args.dry_run:
            s3.put_object(Bucket=cfg["bucket"], Key=key, Body=body, ContentType="model/gltf-binary", CacheControl=IMMUTABLE)
        gen_on_r2.add(item)
        sent += 1
    if not args.dry_run:
        OUT.write_text(json.dumps({"base": cfg["public_base"], "ikea": sorted(on_r2), "gen": sorted(gen_on_r2)}, indent=1) + "\n", encoding="utf-8")
    print(f"{len(wanted['gen'])} generated meshes: {sent} uploaded ({size / 1e6:.1f} MB), {kept} already on R2, {failed} without a web copy")


def _exists(s3, bucket: str, key: str) -> bool:
    try:
        s3.head_object(Bucket=bucket, Key=key)
        return True
    except Exception:
        return False


if __name__ == "__main__":
    main()
