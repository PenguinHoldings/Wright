"""Check every product link the unit pages show (docs/goal-unit-page.md §4): does it open, is it the
product we name, and has its price moved?

    npx tsx engine/scripts/unit-links.ts links.json            # the links (from the repo root)
    .venv/Scripts/python -m scripts.link_audit links.json ../docs/verification/unit-page/link-audit.md [--new] [--only IKEA] [--apply]

--new checks only the links the last report lacks. --apply writes IKEA's live prices into the IKEA
snapshot (dated today; discontinued items marked out of stock), so `npm run data` rebuilds from them.

Polite: the named client, robots.txt, 2 s between requests (sourcing/http.py). It reads the pages
we link to; it collects nothing new. Price drift over 10% or a page that no longer names the product
is listed for fixing.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sourcing.http import PoliteClient  # noqa: E402
from sourcing.schema import parse_price  # noqa: E402

LD = re.compile(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', re.S | re.I)
TITLE = re.compile(r'<title[^>]*>(.*?)</title>', re.S | re.I)
IKEA_SEARCH = "https://sik.search.blue.cdtapps.com/eg/en/search-result-page"
OG_TITLE = re.compile(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)', re.I)


def ld_prices(html: str) -> list[float]:
    out: list[float] = []

    def walk(x):
        if isinstance(x, dict):
            offers = x.get("offers")
            if offers is not None:
                for o in offers if isinstance(offers, list) else [offers]:
                    if isinstance(o, dict):
                        for k in ("price", "lowPrice", "highPrice"):
                            p = parse_price(o.get(k))
                            if p:
                                out.append(p)
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    for block in LD.findall(html):
        try:
            walk(json.loads(block.strip()))
        except ValueError:
            continue
    return out


def page_prices(html: str) -> list[float]:
    """Prices written on the page next to a currency (EGP, LE, ج.م)."""
    found = re.findall(r'(?:EGP|LE|E£|ج\.م)\s*([\d,]{2,9}(?:\.\d+)?)|([\d,]{2,9}(?:\.\d+)?)\s*(?:EGP|LE|ج\.م)', html)
    return [p for a, b in found if (p := parse_price(a or b))]


def words(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-zа-яäöå0-9]{3,}", s.lower()) if w not in {"the", "and", "with", "for", "cm", "egp"}}


def ikea(row: dict, http: PoliteClient) -> dict:
    """IKEA's pages are drawn in the browser, so the HTML carries no product. Its public search API
    (the one sourcing/adapters/ikea.py reads) answers for an item number with the live price."""
    m = re.search(r"-s?(\d{8})/?$", row["url"])
    if not m:
        return {**row, "status": "broken", "live": None, "title": None}
    def search(q: str, size: int) -> list[dict]:
        data = http.get_json(f"{IKEA_SEARCH}?types=PRODUCT&q={q}&size={size}")
        return (((data or {}).get("searchResultPage") or {}).get("products", {}).get("main", {}).get("items", [])) if isinstance(data, dict) else []

    # By item number; combinations (s-numbers) only turn up when searched by their name.
    items = search(m.group(1), 10) or search(row["url"].rstrip("/").rsplit("/", 1)[-1].rsplit("-", 1)[0].replace("-", " "), 60)
    for it in items:
        p = it.get("product") or {}
        if str(p.get("itemNo", "")).lstrip("sS") == m.group(1) or (p.get("pipUrl") or "").rstrip("/") == row["url"].rstrip("/"):
            sp = p.get("salesPrice") or {}
            live = parse_price((sp.get("current") or {}).get("wholeNumber") or sp.get("numeral"))
            title = " ".join(x for x in (p.get("name"), p.get("typeName"), p.get("itemMeasureReferenceText")) if x)
            return {**row, "status": "ok", "live": live, "title": title}
    return {**row, "status": "not found", "live": None, "title": None}


def audit(row: dict, http: PoliteClient) -> dict:
    url = row["url"]
    if "ikea.com/" in url:
        return ikea(row, http)
    if not http.allowed(url):
        return {**row, "status": "not checked (robots.txt)", "live": None, "title": None}
    shopify = "ariika.com/products/" in url
    if shopify:
        data = http.get_json(url.rstrip("/") + ".js")
        if not isinstance(data, dict):
            return {**row, "status": "broken", "live": None, "title": None}
        prices = [v["price"] / 100 for v in data.get("variants", []) if v.get("available")]
        live = min(prices, key=lambda p: abs(p - row["price"])) if prices else None
        return {**row, "status": "ok" if prices else "sold out", "live": live, "title": data.get("title")}
    resp = http.get(url)
    if resp is None:
        return {**row, "status": "broken", "live": None, "title": None}
    html = resp.text
    title = (OG_TITLE.search(html) or TITLE.search(html))
    title = re.sub(r"\s+", " ", title.group(1)).strip() if title else ""
    prices = ld_prices(html) or page_prices(html)
    live = min(prices, key=lambda p: abs(p - row["price"])) if prices else None
    named = bool(words(row["name"]) & words(title + " " + url))
    return {**row, "status": "ok" if named else "different product", "live": live, "title": title}


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    rows = json.loads(src.read_text(encoding="utf-8"))
    # --only <store>: re-check one store, keep the rest from the last run. --new: check only links the
    # last run didn't. Either way the report covers exactly the links in the file.
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    last = json.loads(out.with_suffix(".json").read_text(encoding="utf-8")) if out.with_suffix(".json").exists() else []
    urls = {r["url"] for r in rows}
    kept = []
    if only:
        kept = [r for r in last if r["store"] != only and r["url"] in urls]
        rows = [r for r in rows if r["store"] == only]
    elif "--new" in sys.argv:
        seen = {r["url"] for r in last}
        kept = [r for r in last if r["url"] in urls]
        rows = [r for r in rows if r["url"] not in seen]
    results = []
    with PoliteClient(min_interval=2.0) as http:
        for i, row in enumerate(rows):
            r = audit(row, http)
            if r["status"] == "ok" and r["live"]:
                drift = (r["live"] - row["price"]) / row["price"]
                r["drift"] = round(drift * 100, 1)
                if abs(drift) > 0.10:
                    r["status"] = "price moved"
            results.append(r)
            if (i + 1) % 25 == 0:
                print(f"{i + 1}/{len(rows)}", flush=True)
    results = kept + results
    by = {}
    for r in results:
        by.setdefault(r["status"], []).append(r)
    lines = [
        "# Link audit — every product the unit pages show",
        "",
        f"Run {date.today().isoformat()} with `backend/scripts/link_audit.py` (named client, robots.txt, 2 s between requests).",
        f"{len(results)} links: " + ", ".join(f"{len(v)} {k}" for k, v in sorted(by.items(), key=lambda kv: -len(kv[1]))) + ".",
        "",
        "Price drift is the live price against the price we show, for links that open and name the product.",
        "",
    ]
    drifts = [r["drift"] for r in results if "drift" in r]
    if drifts:
        lines.append(f"Drift: median {sorted(drifts)[len(drifts) // 2]:+.1f}%, within ±10% for {sum(abs(d) <= 10 for d in drifts)} of {len(drifts)}.")
        lines.append("")
    problems = [r for r in results if r["status"] != "ok"]
    if problems:
        lines += ["## Not checked by the script, or to fix", "", "| Status | Store | Product | Shown | Live | Link |", "|---|---|---|---|---|---|"]
        for r in sorted(problems, key=lambda r: (r["status"], r["store"])):
            live = f"{r['live']:,.0f}" if r.get("live") else "—"
            lines.append(f"| {r['status']} | {r['store']} | {r['name'][:60]} | {r['price']:,.0f} | {live} | {r['url']} |")
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    (out.with_suffix(".json")).write_text(json.dumps(results, indent=1, ensure_ascii=False), encoding="utf-8")
    print("\n".join(lines[:6]))
    if "--apply" in sys.argv:
        apply_ikea(results)


def apply_ikea(results: list[dict]) -> None:
    """--apply: write the live IKEA prices into the IKEA snapshot, dated today, and mark what IKEA no
    longer sells out of stock (the catalog build drops it). `npm run data` then rebuilds from them."""
    path = Path(__file__).resolve().parent.parent / "data" / "prices" / "ikea_eg.json"
    snap = json.loads(path.read_text(encoding="utf-8"))
    by_url = {r["url"].rstrip("/"): r for r in results if r["store"] == "IKEA"}
    today, n = date.today().isoformat(), 0
    for row in snap["rows"]:
        a = by_url.get(row["url"].rstrip("/"))
        if a and a["status"] == "not found":
            row["availability"], row["checked"] = "out_of_stock", today
        elif a and a.get("live"):
            row["price_egp"], row["checked"] = float(a["live"]), today
        else:
            continue
        n += 1
    path.write_text(json.dumps(snap, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"applied {n} IKEA rows to {path.name}")


if __name__ == "__main__":
    main()
