# Sourcing scrape — Egyptian retailer price pipeline

*Settled 2026-07-15.* Replaces the `~EGP` hand-typed estimates in `sources.json` with
scraped, refreshable prices — the W4 known gap ("swap for deep product links + verified
quotes before showing a buyer"). Code lives in `backend/sourcing/`; retailer config in
`backend/data/retailers.json`; snapshots in `backend/data/prices/` (gitignored-or-committed:
committed — they're the price book the demo runs on).

## Retailer recon (2026-07-15)

Ranked by effort-to-coverage. "Platform" determines the adapter — we scrape platforms,
not retailers, so each new retailer on a known platform is a config entry, not code.

| Retailer | Sector | Platform | Access | Adapter | Status |
|---|---|---|---|---|---|
| IKEA Egypt (`ikea.com/eg/en`) | furniture | custom | **Public JSON search API** — `sik.search.blue.cdtapps.com/eg/en/search-result-page?types=PRODUCT&q=…` (same API the site calls; documented by [ikea-api-client](https://github.com/vrslev/ikea-api-client)). EGP prices, images, deep pipUrls. No list-all endpoint → config carries per-category queries. | `ikea` | ✅ built |
| Ariika (`ariika.com`) | furniture | Shopify | **`/products.json?limit=250&page=N`** — full catalog, no auth, EGP, variants + availability + compare-at (sale) prices. | `shopify` | ✅ built |
| Cleopatra Ceramic Store (`cleopatraceramics.store`) | tiles/sanitary | WooCommerce | **Store API `/wp-json/wc/store/v1/products?per_page=100&page=N`** — public, no auth, minor-unit prices. This is Ceramica Cleopatra's own D2C shop (the corporate site `cleopatraceramics.com` is a brochure, no prices). | `woocommerce` | ✅ built |
| Ahmed El Sallab (`ahmedelsallab.com`) | tiles/sanitary (multi-brand) | Magento 2 | Server-rendered pages with schema.org **JSON-LD Product** blocks + sitemap. Carries Cleopatra, Gemma, Lecico, Prima, Remas, Ideal Standard… with real EGP prices incl. discounts — **one scrape covers most Egyptian tile/sanitary brands**, better than chasing each manufacturer. | `jsonld` | ✅ built |
| Mazloum (`mazloumhome.com`) | tiles/wood/sanitary | PrestaShop | Server-rendered, ~846 products (EGP 400–650k), JSON-LD Product blocks + sitemap. | `jsonld` | ✅ built |
| Homzmart (`homzmart.com`) | furniture marketplace | custom SPA + apps | No documented API. Needs 15 min of devtools recon (watch XHR on a search) to find the catalog endpoint, then a small dedicated adapter. | — | ⏸ deferred, config stub disabled |

Not yet reconned, likely easy config-adds later: paints (Jotun/GLC/Sipes publish PDF price
lists — different shape entirely), Amazon.eg/Noon (aggressive bot defense; use only if a
category gap demands it), In & Out / Kabani / Istikbal Egypt (check for Shopify/Woo first).

## Architecture

```
data/retailers.json ──► sourcing/refresh.py (CLI, cron/Task Scheduler)
                             │  one adapter per PLATFORM, config per retailer
                             ▼
                    sourcing/adapters/{shopify,woocommerce,ikea,jsonld}.py
                             │  emits normalized PriceRow (schema.py)
                             ▼
                    data/prices/<retailer>.json   (snapshot, full-replace)
                             │
                             ▼
                    sourcing/pricebook.py  ──►  services/sourcing.py
                    (read-only, per-request)     curated rows get live price/image
                                                 when their URL matches a snapshot
```

Decisions:
- **The API never scrapes.** Scraping is an offline CLI (`python -m sourcing.refresh`);
  FastAPI only reads snapshots. Keeps request latency flat and failure modes separate.
- **Snapshots are full-replace, but a 0-row scrape keeps the old file** — an upstream
  layout change degrades to stale prices, never to an empty price book.
- **Adapters split fetch from parse.** `parse_*` functions are pure and fixture-tested
  (`backend/tests/`), so the suite runs offline and a payload-shape drift upstream shows
  up as a red test, not a mystery.
- **Politeness is enforced in one place** (`sourcing/http.py`): identifying User-Agent,
  1 req/s default, robots.txt honored, exponential backoff on 429/5xx. Retailers are
  future partners in Wright's purchase-through model — scrape accordingly.
- **Curated-row enrichment matches by URL** (host+path, query ignored). This only fires
  for deep product links — the old `…/search/?q=…` URLs in `sources.json` never match,
  which is correct: replacing those with deep links is exactly the curation work the
  price book is for.

## Operating it

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt   # once (pytest)
.\.venv\Scripts\python.exe -m sourcing.refresh --limit 20           # smoke run, all retailers
.\.venv\Scripts\python.exe -m sourcing.refresh --retailer ariika    # one retailer
make prices                                                          # full refresh
make test-backend                                                    # offline adapter tests
```

Cadence: weekly is plenty (EGP building-material prices move on weeks). Schedule
`make prices` in Windows Task Scheduler; commit the refreshed `data/prices/*.json` so
the demo doesn't depend on live retailer uptime.

⚠️ The Claude Code cloud sandbox **cannot** run the live scrape — its egress proxy
allowlists only registries/docs and 403s retailer domains. Live runs happen from a dev
machine; the fixture tests are the net that works everywhere.

## Next steps
1. **First live run** (dev machine): `python -m sourcing.refresh --limit 20`, sanity-check
   each snapshot's rows (prices look like EGP, URLs deep-link, images load), then full run.
   Expect per-retailer fixes — the adapters were built from documented payload shapes, not
   live captures (network-blocked sandbox); the fixtures encode the expected shapes.
2. **Recurate `sources.json`** with deep product URLs from the snapshots so enrichment
   fires (search URLs never match the price book). Add snapshot-backed rows for all 12
   assets + the finish grades in `finishes.json` (its rows are flagged `estimate: true`
   awaiting exactly this).
3. **Homzmart recon** — devtools on a search page, then a small adapter.
4. **Finish-grade wiring** — map tile snapshots (unit=m2) into `finishes.json` price
   grades (economy/standard/premium percentiles per material class) instead of hand-typed
   numbers. That makes the bill's measured-quantity pricing scraped-real end to end.
