# Sourcing Layer — Shoppable Scene

_June 2026_

## What shipped (Layer 1)

Every asset in the scene is now buyable. Click a piece of furniture → a "Source" panel
(curated "This piece" row + free-search "Shop similar" row). Click a wall/floor → the
material picker gains a collapsible "Shop this finish" search. A "Shop" toggle opens a
bill-of-materials drawer listing the whole scene with best-match retailers — the "furnish
this unit" cart for the Nawy GTM.

**Architecture (provider seam):** `backend/services/sourcing.py` exposes one `source(kind, …)`
entry over a `ProductMatch` shape with two providers behind it:

- **curated** — `backend/data/sources.json`, an `asset_key → [SKU]` map. Ships **empty by
  design**; the catalog is hand-compiled later. Returns `[]` gracefully, so the "This piece"
  row simply hides until then.
- **search** — keyless free image search via `ddgs` (DuckDuckGo). Built from the asset's
  name + description (items) or the material name (surfaces). Wrapped so any failure returns
  `[]`, never a 500. Results memoized in `localStorage` (`fetchSources`), per the no-DB rule.

Route: `POST /api/source` → `{ exact, similar }`. Frontend: `frontend/src/sourcing/`.

## What we deliberately did NOT build

- **No paid APIs.** Considered and rejected SerpApi (Google Shopping/Lens), Bing Visual
  Search (being retired), Amazon PA-API (needs existing sales). Free was a hard constraint.
- **No `sources.json` content yet.** Plumbing only; the curated catalog is manual and gets
  filled in once we know which categories convert.
- **Affiliate revenue** — a URL-rewriter over `ProductMatch.url` (Amazon tag / Skimlinks).
  Bolt on once there's traffic.

## Layer 2 — deferred (self-hosted CLIP reverse-image match)

The "real" reverse-image search: embed asset thumbnails + a product corpus we own with CLIP,
match by cosine similarity. **Why deferred, not abandoned:**

- It is not better *tech*, it is a different *product*: it only finds what's already in a
  corpus **we build and keep fresh** — scraping/cleaning/de-duping is the 80%, the ML is the
  20%. Prices and stock go stale.
- There's a domain gap matching stylized GLB renders against real product photos; precision
  is hostage to render quality.
- Its payoff is owning a curated buyable corpus (a moat) — worth it only if sourcing proves
  to be a real wedge.

**Build Layer 2 when X:** the Layer 1 click data shows sourcing converts — i.e. specific
categories get clicked/bought repeatedly and free-search precision is the bottleneck. Then
build the corpus *around that demand*. It slots in as a third branch in
`services/sourcing.py` with the same `ProductMatch` shape — no caller changes.

## Honest limitations of Layer 1

- Free search precision is lower than a paid shopping API (results can be a blog, not a SKU).
- Keyless search rate-limits; the UI degrades to an empty/retry state, never a crash.
- Free image search carries no structured price, so the drawer total only materializes from
  curated SKUs; search rows read "Price on site".
