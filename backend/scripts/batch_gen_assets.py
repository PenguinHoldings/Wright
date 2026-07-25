"""Batch pre-generation of real-product 3D assets (Phase 2, research/demo-overhaul-plan.md).

Selects a demo-ready spread of products from the scraped price snapshots
(backend/data/prices/*.json), generates each one's GLB via services.asset_gen (SAM 3D on
FAL, ~$0.02/product, cached by slug — re-runs are free), and writes the price/retailer
onto the assets.json entry so the Resolver's catalog IS the pricebook.

QC per product: the GLB must download and be non-trivial (> 40 KB — SAM 3D failures
produce splinter meshes); failures are reported, never appended to the catalog.

Run from backend/ (venv active, FAL_KEY in .env):
    python -m scripts.batch_gen_assets --limit 3      # smoke run
    python -m scripts.batch_gen_assets                # full spread (~60 products)
    python -m scripts.batch_gen_assets --dry-run      # selection only, no spend
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config import DATA_DIR  # noqa: E402
from services.asset_gen import GLB_DIR, generate_asset, ASSETS_JSON  # noqa: E402

PRICES_DIR = DATA_DIR / "prices"

# The spread the scheme compiler needs: (canonical category, [raw_category needles], count).
# Canonical names match the frontend's category vocabulary (schemes.ts roles).
SPREAD: list[tuple[str, list[str], int]] = [
    ("sofa", ["sofa", "3 seater", "2 seater", "l-shape"], 6),
    ("chair", ["armchair"], 5),
    ("table", ["coffee table"], 4),
    ("table", ["side table", "stockholm 2025 side"], 3),
    ("nightstand", ["bedside"], 2),
    ("dining_table", ["dining table"], 4),
    ("dining_chair", ["dining chair"], 3),
    ("bed", ["bed frame"], 4),
    ("nightstand", ["bedside", "night stand", "nightstand"], 3),
    ("wardrobe", ["wardrobe"], 4),
    ("rug", ["rug"], 5),
    ("floor_lamps", ["floor lamp"], 4),
    ("lamp", ["table lamp"], 3),
    ("shelf", ["bookcase", "shelving"], 3),
    ("console", ["sideboard", "tv bench", "tv unit", "console"], 4),
    ("stool", ["stool", "bar chair"], 3),
    ("mirror", ["mirror"], 2),
    ("desk", ["desk"], 2),
]


def load_rows() -> list[dict]:
    rows: list[dict] = []
    for f in sorted(PRICES_DIR.glob("*.json")):
        snap = json.loads(f.read_text(encoding="utf-8"))
        rows.extend(snap.get("rows", []))
    return rows


# Accessories and non-furniture that share a raw_category with the real thing.
TITLE_BLACKLIST = (
    "cover for", " mat,", " mat ", "door mat", "kitchen mat", "outdoor", "trundle",
    "ext bed", "folding chair", "mattress", "legs", "underframe", "bench,",
    # sets & accessories whose photo isn't one placeable object
    "and footstool", "and 2 chairs", "and 4 chairs", "add-on", "sheet", "pouffe",
    "cab/mirror", "portable", "brummig",
)


def usable(r: dict) -> bool:
    if not (r.get("image") and r.get("title") and (r.get("price_egp") or 0) > 0):
        return False
    t = f" {r['title'].lower()} "
    return not any(b in t for b in TITLE_BLACKLIST)


def select_products(rows: list[dict], limit: int | None) -> list[tuple[str, dict]]:
    """Pick the spread: per (category, needles) bucket, cheapest-first distinct titles —
    cheap picks keep the demo BOM inside a believable Cairo budget, and price sorting is
    deterministic across runs."""
    picked: list[tuple[str, dict]] = []
    seen_titles: set[str] = set()
    for canonical, needles, count in SPREAD:
        pool = [
            r for r in rows
            if usable(r) and any(n in (r.get("raw_category") or "").lower() for n in needles)
        ]
        pool.sort(key=lambda r: r["price_egp"])
        # skip the absolute cheapest tier (often covers/parts) — start at the 25th percentile
        start = len(pool) // 4
        for r in pool[start:]:
            if count <= 0:
                break
            t = r["title"].strip().lower()
            if t in seen_titles:
                continue
            seen_titles.add(t)
            picked.append((canonical, r))
            count -= 1
    if limit is not None:
        picked = picked[:limit]
    return picked


def qc_glb(entry: dict) -> str | None:
    """Return a failure reason, or None when the asset passes."""
    glb = GLB_DIR / entry["glb_url"].split("/")[-1]
    if not glb.exists():
        return "glb file missing"
    if glb.stat().st_size < 40_000:
        return f"glb suspiciously small ({glb.stat().st_size} B) — likely a failed reconstruction"
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=None, help="max products to generate")
    ap.add_argument("--dry-run", action="store_true", help="print the selection, no generation")
    args = ap.parse_args()

    rows = load_rows()
    picks = select_products(rows, args.limit)
    print(f"selected {len(picks)} products from {len(rows)} rows")
    for cat, r in picks:
        print(f"  [{cat:13s}] EGP {r['price_egp']:>9,.0f}  {r['retailer']:16s} {r['title'][:60]}")
    if args.dry_run:
        return

    ok, cached, failed = 0, 0, []
    spent = 0.0
    for i, (cat, r) in enumerate(picks, 1):
        title = r["title"].strip()
        print(f"[{i}/{len(picks)}] {title[:60]}", flush=True)
        try:
            res = generate_asset(image_url=r["image"], name=title, category=cat)
            entry = res["asset"]
            reason = qc_glb(entry)
            if reason:
                # pull the failed entry back out of the catalog
                assets = json.loads(ASSETS_JSON.read_text(encoding="utf-8"))
                assets = [a for a in assets if a["key"] != entry["key"]]
                ASSETS_JSON.write_text(json.dumps(assets, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
                failed.append((title, reason))
                print(f"    QC FAIL: {reason}")
                continue
            # graft commerce fields onto the catalog entry — the catalog IS the pricebook
            assets = json.loads(ASSETS_JSON.read_text(encoding="utf-8"))
            for a in assets:
                if a["key"] == entry["key"]:
                    a["price_egp"] = r["price_egp"]
                    a["retailer"] = r.get("retailer_name") or r.get("retailer")
                    a["product_url"] = r.get("url")
            ASSETS_JSON.write_text(json.dumps(assets, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            spent += res["cost_usd"]
            cached += 1 if res["cached"] else 0
            ok += 1
            print(f"    ok{' (cached)' if res['cached'] else ''} -> {entry['key']}")
        except Exception as e:  # noqa: BLE001 — batch must survive individual failures
            failed.append((title, str(e)[:160]))
            print(f"    FAIL: {str(e)[:160]}")
        time.sleep(0.5)

    print(f"\ndone: {ok} ok ({cached} cached), {len(failed)} failed, ~${spent:.2f} spent")
    for t, why in failed:
        print(f"  failed: {t[:60]} — {why}")


if __name__ == "__main__":
    main()
