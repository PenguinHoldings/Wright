# Handoff — Wright

Read with `CLAUDE.md` (stack/commands) and `CONTEXT.md` (product). The build plan is
`research/final-mvp-plan.md` (W1–W6); this file tracks **what remains** against it.
Verify recipe: `.claude/skills/verify/SKILL.md`.

## UI 2.0 redo (2026-07-12) — light instrument shell

Full UI rebuild in the Cursor/Claude register (inspo: `C:\Users\omarl\OneDrive\Desktop\inspo`).
All 97 tests green; `npm run build` + `lint` clean. Visually verified live (2026-07-13):
Home, Viewport (dollhouse renders; screenshots can catch a pre-paint black frame — zoom
to confirm), References grid, Bill tab, and a live chat turn producing an activity group
+ checkpoint card with Undo. Renders tab + checkpoint-Undo click not yet exercised.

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

## W9 — Floor plan import (2026-07-13, first cut live)

Plan: `research/floorplan-import-plan.md`. Verified end-to-end on a real Nawy plan
(`research/floorplan-corpus/HydePark_1.png`): Home → Import floor plan → VLM read (all
12 rooms + printed dims correct) → review UI → "Build the unit" → real 3D scene with
derived walls/windows/doors, waypoint chips, and a live bill off the imported areas.

- Backend `routes/floorplan.py` — `POST /api/floorplan/import` { image_url } → PlanRead
  (rooms + printed dims + 0-1000 boxes, doors, windows). VLM does semantics ONLY
  (labels/OCR/boxes, gemini-2.5-flash via fal, same pattern as refs/index).
- Frontend `scene/from-plan.ts` — deterministic compile: median-area scale solve
  (orientation-invariant), Manhattan edge snap (tol 0.22 m), wall derivation by
  two-sided coverage sweep (interior vs exterior), opening snap + connectivity
  fallback (every non-circulation room gets a door). 8 tests in `from-plan.test.ts`.
- `home/import-store.ts` + `home/ImportReview.tsx` — the confirm gate: boxed rooms over
  the source image, editable names/categories, measured m² total, Build resets
  chat/undo/renders and reloads into the workspace.
- Corpus: `research/floorplan-corpus/` (2 Hyde Park plans + hand-read ground-truth.json).
- Iteration 2 (same day, after Omar's live test found the read weak): model upgraded
  gemini-2.5-flash → **gemini-2.5-pro**; prompt restructured (enumerate every printed
  label first — corridors/lobbies/terraces are errors to miss; boxes hug wall lines);
  **L-shapes** supported via same-name multi-part entries → `groupParts` + `unionOutline`
  in from-plan (no wall between parts of one room, true rectilinear zone polygon);
  review gate is fully editable (drag boxes, corner-resize, edit printed dims → live
  rescale, add missed rooms). 110 tests green.
- Iteration 3 (Omar's call: "just have the user trace and label"): import is now
  **tracing-first** — the editor opens on the plan immediately (no waiting on a model);
  drag on empty plan traces a new room; the VLM read runs in the background as a
  prefill ONLY (discarded once the user touches anything; doors/windows still merge in).
  Build gate requires ≥1 room with printed W×D typed (scale solve needs an anchor).
  ⚠️ `google/gemini-2.5-pro` on fal's deprecated any-llm/vision router is BROKEN
  (silently ignores the image — returns unrelated prose). Flash routes fine and reads
  labels/dims near-perfectly with the restructured prompt (plan 2: 10/10 rooms + dims);
  its BOXES are what's weak, which tracing makes moot. Stay on fal (credits).
- Known gaps: no vector-PDF path yet; scoring harness not yet scripted against
  research/floorplan-corpus/ground-truth.json.

## Where things stand (2026-07-12)

**Shipped and verified live on `main`:** W1 (professional viewport: camera rig, HDRI,
textures, gizmos, ceilings/baseboards, chrome diet), W2 (reference library + factual
index + attach + retrieval + decisions log + Looks — no taste object; `tags` dropped
from RefIndex by decision), W3 (`ask_user` visual questioning, decision write-back),
W4 (curated SKUs, measured-quantity finish pricing, live bill on the Shop button,
print-to-PDF spec sheet). Frontend suite 97 tests green; backend has no test runner.

---

## NOT DONE — the remaining plan

### W5 — Render seam ★ next up (demo-critical)
The Render button still calls text-only `fal-ai/flux/dev` from a scene description —
no viewport image, no references, so photoreal output drifts from the built room.
- [ ] Grow `POST /api/render` to `{ description, viewport_image_url?, reference_urls?,
      camera?, look_id }` (`backend/routes/render.py`) — the swappable contract for the
      co-founder's pipeline.
- [ ] Viewport capture: store gl/scene/camera refs via `onCreated` in `SceneCanvas.tsx`;
      on render, `gl.render()` then `toBlob()` synchronously; upload via the existing
      `/api/refs/upload`; ship URL + top pinned/attached reference URLs +
      `renderDescription()`.
- [ ] Fallback integration on the same contract: `fal-ai/nano-banana-2/edit` with the
      viewport image + references (the tested winner — see
      `memory/feedback_nano_banana_best_model.md`). ~1 day once the contract exists.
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
