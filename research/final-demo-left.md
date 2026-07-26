# Final demo — what's left (handoff, 2026-07-26)

Reconstructed from the previous session's transcript (the doc requested at the end never got
written — the session hit its limit first). Scope: get to a filmable YC demo.

**Ground rule from that session:** build it all, fake/mock the parts that aren't perfect.
The old `research/demo-script.md` is **outdated — do not follow it.** The demo gets rebuilt
from scratch around the floor-plan-import opening and the drawing-set reveal.

---

## Done (committed)

- `9eb83fe` · `91ec1e8` · `1a71e06` — the **construction drawing set**: 6 sheets compiled from
  the scene IR (architectural, demolition, electrical, ceiling, plumbing, furniture), with real
  schedules, per-room circuits `P-1…P-4`, panel schedule DB-1, hex keynotes, notes blocks, and
  furniture glyphs tagged `F-01` against a schedule (names off the plan — the fix for
  "jumbled words"). Total EGP 170,482 of real scraped rows.
- New **demo floor plan** (`frontend/src/scene/demo-template.ts`): 11×8 m, 88 m², every room a
  rectangle, 11 m open north elevation as the hero room. Kitchen ships **closed** so the
  demolition beat (10.4 m² living/kitchen divider) is the real Cairo fit-out move.
- `8dc39b8` — **Drawings tab** wired into the stage.
- `3d804cd` — **Floor plan import**, the opening beat. Overlay: scan pass, staged extraction
  steps, rooms + areas found, confirm gate. The extractor is deliberately **staged/faked** —
  `stagedExtractor` ignores the image and returns the prepared demo flat. Verified live: plan
  in → 4 steps → 6 rooms → confirm → Unit 402, 11 walls, 6 zones.
  ⚠️ Never describe this as working on arbitrary plans.
- W7 annotations verified live; wall-mounted-kind-in-a-room bug fixed.
- GLB assets optimized 1.1 GB → 211 MB, normals computed.

## Uncommitted, needs a decision

93 paths dirty in `frontend/public/assets/` — 12 modified GLBs (the optimization pass) plus
~80 new product GLBs. Plus `frontend/public/assets/.pre-optimize/` (**597 MB** of originals)
which should be gitignored or deleted, not committed. Current tree: 211 MB assets + 597 MB
backup = 808 MB.

---

## Remaining work, in the session's own priority order

### 1. Render from walk view — **BUILT 2026-07-26, needs a real-browser signoff**
Viewport capture → `/api/refs/upload` → `POST /api/render` with `viewport_image_url` +
reference URLs → `fal-ai/nano-banana-2/edit`. See the W5 section of `HANDOFF.md` for the
detail and the reasoning.

**What's verified:** the contract. A live `/api/render` call with an image came back
`mode: 'viewport'` + a real fal URL — model id, arg names and response shape are correct.

**What's not:** structural fidelity. The embedded verification pane never composites the
WebGL canvas, so the capture reads black and the test had to use a stock photo instead of a
real frame. **Open the app in a real browser, hit Render, confirm the output is the room you
built** — not a prettier different one. If it drifts, tighten `_STRUCTURE_RULE` in
`backend/render/fal.py`; that string is where the fidelity lever lives.

### 2. Visual fixes
- **Orange cast** — diagnosed as *not a bug*: `SceneCanvas.tsx:936`, a set `scene.timeOfDay`
  overrides the lighting preset entirely. `DEMO_SCENE` ships `lighting:'midday'` with
  `timeOfDay` unset, so the new flat is already correct. Confirm on a hard reload.
- **Gold ellipse on the floor** — also not a bug: `SelectionRing` (`SceneCanvas.tsx:655`),
  the hover cue. Move the mouse before filming.
- **Dashed lines in the viewport** — undiagnosed. The embedded browser pane won't composite
  the WebGL canvas (stuck at 300×150 — the wedge documented in HANDOFF), so this needs a
  **zoomed crop from a real browser** before it can be fixed.
- **Rug-on-sofa** overlap — reported, not yet chased.

### 3. Poly Haven meshes
Biggest look upgrade, most open-ended. Explicitly **first to cut**.

### 4. The demo script itself — rebuild from scratch
Not written yet. Shape the session converged on:

> floor plan in → electrical / plumbing / removals → finishing → furnishing → sourcing →
> spec + payment → **"build with one click."**

The drawing set is now the most impressive thing Wright does — the arc should be
*"talk to the room → hit Drawings → out comes the set"*, with the drawing reveal as the
**centrepiece, not an epilogue.** Positioning line the user liked: *building has never been
this fast/easy* — "coding agents for architecture and design."

### 5. Filming
Undecided and unstarted: talk-over vs. silent, launch-video vs. user-guide register, capture
tooling. Nothing recorded.

---

## Known gaps that survive from the old plan (still true)

- `swap_object` matches only the most-recently-placed item of a key — should swap all, or
  scope by region.
- Budget "make it cheaper" turns drop the bill only modestly and accumulate duplicate
  dressing pieces; the budget path should be allowed to **delete** surplus, not only swap.
- Path tracer is built but `enabled: DEV` — never got a visual signoff of a lit traced frame.
  Needs a real-browser pass before it can appear in a demo.
