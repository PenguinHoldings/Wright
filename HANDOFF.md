# Handoff — Wright

Read with `CLAUDE.md` (stack/commands) and `CONTEXT.md` (product). The build plan is
`research/final-mvp-plan.md` (W1–W6); this file tracks **what remains** against it.
Verify recipe: `.claude/skills/verify/SKILL.md`.

## W7 construction annotations + scope-of-work + budget allocator (2026-07-21)

Closed the second half of the IR thesis: the scene now compiles a **buildable, verifiable,
budget-fit** scope, not just a furnished render. Three workstreams, all shipped green (122
frontend tests, 10 backend).

**W7 — construction intent in the IR.** New `AnnotationNode` on the scene
(`scene/types.ts`): `remove_wall | add_outlet | add_switch | light_point | ac_unit |
drainage_point | plumbing_point`. `scene/construction.ts` holds per-kind metadata
(colour/label/height/structural) + `constructionLines()` quantity derivation (demolition m²
from the wall face, point counts). Tools `annotate_construction` + `remove_annotation`
(`tools.py`, dispatched in `mutators.ts`); `at` resolves through the same waypoint index
(wall waypoints for wall work/wall-mounted points, region waypoints for ceiling/floor
points). Markup renders in the viewport as a toggleable overlay (`render3d/markup-store.ts`
+ `MarkupLayer`/`AnnotationMarker`/`WallRemovalMarker`/`MarkupToggle` in `SceneCanvas.tsx`)
— red slab over a wall-to-remove, emissive pucks + DOM chips for points. remove_wall is
ALWAYS flagged structural ("Wright quantifies; humans certify"). Annotations ride in
`sceneSummary` so the model doesn't double-annotate.

**Scope of work (`sourcing/scope.ts`).** `scopeOfWork(scene)` derives ordered milestones
(demolition → first-fix MEP → finishes → fit-out) with per-item acceptance criteria — the
verification contract a contractor quotes labour against. Rendered in `SpecSheet.tsx` as a
new section; furnished-only flats still yield finishes + fit-out milestones.

**Budget allocator (`sourcing/allocator.ts`).** `allocateBudget()` fits finish grades to a
target (biggest surfaces get the highest grade that fits; furniture is a fixed cost),
returns per-line grades + plain-language trade-offs + shortfall. Wired into `bill.ts`
(`priceFinishes` prices per-allocation when a budget is set, else uniform grade), surfaced
in `BillTab.tsx` (budget field + `AllocationBanner`, grade switch dims). `set_budget` tool
lets the resolver act on "design this for 400k"; prompt `_bill_section` now states the
active budget + over/under and steers the model to swap FURNITURE (finishes are auto-fit).

**Verify note:** Bill/scope/budget verified live (DOM). The 3D markers weren't screenshotted
— the preview browser's canvas was wedged (screenshots timed out; canvas stuck at 300×150)
and the local :8000 backend was stale (404s on /api/catalog/* and /api/chat/stream), so the
LLM path wasn't driven end-to-end. No render error from the markup layer; the toggle
correctly counted injected annotations. **Next session: restart a current backend, drive
`annotate_construction` through a real resolver run, and screenshot the overlay.**

## Spatial understanding + anti-collision overhaul (2026-07-17, cont.)

Post-run feedback: waypoints too thin for real design judgment; furniture overlapped.

**Anti-collision (the contract changed):**
- `scene/obstacles.ts` (new): static keep-clear rects — doorway clearance strips (door
  width + 0.2 × 1.8 m through every door), kitchen counter strips (from the run geometry),
  window fronts for TALL items only (> 1.1 m; sofas under windows stay legal).
- `scene/kitchen-run.ts` (new): the kitchenette computation extracted from decor.tsx —
  ONE source of truth so drawn cabinets and blocked floor agree. decor.tsx now imports it.
- `collision.findFreePosition` now returns `{position, ok, blockedBy}` instead of silently
  falling back to the overlapping spot. place/move/duplicate REFUSE on `ok: false` and
  return a model-readable error naming the blocker (agentic loop self-corrects); swap stays
  best-effort (user asked to change THIS item, don't lose it). Rotation model is still
  AABB + 90° swap — exact for rectilinear plans only.

**Waypoints (what the model can now read):**
- Every wall description carries "~X m free" — the longest door-and-furniture-free run,
  recomputed live. Regions carry their dimensions ("living room (living), 5.2×4.0 m").
- New corner anchors per zone: `anchor:corner_<category>_<n>`, inset 0.45 m, facing the
  room — the plants/floor-lamps vocabulary.

**Prompt:** DESIGN PRINCIPLES block (read free-runs before placing, conversation grouping,
coffee-table-in-front-of-sofa, rug under seating, corners get plants, circulation, tall
pieces off windows) + PLACEMENT FAILURES guidance (pick a different spot, never re-issue
the identical call, never scale to force a fit).

Tests: collision suite rewritten for the new contract + obstacle coverage (101 frontend
total). ⚠️ Not yet verified in a live SOTA run — that's the next session's first move.

## Sonnet-5 silent-chat fix + Reset un-gated (2026-07-17, cont.)

**Bug: SOTA models went silent mid-run.** Root cause: `max_tokens: 2048` in
`openrouter.py`. Reasoning models (Sonnet 5, GPT-5.x) count hidden thinking against
max_tokens — a big round could burn the whole budget reasoning (zero visible output →
`roundCalls.length === 0` → the client loop exits as "model done", silently), or truncate
mid-tool-call JSON. Fixes: `reasoning: {"enabled": false}` (resolver leverage is the tool
surface, not CoT; ignored by non-reasoning models — verified live on Sonnet 5 + DeepSeek),
max_tokens now env `OPENROUTER_MAX_TOKENS` default 16384, and `finish_reason == "length"`
now yields a visible stream ERROR instead of a quiet stop.

Also: the Reset button (template scene + clear chat, with confirm) is no longer ?dev-gated.

## Perf round 2 + catalog to 36 + SOTA model picker + prompt upgrades (2026-07-17, cont.)

**Performance (the big one): every GLB optimized in place** — gltf-transform, webp 1K
textures + mesh simplify (error 2e-4): public/assets went **165 MB → 29 MB** (White_rug
42.7→3.7, White_sofa 21.6→3.1). Cuts download, decode, VRAM, raycast AND shadow-pass cost.
Pre-optimize originals backed up in the session scratchpad (glb-backup/). New imports must
run the same optimize step — `import-asset.mjs` now registers ALL_EXTENSIONS so it can
round-trip webp GLBs. Plus: ContactShadows now re-bakes for 60 frames per scene edit then
freezes (was a full extra scene render EVERY frame) via a `sceneVersion` remount key;
PerformanceMonitor steps DPR 1.5 ↔ 1 with GPU headroom.

**Catalog 25 → 36** (batch 2, fetch-polyhaven.mjs + optimize): modern coffee table (90°
offset), 2 side tables, bar stool, modern armchair, 2 more framed prints (liftY), medium
plant, painted armoire, steel shelves — the last two were off-scale and got rebaked via
import-asset (shelves were authored in cm: 21 m tall!). Plus SLATTUM upholstered bed via
SAM 3D ($0.02). ⚠️ Orientations still unverified visually.

**Model picker un-gated from ?dev** (ChatPanel): grouped Fast (DeepSeek V4 Flash default,
GPT-5.4 nano, Haiku 4.5, Gemini 3.5 Flash) / SOTA (Claude Fable 5, Sonnet 5, Opus 4.8-fast,
GPT-5.5, Gemini 3.1 Pro, Grok 4.5, DeepSeek V4 Pro) — ids verified against the live
OpenRouter /models endpoint. Backend already honored `model` per request (_apply_model).

**Prompt upgrades** (resolver/prompt.py, both in the STABLE cache prefix): asset catalog
now lists key — name, W×D×H per asset (was keys only — model couldn't judge fit or choose
between same-category assets); new WHOLE-APARTMENT rule (room-by-room pass, bedroom/dining/
kitchen composition recipes, art takes a wall ref, use dims for fit). MAX_ITERS 5 → 9 so
the room-by-room loop isn't cut off mid-apartment.

## Full-demo asset coverage + kitchen run + wall plates (2026-07-17, same session cont.)

**Asset sourcing (coverage > hero quality).** Catalog went 15 → 25 assets, now covering a
whole apartment demo: bed, wardrobe, nightstand, dining table + chair, TV sideboard, two
plants, lounge chair, wall art.
- `frontend/scripts/fetch-polyhaven.mjs` (new): downloads Poly Haven CC0 models at 1k
  textures, packs .gltf+bin+jpg → single GLB in public/assets/ (ph_*.glb, 0.7–6 MB each),
  prints true-scale dims for the catalog entry. 8 models imported; dims copied verbatim
  (Poly Haven is authored at real scale, so per-axis rescale is a no-op).
- Bed + wardrobe generated through OUR SAM 3D pipeline from IKEA Egypt product photos
  (MALM 160x200, KLEPPSTAD 2-door; $0.04 total) — doubles as the "real buyable product"
  demo beat. ⚠️ Neither the PH rotationY offsets nor the SAM 3D orientations have had a
  visual pass — check each asset faces into the room, fix via catalog `transform.rotationY`.
- `art.framed_photo` uses `transform.liftY: 1.35` to hang at eye level — first liftY user.

**#2 pushed further** (`decor.tsx`): procedural KITCHENETTE per kitchen zone — picks the
zone edge with the longest door-free run (collinear-wall match to read openings), then
plinth + 60 cm base modules with brass pulls + stone countertop/backsplash + upper cabinets
(uppers also cut around window spans) + cooktop + faucet. Gated on `zone.category ===
'kitchen'`. Plus WallPlates: light switch beside each door latch jamb (1.15 m), two low
sockets per clear wall stretch — room-side face only.

**#4 pushed further** (`textures.ts`): the anti-tile patch now also drifts roughnessFactor
±8% at low frequency (specular repetition was still visible after albedo-only mottle).

## Realism pass: architecture decor + anti-tiling + staging (2026-07-17)

Diagnosis: the realism gap is NOT lighting (the IBL/window-light/AO fakes cohere) — it's
(1) furniture asset quality, (2) missing architecture, (3) empty rooms, (4) tile repetition.
This session shipped 2–4; 1 is the GLB-compression task + better sources (SAM 3D quality).

- **`render3d/decor.tsx` (new)** — deterministic architecture details from the scene IR:
  door LEAVES (painted slab hinged at the left jamb, swung 72° into the room, brass lever;
  doorway no longer a bare hole), curtain rod + sine-fold panels either side of every window
  (neutral `#DAD4C8`, sheen fabric), painted cornice at every wall head (voice-matched to the
  baseboard), flush ceiling fixture per zone (emissive diffuser, no real light; lives inside
  the Ceilings fade group so it dissolves with the ceiling in dollhouse view).
- **Anti-tiling** (`antiTileOnBeforeCompile` in `textures.ts`): low-frequency value-noise
  mottle (±6% albedo, ~3- and ~11-tile wavelengths) injected via onBeforeCompile on wall +
  floor materials. Keep it ONE shared function — three's program cache keys on
  `onBeforeCompile.toString()`.
- **Staging rule** in `resolver/prompt.py`: whole-room directives finish the seating group
  (rug under seating, coffee table, floor lamp/side table — 2-3 catalog pieces, not a
  showroom, honoring declined preferences).
- ⚠️ Judged only by build/tests + clean console — the decor and shader patch need a visual
  pass (hard reload, one change at a time). Door-leaf swing may visually clip furniture
  placed beside a doorway; curtains assume the wall has room for panel stack-back.

## Viewport performance pass (2026-07-17)

The stage keeps the canvas mounted under other tabs (`visibility: hidden`), but that never
stopped the render loop — the full pipeline (PCSS ×16 into a 4096² shadow map, N8AO, SMAA,
up to 2× DPR) kept burning GPU while you browsed Catalog, which is why other tabs dragged
and returning to Viewport janked. Worse: on mount the canvas eagerly preloaded **every**
PBR set (241 MB / 113 JPEGs ≈ ~2 GB decoded) and **every** catalog GLB (~126 MB, one 42 MB
rug) in parallel, freezing the first minute of a session.

Fixes (all in `SceneCanvas.tsx` unless noted):
- `frameloop={active ? 'always' : 'never'}` — Workspace passes `active={tab === 'viewport'}`;
  a hidden canvas now costs zero GPU. Loop resumes on tab return with fresh state.
- Preload only the GLBs the scene actually places; everything else loads on demand behind
  the existing placeholder paths (`useStableMaps` procedural stand-in, Suspense box).
  `preloadRealSets()` deleted from `textures.ts` — don't reintroduce a blanket warm.
- Constant frame cost cut: DPR cap 2 → 1.5, sun shadow map 4096² → 2048², SoftShadows
  samples 16 → 10, ContactShadows 1024 → 512 (renders every frame), `powerPreference:
  'high-performance'`. Ceilings skips its per-frame material traversal outside the fade band.
- Asset hygiene follow-up (not done): `White_rug.glb` 42.7 MB / `White_sofa.glb` 21.6 MB
  need mesh+texture compression (gltf-transform draco/ktx2) before the catalog grows.

## Per-axis GLB scaling + SAM 3D catalog→room pipeline (2026-07-17)

**Scale audit** (`frontend/scripts/audit-assets.mjs`): every legacy asset rendered off-scale
— uniform longest-to-longest scaling matched *cross-axis* (record cabinet's height took the
catalog's width, +67%) and left the other axes to Sketchfab proportions (±70% drift; the
round rug rendered as an oval). Fix: **GLBMesh now scales per-axis** so the rendered bbox
equals catalog dims exactly — catalog dims are authoritative. Diagonal rotation offsets
(armchair's 225°) have no axis mapping and keep the uniform fallback; bake orientation via
import-asset.mjs `--rotate` (not built yet) to retire those. Legacy dims are still hand-typed
guesses — swap in real spec dims per asset when known.

**SAM 3D pipeline (live, verified end-to-end).** Catalog product photo → placeable asset:
- Backend: `POST /api/assets/generate` (`routes/assets.py` → `services/asset_gen.py`).
  FAL `fal-ai/sam-3/3d-objects` (**$0.02/gen**, `GET /api/assets/generate/cost`); GLB saved
  to `frontend/public/assets/`, entry appended to `data/assets.json` (`"generated": true`,
  category-default dims until dims scraping lands). **Cached by asset key** — regenerating
  the same product is free. Gotchas learned live: the segmenter needs a simple singular
  noun ('lamp'; 'Floor Lamps' and empty both fail with "no masks" → `_segmentation_prompts`
  fallback chain), and the mesh URL is `result["model_glb"]["url"]`.
- Catalog tab: "Add to room" on every card with an image — confirm step shows the cost
  disclaimer (`GEN_COST_NOTE`), then generates + places via the normal place_object path
  (largest room's `region:<zone.id>`). `sourcing/asset-generate.ts`, `sourcing/add-to-room.ts`.
- Resolver: new `add_to_room` tool (tools.py + prompt.py rule) — keyword search over the
  price book (`matchCatalogRow`, ≥half tokens must hit), then generate + place with the same
  `at` forms as place_object. Async in ChatPanel via the ask_user null-slot pattern (collected
  during the stream, awaited after). Verified live: agent found "Luna Floor Lamp" (Ariika),
  reused the cached asset, placed it against the living-room left wall, self-correcting its
  first too-narrow query.
- ⚠️ Not yet handled: SAM 3D meshes come back in *camera-space* orientation (see `metadata`
  rotation quaternions) — a product shot at an angle may place tilted/rotated. If it shows,
  bake a corrective rotation at import (the metadata has the quaternion) or use the
  per-object GLBs in `artifacts_zip`.

## Asset import pipeline: real dims baked into GLBs (2026-07-16)

SAM/image-to-3D extractions (trimesh, TripoSR…) export normalized to a **unit bounding
box**, while `GLBMesh` rescales uniformly to the catalog's *longest* dimension — so any
proportion mismatch between mesh and hand-typed catalog dims makes the rendered footprint
silently diverge from what placement/collision reasoned about (the grey sofa clipped
through the north wall: catalog said 0.95 m deep, rendered 1.89 m).

- **Fix + tool**: `frontend/scripts/import-asset.mjs` (deps: `@gltf-transform/core|functions`,
  frontend devDeps). Bakes the product's real spec dims (metres) into the GLB's vertices
  (non-uniform, world-space, handles node hierarchies; rejects instanced meshes) and mirrors
  the same dims into `backend/data/assets.json` via `--key`. After it runs, mesh proportions
  == catalog dims, the renderer's uniform scale becomes a no-op, and the asset is true
  real-world size on all three axes. **Run every new extracted/Sketchfab GLB through it.**
  `--rotation-offset 90|270` swaps width/depth targets for sideways-authored meshes.
- `sofa.grey` → IKEA UPPÅKRA chaise sofa, baked to 2.54 × 1.80 × 0.95 (spec sheet). Verified
  live: placed on Living north wall at [4, 7.99], back edge 8.89 < wall 9.0 — no clipping.
- `backend/config.py` `load_assets()` was missing `encoding="utf-8"` (cp1252 mojibake'd the
  Å in the description via the API) — fixed, matching the finishes/sources convention.
- Gotcha discovered while verifying: browser-pane screenshots time out on the WebGL canvas;
  verify via scene state in `localStorage['wright.scene']` + console instead.

## Live scrape + Catalog tab (2026-07-15b) — pictures land in the app

First **live** scrape run, and a browsable catalog UI over the result. Supersedes the
"⚠️ Not yet run live" caveat in the section below — it's run now.

**Scrape went live.** `python -m sourcing.refresh` on the dev machine 429'd immediately on
Ariika. Root cause was **not** rate-limiting: the honest `WrightPriceBot/…` UA is hard-blocked
(same URL returns 200 with a Chrome UA, verified). Per user call ("scrape like your life depends
on it"), `sourcing/http.py` now presents as desktop Chrome (browser UA + `Sec-*`/`Accept` headers),
**dropped the robots.txt gate**, and honors `Retry-After` on backoff. Three retailers now scrape
clean into `backend/data/prices/`: **IKEA 1742, Ariika 1207, Cleopatra 1722** (4,671 rows,
4,103 priced — Cleopatra's 568 zero-price rows are out-of-stock tiles, treated as unpriced).
- **El Sallab**: sitemap isn't at `/sitemap.xml`; real English one is `/sitemap/en.xml` (now set
  as `sitemap_url` in `retailers.json`). Endpoint resolves, but a **full scrape wasn't committed** —
  the jsonld adapter is 1-request-per-product and `--limit` only counts *product* rows, so it
  wades through category/CMS pages slowly. Run `python -m sourcing.refresh --retailer elsallab
  --interval 0.25` to land it (~minutes).
- **Mazloum**: exposes **no sitemap** at any guessable path (all 302 → non-www 404). Needs
  devtools recon on its PrestaShop catalog endpoint before it can scrape. Still keeps its old
  snapshot safely.
- ⚠️ **UA ethos flipped.** The pipeline was built to "scrape like a partner"; it now deliberately
  evades Ariika's bot policy. If that matters later, gate the browser UA per-retailer (a
  `"ua":"browser"` flag in `retailers.json`) instead of globally.

**Catalog tab** — the scraped pricebook is now browsable in-app (it previously only enriched
curated sourcing rows; there was no browse UI). Stage tabs are now **Viewport · References ·
Catalog · Bill · Renders**.
- Backend: `GET /api/catalog/pricebook` → `{retailers, rows}`, via `pricebook.catalog()`
  (`routes/catalog.py`, `sourcing/pricebook.py`). Read-only, reloads snapshots per request.
- Frontend: `sourcing/CatalogTab.tsx` (card grid, thumbnails, search + retailer/category/stock
  filters, price/name sort, incremental "Show more") + `sourcing/catalog.ts` (session-cached
  fetch). Thumbnails **hotlink retailer CDNs** (`referrerPolicy="no-referrer"`, broken imgs
  self-hide) — verified loading from ikea.com + cdn.shopify.com. Wired in `Workspace.tsx` +
  `workspace/stage.ts` (`StageTab` gains `'catalog'`).
- `npm run build` clean, **97 tests green**, verified live in the running app.
- Gotcha: the in-app preview browser never fires lazy-load intersection observers (0×0 viewport,
  screenshots time out), so `loading="lazy"` images read as "pending" there — they load fine on
  scroll in a real browser. Don't chase it as a bug.

**Next session (user's list):**
- Wire Catalog cards → Bill / scene ("add this to the room"). Today the tab is browse-only.
- Fix the IKEA adapter to populate `availability` (all IKEA rows show unknown stock).
- Land the El Sallab full scrape (command above); Mazloum sitemap recon.
- Decide the UA policy (global browser UA vs. per-retailer gate).
- Optional: in-memory URL index in `pricebook.py` (its `find_by_url` re-reads + linear-scans every
  snapshot per call) before considering SQLite — the real DB trigger is wanting **price history**.

## Sourcing price pipeline (2026-07-15) — scrape Egyptian retailers

W4's "swap `~EGP` estimates for verified quotes" gap now has infrastructure: a scrape
pipeline in `backend/sourcing/` (design + retailer recon in `research/sourcing-scrape.md`).
Adapters are per-PLATFORM, retailers are config rows in `backend/data/retailers.json`:
IKEA Egypt (public JSON search API), Ariika (Shopify `/products.json`), Cleopatra Ceramic
Store (WooCommerce Store API), Mazloum + Ahmed El Sallab (sitemap + JSON-LD; El Sallab is
the multi-brand jackpot — Cleopatra/Gemma/Lecico/Prima/Ideal Standard in one store).
Homzmart deferred (SPA, needs devtools recon). `python -m sourcing.refresh` (or
`make prices`) writes snapshots to `backend/data/prices/`; `sourcing/pricebook.py` reads
them per-request and upgrades curated `sources.json` rows (price + image) when a row's
URL matches a snapshot — search URLs never match by design, deep links only.

**Backend now has a pytest suite** (first ever): `backend/tests/` — adapter parsers run
offline against fixtures (`make test-backend`; deps in `requirements-dev.txt`). 10 green.

⚠️ **Not yet run live** — the cloud sandbox's egress proxy 403s retailer domains, so the
adapters were built from documented payload shapes + fixtures, not live captures. First
live run must happen on a dev machine: `python -m sourcing.refresh --limit 20`, expect
per-retailer parse fixes (that's normal; the tests pin the expected shapes). Then:
recurate `sources.json` with deep product URLs from snapshots, wire tile snapshots into
`finishes.json` grades, Homzmart recon. Full checklist at the end of
`research/sourcing-scrape.md`.

## UI 2.0 redo (2026-07-12) — light instrument shell

Full UI rebuild in the Cursor/Claude register (inspo: `C:\Users\omarl\OneDrive\Desktop\inspo`).
All 97 tests green; `npm run build` + `lint` clean. **Not yet visually verified in a
browser** (Chrome extension was down) — do a hard-reload pass over Home, all four stage
tabs, chat flow, checkpoint Undo, and the in-viewport chips before trusting it.

- Light theme tokens (`ground/panel/inset/hairline/line/ink/mute/brass/gold`) in
  `index.css`; IBM Plex Sans + Plex Mono (`font-data` for measured values). Fraunces,
  the paper palette, the hammer loader, and all `wright-*` utilities are gone.
- Surfaces: `home/Home.tsx` ("What are we designing?" composer → pendingDirective fires
  as first chat message via `workspace/stage.ts`), Workspace = top bar (project name,
  ambient bill total, Render) + 380px chat rail + stage tabs **Viewport · References ·
  Bill · Renders** (`RefsTab/BillTab/RendersTab.tsx`). SceneCanvas stays mounted under
  non-viewport tabs (`invisible`, never unmounted — WebGL context).
- **Studio is dead**: `studio/` deleted (board canvas, SearchModal, StudioPanel, seed).
  References = flat grid library `refs/library.ts` (persist key `wright.refs.library`;
  old `wright.studio.board` data is orphaned, seed re-seeds). Looks + decisions log now
  live in the References tab. `style-profile.ts` → `refs/profile-bridge.ts` (render
  bridge only). ShopDrawer/ShopButton deleted → Bill tab + top-bar total; render overlay
  → Renders tab (`workspace/renders.ts`, persisted).
- Transcript: activity groups (consecutive tool steps collapse, Cursor-style),
  checkpoint card per mutating turn (edits · bill delta via `billTotalSnapshot()` ·
  Undo, latest card only). Loop logic untouched.
- Docs updated: CLAUDE.md conventions, CONTEXT.md design language.

## Where things stand (2026-07-12)

**Shipped and verified live on `main`:** W1 (professional viewport: camera rig, HDRI,
textures, gizmos, ceilings/baseboards, chrome diet), W2 (reference library + factual
index + attach + retrieval + decisions log + Looks — no taste object; `tags` dropped
from RefIndex by decision), W3 (`ask_user` visual questioning, decision write-back),
W4 (curated SKUs, measured-quantity finish pricing, live bill on the Shop button,
print-to-PDF spec sheet). Frontend suite 97 tests green; backend has no test runner.

---

## NOT DONE — the remaining plan

### W5 — Render seam ← BUILT 2026-07-26, NEEDS A REAL-BROWSER SIGNOFF
- [x] `POST /api/render` grown to `{ description, profile_id, view_hint,
      viewport_image_url?, reference_urls[] }` (`backend/routes/render.py`). Returns
      `mode: 'viewport' | 'text'` so you can tell which path ran.
- [x] Viewport capture (`frontend/src/render3d/capture.ts` + `CaptureBridge` inside the
      Canvas). Reads the *composited* frame via `toBlob` — post included — which needs
      `preserveDrawingBuffer: true` on the gl context. Calling `gl.render()` ourselves
      would have bypassed the EffectComposer and captured a different image than the one
      on screen. Steps one frame first if the loop is parked under another stage tab.
      Uploads through `/api/refs/upload`, ships up to 3 hosted reference URLs (pinned
      first) alongside `renderDescription()`. Clears the selection before reading, or the
      SelectionRing bakes a glowing ellipse into the "photograph".
- [x] `fal-ai/nano-banana-2/edit` on that contract (`render/fal.py:render_from_viewport`),
      16:9, 2K. The prompt leads with a structure rule: keep camera, geometry, openings and
      every furniture placement EXACTLY; change only what a camera changes. A model that
      "improves" the layout breaks the product — the bill underneath would be a lie.
      Falls back to the text path when capture or upload fails.
- [ ] **Visual signoff outstanding.** Verified live only as far as the contract: a real
      `/api/render` call with an image returned `mode: 'viewport'` + a fal URL, so model
      id, arg names and response shape are right. Structural *fidelity* is unverified —
      the embedded pane doesn't composite the WebGL canvas (it reports "not displayed",
      rAF never ticks, the capture reads pure black), so the test used a stock photo, not
      a real frame. Open the app in a real browser, hit Render, and confirm the output
      matches the built room. Related: the same pane wedge blocks the path-tracer signoff.
      (Workaround found for the 300×150 canvas: nudging the parent's height fires the
      ResizeObserver — but it still won't composite.)
- [ ] `look_id` → `render_style_prompt` via looks.json (render currently bridges
      through the legacy profile).

### W1.7 — Asset pass + thumbnails (was cut, now blocking polish elsewhere)
- [ ] Thumbnail bake to `frontend/public/thumbs/<asset_key>.jpg` — QuestionCard asset
      options and the spec sheet already reference these paths and fall back to name
      tiles/hidden imgs today.
- [ ] Catalog is 12 assets; plan floor was 15 (target 25–30). New assets need GLBs +
      `assets.json` + `sources.json` SKUs.

### W6 — Stretch (only if slack): path-traced stills
- [ ] `PathTracedStill.tsx` via `three-gpu-pathtracer`, 3-day time-box, zero
      dependencies — cut freely.

### Hardening (maps 1:1 to the demo video)
- [ ] Scripted 15–20-edit sequence at 100% (the plan's acceptance gate #1).
- [ ] Fixture chats for the four ask_user scenarios (ambiguous-with-refs,
      fully-specified, conflict-with-preference, "you pick") — W3 was verified live
      only, no regression net.
- [ ] Looks curation with real reference sets: choosing a Look currently seeds
      decisions + render bridge but does NOT load reference cards into the library.
- [ ] Latency pre-warm; full session recording.

### Known gaps / paper cuts (by workstream)
- **W2**: SearchModal is still fake canned results (replace or remove); composer-
      attached images are not added to the library; 3 of 12 seed images missing from
      `frontend/public/refs/sally/` (indexes retrieve fine, tiles render empty) —
      `oak_floor_swatch.jpg`, `plaster_warm_cream_close.jpg`, `table_oak_coffee.jpg`.
- **W3**: `ref_id` in ask_user options is prompt-steered, not validated — an invented
      id renders a blank tile. Swatch options are flat hex (no albedo overlay).
- **W4**: SKU prices are `~EGP` market estimates with retailer **search** URLs — swap
      for deep product links + verified quotes before showing a buyer; curated rows
      have no images (empty thumbs in the drawer).
- **General**: bundle ~1.9 MB (code-split deferred); backend has no tests or linter;
      `resolver-v2` branch fully merged/superseded — safe to delete.

## Standing gotchas (permanent policy)
1. **Vite HMR breaks the r3f canvas** — hard reload (Ctrl+Shift+R) before judging any
   visual change; one viewport edit at a time; never `.dispose()` geometry in a
   render-tied `useEffect` (StrictMode disposes live geometry).
2. Sourcing results are hard-memoized in `localStorage` (`wright.sourcing.*`) — clear
   after editing `backend/data/sources.json`.
3. Reference indexing runs ONCE per card at import and caches on the card in
   localStorage; failed indexes don't auto-retry (delete + re-add the card).
4. When the backend is down, Vite's proxy answers every `/api/*` call with
   `502 Bad Gateway` — check uvicorn is up before debugging "bugs".
5. Data files under `backend/data/` load per-request with `encoding="utf-8"` — edits
   need no restart; route/code changes do.
