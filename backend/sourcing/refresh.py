"""Refresh CLI — run scrapes and write price snapshots.

    python -m sourcing.refresh                    # all enabled retailers
    python -m sourcing.refresh --retailer ariika  # one retailer
    python -m sourcing.refresh --limit 20         # smoke run: cap rows per retailer

Snapshots land in `data/prices/<retailer>.json` — full-replace on success, untouched on
a scrape that yields zero rows (an upstream layout change must not wipe the last good
snapshot). Schedule with Task Scheduler/cron (weekly is plenty; EGP building-material
prices move on weeks, not hours). The FastAPI app never triggers this — it only reads.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

# Runs as `python -m sourcing.refresh` from backend/ — same import root as the app.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config import DATA_DIR  # noqa: E402
from sourcing.adapters import ADAPTERS  # noqa: E402
from sourcing.http import PoliteClient  # noqa: E402

log = logging.getLogger("wright.sourcing.refresh")

PRICES_DIR = DATA_DIR / "prices"


def load_retailers() -> list[dict]:
    path = DATA_DIR / "retailers.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def refresh_retailer(config: dict, http: PoliteClient, limit: int | None = None) -> int:
    """Scrape one retailer and write its snapshot. Returns the row count (0 = kept old)."""
    fetch = ADAPTERS[config["adapter"]]
    rows = []
    for row in fetch(config, http):
        rows.append(row.to_dict())
        if limit is not None and len(rows) >= limit:
            break
    if not rows:
        log.warning("%s: scrape yielded 0 rows — keeping the previous snapshot", config["id"])
        return 0
    PRICES_DIR.mkdir(parents=True, exist_ok=True)
    snapshot = {
        "retailer": config["id"],
        "retailer_name": config.get("name", config["id"]),
        "scraped_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "row_count": len(rows),
        "rows": rows,
    }
    out = PRICES_DIR / f"{config['id']}.json"
    out.write_text(json.dumps(snapshot, ensure_ascii=False, indent=1), encoding="utf-8")
    log.info("%s: wrote %d rows -> %s", config["id"], len(rows), out)
    return len(rows)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh retailer price snapshots.")
    parser.add_argument("--retailer", help="one retailer id (default: all enabled)")
    parser.add_argument("--limit", type=int, help="cap rows per retailer (smoke runs)")
    parser.add_argument("--interval", type=float, default=2.0, help="seconds between requests (at least 2)")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

    retailers = load_retailers()
    if args.retailer:
        retailers = [r for r in retailers if r["id"] == args.retailer]
        if not retailers:
            parser.error(f"unknown retailer id {args.retailer!r} (see data/retailers.json)")
    else:
        retailers = [r for r in retailers if r.get("enabled")]

    failures = 0
    with PoliteClient(min_interval=max(2.0, args.interval)) as http:
        for config in retailers:
            if not config.get("adapter"):
                log.info("%s: no adapter yet (%s)", config["id"], config.get("notes", ""))
                continue
            try:
                if refresh_retailer(config, http, args.limit) == 0:
                    failures += 1
            except Exception:  # noqa: BLE001 — one retailer down must not stop the rest
                log.exception("%s: refresh failed", config["id"])
                failures += 1
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
