# CLAUDE.md

Guidance for Claude Code working in this repo.

# Wright — the unit page

An honest, fully priced finishing plan for a real compound unit type in Egypt (core and shell), in
English and Arabic: pick your compound and unit → every decision for every room, each a real product from
an Egyptian store with its price, link and the date it was checked → a shopping list as a receipt →
"Get 3 quotes for my unit" (the lead). Live at https://wright-web.onrender.com.

- **Spec:** `docs/goal-unit-page.md` (done). **Evidence:** `docs/verification/unit-page/` (README box by
  box, `compounds.md`, `arabic-glossary.md`, `link-audit.md`).
- **Engineering log:** `HANDOFF.md` — start with **▶ Start here** (live state, next steps, docs map).
- **Main path:** `/` → `/c` → `/c/<compound>` → `/c/<compound>/<unit>` → `/c/…/<room>` and `/c/…/list`.
  Code: `app/app/c/**`, `app/components/unit/**`, `app/lib/{i18n,units,lang-server,product-photos}.*`,
  `app/proxy.ts`; engine `engine/src/compounds/` (real units, redrawn by hand) and `engine/src/unit/`
  (the unit book: decisions, prices, fit).
- **Off the main path:** the 3D configurator, taste quiz, designer agent and A3 app still build and open
  by URL but are not the product. Their docs are in `docs/archive/`; don't extend them unless asked.

## Rules (do not break)
- **Prices are real.** Every material line is a real product (store, URL, price, checked date); only
  labour and installation may be ranges, labelled with their basis. Prices and totals are computed in
  code, never by a model. Tests in `engine/test/unit-book.test.ts` enforce this.
- **Our own drawings.** Unit plans are redrawn in `engine/src/compounds/source.ts`; source images are
  linked, never stored or shown. Adding a compound or unit is data only (steps in HANDOFF).
- **English and Arabic.** Every UI string in both (`app/lib/i18n.ts`, tested); right to left in Arabic
  with logical CSS (start/end); Western digits, numbers isolated left to right; plans never mirrored.
- **Brand (owner, 2026-10-21): the blueprint, ending in a receipt.** Ink navy, drafting blue for the one
  main action, plans on blueprint paper, blue stamp ink for "checked", no yellow, no red. Tokens in
  `app/app/globals.css` (`--color-brand*`, `--color-plan-*`, `.blueprint`, `.stamp`, `.receipt`).
- **Pascal:** only `app/viewer/**` (and the bake route) may import `@pascal-app/*`; never import
  `@pascal-app/editor`. ESLint enforces it.
- **Owner's standing rules:** ask before any push (it deploys) and keep pushes lean (screenshots stay
  local); no paid spend; don't run the full store refresh (`sourcing.refresh`) without asking; collect
  data by reading pages at a person's pace, never by signing in; stay out of the workshop-orders code
  (`/api/orders`, `app/app/buy`, `engine/src/buy.ts`).

## Layout
```
app/      Next.js App Router (port 3000)
engine/   pure TS: compounds/ (real units), unit/ (the book), catalog, layout/ (auto-furnish), …
data/     catalog.json, open.json, finishes.json — built by `npm run data` from backend/data/prices/
backend/  FastAPI (port 8000): leads, events, share, storage (R2), sourcing/ (price adapters), scripts/
e2e/      app-walk.mjs (timed walk, en + ar), unit-shots.mjs (screenshots)
```

## Commands
```bash
npm install                       # workspaces: engine, app
npm run check                     # typecheck + lint + tests (stop dev servers first; keep green on every commit)
npm run dev                       # app on :3000 (proxies /api → :8000)
npm run build                     # production build
npm run data                      # rebuild data/*.json from the price snapshots
cd backend && python -m pytest tests -q --basetemp=<writable dir>
cd backend && python -m scripts.link_audit <links.json> ../docs/verification/unit-page/link-audit.md [--new] [--apply]
cd backend && python -m scripts.product_photos   # WebP copies of WordPress store photos on R2
npx tsx engine/scripts/unit-models.ts && cd backend && python -m scripts.unit_models   # the room 3D's IKEA models on R2
node e2e/app-walk.mjs <outDir> http://127.0.0.1:3000 chromium --phone   # also: webkit
```
On Windows measure against `127.0.0.1`, not `localhost` (+~200 ms per connection). Backend env: R2 and
database vars (`backend/.env.example`); missing keys → deterministic fakes, never crashes.

## Conventions
- Semantic utilities from the `@theme` tokens, not raw hex. IBM Plex Sans / Plex Sans Arabic; `.tabular`
  figures for EGP, m² and dimensions; Plex Mono for measurements and the receipt.
- One screen, one decision. Copy ≤ one line per block. Images are real store photos, never AI.
- Commits: no `Co-Authored-By` trailer in this repo.
