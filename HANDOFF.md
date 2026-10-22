# Handoff — Wright

Latest first. Read `CLAUDE.md` first. Older entries (the configurator, the A3 app, July–October
2026) are in `docs/archive/HANDOFF-history.md`.

## ▶ Start here (next session)

- **Live (2026-10-22):** https://wright-web.onrender.com, deployed from `app` at `920bbec` (the unit pages,
  finished). Branch `app-clean` tracks `origin/app`; Render deploys `app` on push — **ask the owner before
  any push**. Pushes stay lean: verification screenshots are git-ignored and kept on disk only. The
  pre-squash history (with screenshots) is the local branch `app-clean-full`. No paid spend.
- **Done:** `docs/goal-unit-page.md`, every box ticked; evidence box by box in
  `docs/verification/unit-page/README.md` (speed judged on the typical run, owner 2026-10-22).
- **The product is now the unit page** (owner, 2026-10-21, entry below): pick your compound and unit
  type → an honest, fully priced finishing plan for that exact apartment, room by room, every line a
  real product from an Egyptian store → "Get 3 quotes for my unit" (the lead). English and Arabic.
  The thesis: own the unit type (compounds repeat them), trust is the product, money from contractor
  leads, store referrals and workshop margin — no subscription.
- **Main path:** `/` → `/c` (picker) → `/c/<compound>` → `/c/<compound>/<unit>` → `/c/…/<room>` and
  `/c/…/list`. Code: `app/app/c/**`, `app/components/unit/**`, `app/lib/{i18n,units,lang-server}.ts`,
  `app/proxy.ts`; engine `engine/src/compounds/` (real units) and `engine/src/unit/` (the book).
- **Checks:** `npm run check` (stop the dev server first), `cd backend && python -m pytest tests -q
  --basetemp=<writable dir>`, the walk `node e2e/app-walk.mjs <dir> <url> chromium --phone` and
  `… webkit` against the production build, screenshots `node e2e/unit-shots.mjs <url> 390`.
- **Prices:** `backend/scripts/link_audit.py` re-reads every product link the unit pages show
  (`--new`; `--apply` writes IKEA's live prices into its snapshot); `npm run data` rebuilds. After a rebuild,
  `cd backend && python -m scripts.product_photos` puts WebP copies of new Shabana/Cleopatra photos on R2
  (those stores don't resize) and updates `app/lib/product-photos.json`. The full
  store refresh (`sourcing.refresh`) is not to be run without asking the owner. Hand-read rows live in
  `backend/data/prices/manual.json`.
- **Next (owner's list, 2026-10-22):** put one compound's unit page in front of its residents' group and
  read `scripts/funnel.py --units --by unit`; answer leads (`scripts/leads.py`; the page promises 3 quotes
  in 48 h) and replace the labour ranges with real contractor quotes; kitchens and baths (not in the book
  yet); more Sheikh Zayed units (Ivoire West, Terrace — `compounds.md`); re-run the link audit monthly;
  Render's free plan sleeps after 15 min idle (a paid instance avoids the wait — owner's call). One
  unexplained slow first-visit room walk (3.45 / 5.47 s) is on record; the walk now logs what a room tap
  waits on (`roomSlowest`).
- **Docs map:** `CLAUDE.md` (how to work here), this file, `docs/goal-unit-page.md` (the product spec),
  `docs/verification/unit-page/` (evidence, compounds, Arabic glossary, link audit). Everything about the
  earlier configurator, taste, designer agent and A3 app is in `docs/archive/` — not the current product.

## 2026-10-22 — The room in 3D, drawn from the plan; Egyptian Arabic

- **Room 3D** (spec and mapping table: `docs/goal-unit-3d.md`): the room page's plan card has
  *Plan · 3D* tabs. The 3D is the light viewer (`app/viewer/lite/`) drawing `unitRoomScene`
  (`engine/src/unit/scene.ts`): the book's own placements and sizes, one look per option of every
  decision, applied in the browser by `applyChoices` (`engine/src/unit/scene-types.ts`,
  `@wright/engine/unit-scene`). Swaps redraw at once; a tap opens that decision. Shows only what the
  receipt prices; rooms out of the book stand bare. Scene fetched on opening the tab
  (`/c/…/<room>/scene`); event `view_3d`. Tests: `engine/test/unit-scene.test.ts` (2D = 3D for every
  unit, tier and option). Finish colours measured from store photos: `engine/scripts/unit-looks.ts`
  → `data/unit-looks.json`. The 2D plan now draws a swapped piece at its own size (`Option.size`).
- **Accent colour** decision added (every Jotun colour Shabana sells; swatches measured from its photos,
  which also corrected the wall swatches: Twilight 9904 is a pale grey). New decision kinds go last in a
  link (`linkOrder` in `book-types.ts`) so shared links keep their meaning.
- **IKEA models on R2** (owner OK): `npx tsx engine/scripts/unit-models.ts` lists every IKEA model a unit
  book can show, `python -m scripts.unit_models` copies them (slimmed) to `models/ikea/` on R2 and writes
  `app/lib/unit-models.json`; the viewer loads from R2 and falls back to the API. Re-run after `npm run data`.
  79 of 211 are on R2: the rest are disallowed by IKEA's robots.txt for a bulk fetch, so they still load
  through the API (on a visitor's view, as before); a re-run picks up any the API has cached since.
- **Meshes made from product photos in the unit 3D** (owner: use the local model): a product with no
  store model takes its generated mesh (`meshed` in `engine/src/unit/scene.ts`; only meshes passed on
  review are in `data/generated.json`). 117 on R2 (`models/gen/`). New this session with Hunyuan3D on the
  laptop (`generate.py --seed 2026`, then `texture.py`): Fresco TV unit, Touc marble table, Fluted console
  (flat colours); five turned down again (reasons in `scripts/mesh/review.json`) and stay plain shapes,
  as do the 18 wall-art pieces. **Don't run `mesh-jobs.ts manifest`**: the old batch job files are gone,
  so it blanks slots; add a new mesh to `data/generated.json` by hand from its `.json` record.
- **Open:** speed walk not run yet.
- **Arabic rewritten in Cairene Egyptian** (owner: "the arabic copy is horrible"): tiers are لوكس /
  سوبر لوكس / ألترا سوبر لوكس, القايمة, عايز, ببلاش, اختيار not قرار. Glossary updated.

## 2026-10-21 — The unit page: the honest plan for finishing your exact apartment

- **Why (owner):** the A3 app "still feels like nothing someone would actually pay for": AI-looking
  images, inspiration → design felt like a gimmick, the drawing tool was the wrong way in. Owners'
  real pains are not knowing what to decide, fear of being cheated on price and time, and running
  between stores. Decided with the owner: real compounds and unit types, every decision priced with
  real products, Arabic, and a lead ("Get 3 quotes") as the test of demand.
- **What changed**
  - Real compounds: 7 compounds, 13 unit types (`engine/src/compounds/source.ts`), redrawn by hand
    from the plans on Nawy listings and developer sheets; research list and method in
    `docs/verification/unit-page/compounds.md`.
  - The unit book (`engine/src/unit/book.ts`): unit type × tier (Essential / Comfort / Premium) →
    every room's decisions — floor, skirting cut from the tile, paint, Jotun colour, feature wall,
    ceiling, lights, switches, AC, curtains, door, every piece of furniture, rug, art, plants — each
    a real product (store, link, price, date checked) with at least three alternatives. Only labour
    and installed gypsum are ranges, labelled with their basis. Kitchens and baths are left out and
    the page says so.
  - Pages (`app/app/c/**`): landing (real product photos with prices), picker, compound, unit (plan,
    tiers, total, per m², split by trade, room cards, sticky quotes bar), room (board, to-scale plan
    with fit notes, decisions, swap sheet), shopping list by store with the contractor scope, lead
    with a plan snapshot, share links (read-only, sender's language, OG image), sitemap.
  - Arabic: `app/lib/i18n.ts`, right to left, IBM Plex Sans Arabic (`next/font/local`), numbers
    isolated left to right. Glossary: `docs/verification/unit-page/arabic-glossary.md`.
  - Furnishing: pieces used from the front (bed, wardrobe, dresser, desk, sideboard) keep 60 cm clear
    (`engine/src/layout/auto.ts`); a bedroom that loses its wardrobe that way is laid out again
    wardrobe-first; desks under 1.1 m and dressers under 1.2 m are left out (no real product fits).
    Fit notes measure that clearance. Tested over every real unit and tier.
  - Prices: the link audit found IKEA up 10–250% on dozens of items since July and 16 no longer sold;
    IKEA rows now carry their own `checked` date and a page shows the oldest date of what it prices.
  - Measuring: events `landing_view`, `picker_view`, `compound_view`, `unit_view`, `tier_change`,
    `room_open`, `swap`, `list_open`, `share`, `share_open`, `lead_submit`, tagged with compound, unit
    and language; `scripts/funnel.py --units --by all|compound|unit|lang --since --until`; leads with
    `scripts/leads.py` (its plan link reopens the exact plan).
- **Moved off the main path:** the swipe deck, the AI designer rooms, the 3D viewers, `/start/draw`,
  the A3 screens (`components/app/**`) and the mock plans. They still build and open by URL; nothing
  on the unit pages links to them, and no AI image appears on the main path.
- **Adding a compound or unit type (data only, no code):**
  1. Find a listing with a readable floor plan (Nawy's search filtered to core and shell). Read it in
     a browser; don't save the image into git.
  2. In `engine/src/compounds/source.ts`, add the compound (names in English and Arabic, Western
     digits, developer, area, handover, sources) and the unit: rooms as rectangles in metres as they
     read on the drawing, y running down. Printed sizes go in `printed` (held within 10 cm); without
     them, scale from the drawing's proportions (bedrooms ≈ 3.5–3.8 m) and say so in a comment.
  3. Doors and windows come from `suggestOpenings`; use `drop` / `add` where the drawing differs.
  4. In `engine/`: `npx vitest run test/compounds.test.ts test/unit-book.test.ts` — it validates,
     holds printed sizes, net area 55–90% of BUA, compiles all tiers, checks prices and fit.
     `npx tsx scripts/unit-book.ts <compound> <unit>` prints the book. The pages and sitemap pick it up.
  5. Add it to `docs/verification/unit-page/compounds.md` with its source and method.
- **Adding or fixing an Arabic string:** add the key to both `UI.en` and `UI.ar` in `app/lib/i18n.ts`
  (same `{placeholders}`); an engine phrase (a line label, note or range basis) goes in `PHRASES`, a
  decision kind in `KINDS`, a room in `roomName`. `app/lib/i18n.test.ts` fails on a key in one language
  only, on Arabic-Indic digits, and on any phrase a real unit's book writes without Arabic. Use the
  glossary's words.
- **Price format (decided):** English `EGP 2,440,000`; Arabic `2,440,000 ج.م` — Western digits in both,
  as Egyptian stores, contracts and phones write them; the number is wrapped left to right inside
  Arabic text (`money()` and `t()` in `app/lib/i18n.ts`).
