# Wright — Ground-Up Rework Plan

**Date:** 2026-09-26 · **Status:** proposal, pre-build · **Supersedes:** every older plan in `research/`, `HANDOFF.md`, `PASCAL-*.md`, `DEPLOY.md` as product direction (they remain as reference for infra details).

> **Segment:** upper-class, Westernized Egyptian buyers — English-only, like efreshli.
>
> Pick your unit, pick a look, set a budget — get a finished design, photoreal renders, and a spec any contractor can quote and build from.

This document is the input for the build "goal prompt". It is grounded in the code as it exists on `pascal-deploy-proof` (Sep 19) and the original Wright scene code (`frontend/src/scene/`), not in the older docs.

**Branching:** the rework lives on `rework`, branched from `main` so `main` becomes the trunk again (the Aug 27+ branches `deepseek`, `experiemnts/fork`, `pascal-deploy-proof` share no history with `main` and can't be merged). The build starts by clearing the old July app on this branch, then **porting kept modules by path** from `pascal-deploy-proof` (including its `frontend/src/scene/` layout modules; §4 lists exact paths) — no branch merges, no carried-over scaffolding.

---

## 0. What changed and why

Six months of work produced a capable engine and zero users. Three lessons drive this rework:

1. **Distribution was never built.** Execution is cheap now; the product must be shaped around how it spreads (shareable outputs, compound-level reuse, mobile, WhatsApp).
2. **The model was asked to be a designer from scratch** — placing furniture tool call by tool call in 3D space it could only read as text. Commit history shows the symptoms: composition metrics that pushed toward scattering, self-review praising furniture that was never placed, an eval that measured correctness but never beauty. Taste had nowhere to live after the "no taste object" decision (July).
3. **The UI grew as a pro tool** (Pascal editor, six tabs, toolbars, gizmos) for a user who is a homeowner, not a designer.

Scope decision (Sep 26): **software only.** Wright guarantees the plan; contractors guarantee the work. Execution (partner contractors, guided verification) comes later, as referral and software, never as a managed-ops promise.

---

## 1. Product principles

1. **The spec is the product; the render is the hook.** Success = a homeowner hands the Wright document to a contractor and gets a quote against it.
2. **Taste lives in data, not in the model.** Humans author looks; the model chooses among good options and never invents from nothing. Nothing the model outputs can be ugly because every option it can pick is pre-vetted.
3. **Configurator, not editor.** The user makes a few big choices (unit → look → budget) and refines by swapping within curated options. No free-form 3D editing on the default path.
4. **3D is the stage, renders are the souvenir.** The user's own unit, live in 3D (Pascal's viewer, no editor chrome), is where every choice lands instantly — the way a car configurator works. Photoreal renders are the "take a picture" moment: what goes in the Design Book and on WhatsApp. The 3D scene is also what guarantees renders match the real plan and real products.
5. **Mobile-first, English-only, WhatsApp-native.** The target is the upper-class, Westernized segment (the same one efreshli serves in English only). Homeowners live on phones; every output has a share link with a render preview.
6. **Fit-out, not furnishing.** Floors, walls, ceilings, bathrooms, kitchen, doors, lighting — then furniture. This is what separates Wright from efreshli.
7. **One screen, one decision.** Anti-slop rule for all UI (see §5).

---

## 2. The design engine — how Wright actually designs

### 2.1 The pipeline

```
Plan (unit geometry)  ×  Look (human-authored)  ×  Grade/Budget  ×  Preferences
            │                    │                       │               │
            └──────────── compile (deterministic) ───────┴───────────────┘
                                   │
                               Design  (a small JSON of choices)
                                   │
          ┌────────────────┬───────┴────────┬──────────────────┐
        Scene (3D)       BOM (priced)     Spec (written)     Renders (per room)
```

**A `Design` is a list of choices, not a 3D scene.** The scene, bill, spec and renders are all *compiled* from it. The LLM edits choices; it never moves meshes.

```jsonc
// Design (the only thing the user/agent edits)
{
  "plan_id": "mivida-typeB-3br",
  "look_id": "warm-minimal",
  "grade": "super_lux",              // lux | super_lux | ultra_super_lux
  "budget_egp": 850000,
  "rooms": {
    "living": {
      "layout_id": "living-L-sofa-tv-north",
      "finishes": { "floor": "porcelain-oak-60x120", "walls": "silk-warm-white", "ceiling": "gypsum-cove-led" },
      "furniture": { "sofa": "ikea:19508857", "rug": "…", "coffee_table": "…" },
      "overrides": { "furniture.sofa": { "grade": "ultra_super_lux" } }
    }
  },
  "preferences": { "warmth": 0.7, "notes": ["big family, durable fabrics"] }
}
```

### 2.2 Looks (the taste layer — human-authored)

A **Look** is a complete design system for an apartment, authored once by a real designer (you or a paid Egyptian interior designer — their name on it is credibility and distribution).

| Field | Content |
|---|---|
| `id`, `name`, `story` | e.g. "Sand & Linen" + one-line story |
| `palette` | 5–7 colours with roles (base, secondary, accent, wood, metal) |
| `finishes[surface][grade]` | 2–3 vetted options per surface per grade: floor, walls, ceiling, wet-area wall/floor tile, kitchen (fronts, counter, backsplash), doors, sanitaryware, lighting fixtures |
| `furniture[room][slot][grade]` | 2–4 vetted SKUs per slot per grade (sofa, rug, coffee table, bed, wardrobe, dining…) |
| `rules` | never-together pairs, max accent count, metal finish consistency, lighting temperature |
| `references` | 6–10 hero images that define the mood (render guidance) |
| `render_style` | prompt fragment + reference set for the image model |

**Launch set:** 4 looks × 3 grades — defined in **`LOOKS.md`** from market research: **Sand & Linen** (warm modern, default), **Quiet Luxury**, **Neo-Classic**, **Boho**. Grades use the Egyptian market's own vocabulary: **Lux / Super Lux / Ultra Super Lux** (no economy tier for this segment).

Looks replace today's `backend/data/looks.json` (3 thin entries) and `profiles.json` (merged in).

### 2.3 Layouts (the spatial layer — templates + rules, not free placement)

- **Per unit type, art-directed once.** Compound units repeat. For each digitized unit type, lay out each room once per layout variant (e.g. living: "L-sofa facing TV north" / "two sofas facing"). This is exactly what `frontend/src/scene/curated-layout.ts` already does for the demo flat — promote it from demo hack to the core mechanism, keyed by `plan_id` + `layout_id` with **slots** (`sofa`, `rug`…) instead of fixed asset keys.
- **Rule-based fallback** for arbitrary plans: `schemes.ts` (rule-based furnishing) + `kitchen-layout.ts`, validated by `placement.ts` / `collision.ts` / `obstacles.ts` (door swings, clearances).
- Slots carry a size envelope. Swapping a sofa checks that the SKU fits the slot's envelope; if not, the option is hidden, not offered.

### 2.4 The model's three jobs (and only these)

| Job | When | Input → Output |
|---|---|---|
| **Interpreter** | Onboarding, uploaded photos, free text | Refs/text → preference vector + ranked look recommendation with a one-line reason |
| **Editor** | "Make it warmer", "cheaper bedroom", "I hate grey" | Request → a small set of **choice edits** from a closed tool surface (§2.5) → shown as a before/after proposal |
| **Writer** | Spec generation | Design → English spec prose, rationale per choice, contractor notes |

The model never places geometry, never invents SKUs, never computes prices.

### 2.5 New tool surface (~8 tools, down from 50)

```
recommend_look(preferences)                      → ranked looks
set_look(look_id)
set_grade(scope: all|room, grade)
swap(room, slot_or_surface, option_id)           # option_id must come from list_options
list_options(room, slot_or_surface, filter?)     → vetted options within the look/grade
set_layout(room, layout_id)
fit_budget(budget_egp, priorities?)              → deterministic optimizer proposes grade mix
ask_user(question, choices_with_images)
```

Deleted from the agent: every `create_/move_/resize_/delete_` wall/zone/slab/ceiling/opening tool, `place_object`, `move_object`, `rotate_object`, `scale_object`, `clear_region`, `measure`, `peek_room`, `set_lighting*`, `set_time_of_day`, gardens, `save/restore_state`. Plan geometry is edited by the user in the plan step only.

**System prompt:** rewrite from scratch, target < 1,500 tokens (today's `resolver/prompt.py` is 711 lines). Content: role (a designer working within the chosen look), the design JSON, the tool contract, tone (short, warm, confident — like a good designer).

### 2.6 Budget fitting (deterministic)

`fit_budget` is plain code: for each line (room × surface/slot), the grade options are known with prices; solve for the mix that hits the budget while respecting user priorities (e.g. "spend on the kitchen, save on bedrooms"). Greedy or small ILP — no LLM arithmetic.

### 2.7 Quality control — measuring beauty for real

- **Hard gates (automated):** every design compiles; every SKU exists and is priced; slots respect envelopes; no rule violations; renders contain the right items (vision check).
- **Taste eval (human):** a golden set of 20 designs (4 looks × 5 unit types). The authoring designer does pairwise A/B review whenever a look or render prompt changes. Keep the existing eval harness pattern (it's good) but add this human tier.

---

## 3. Outputs

### 3.1 The Design Book (the product)

One shareable page + PDF, in English:

1. **Cover** — hero render, unit, look, grade, total.
2. **Per room** — 1–2 renders; finish schedule (surface, product, brand, retailer, qty, unit price, total); furniture list (SKU, retailer, price, link).
3. **Bill of materials** — grouped by trade (flooring, wall finishes, gypsum/ceilings, sanitary, kitchen, doors, lighting, furniture) with quantities from the plan and totals per grade.
4. **Sequence of works** — standard Egyptian fit-out order (demolition → MEP rough-in → plaster → gypsum → tiling → paint → fixtures → furniture), unit-specific.
5. **Contractor quote sheet** — the BOM's labour lines as a table a contractor fills in. This is the "document they can't argue with" and the future contractor-lead hook.
6. **Checkpoints** (v2, the later "guidance" layer) — "before closing the walls, photograph these 5 things."

### 3.2 Renders

- Per room, fixed camera presets per layout (authored with the layout) → consistent and cacheable.
- **Pre-bake** look × unit-type renders for the gallery and look picker (cheap: once per compound unit type, reused by every buyer of that unit).
- Pipeline kept from `backend/render/fal.py`: deterministic 3D capture as load-bearing structure → `nano-banana-2/edit` with the look's references + material swatches. Add: look `render_style`, per-camera presets, a vision check that key items are present.
- Move capture **server-side**: a headless "bake" page runs the same Pascal `Viewer` (it's built for this: `sceneReadyMaxWaitMs`, `disablePostFx` exist for headless bake workers) on the existing `jobs` system, so a render never depends on the user's phone GPU and every render uses the exact authored camera.

---

## 3A. The 3D configurator (Pascal viewer, zero editor)

**Decision:** keep **`@pascal-app/viewer`** (MIT) — it's smoother and better-looking than the original Wright viewport, which lagged. Drop **`@pascal-app/editor`** entirely: no toolbars, no gizmos, no wall tools, no layer panels, no pan/rotate/zoom hint cards. The viewer package is standalone (`<Viewer selectionManager="custom">` + our own camera controls), so this is a clean cut, not a UI-hiding exercise.

### What the viewer already gives us (verified in 1.0.0-beta.5)

| Need | Pascal viewer API |
|---|---|
| Standalone canvas, no editor | `Viewer` component, `selectionManager="custom"`, own `CameraControls` as child |
| Focus one room | `isolate` prop / `ViewerHandle.setIsolated(ids)` |
| Auto-framed hero cameras | `computeHeroFraming`, `heroCameraPose` |
| Dollhouse overview | wall cutout system (dynamic wall hiding by camera) |
| Tap to select an item/surface | `useNodeEvents`, hover/outline styles |
| Walk mode | `GlbWalkthroughController` |
| Capture | `createSnapshotPipeline`, headless bake support |
| Mobile | WebGPU with WebGL fallback (`detectRendererCapability`), `maxFps`, `renderPaused`, `disablePostFx`, KTX2 loader |
| Read-only 2D plan | `ViewerStage` 2D mode (from editor pkg — import only if needed, else our own SVG) |
| Load state | `sceneReadyKey` + `onSceneReadyChange` |

### Interaction model — everything is driven by the app, not by tools

**Three camera states, switched by the app, never by a toolbar:**

| State | What you see | Gestures |
|---|---|---|
| **Overview** | Dollhouse of the whole unit, 45° hero pose, walls cut away | One-finger orbit (clamped azimuth/polar), pinch zoom (clamped), no pan |
| **Room** | One room isolated, hero pose from its authored camera preset | Gentle orbit ±30°, pinch; double-tap = reset pose |
| **Walk** (optional) | First person at eye height | Drag to look, tap floor to move; "Exit" pill |

Room chips at the bottom (Living · Kitchen · Master · Bath…) glide the camera between rooms. Tapping a room in Overview does the same.

**Tap-to-choose (the core loop):**
1. Only **slots the Look defines** are tappable: furniture slots (sofa, rug, bed…) and surfaces (floor, walls, ceiling, wet-area tiles, kitchen fronts). Everything else is inert — no accidental selections.
2. Tap → soft outline on the item → **bottom sheet** with 2–4 vetted alternatives (thumbnail, name, price delta: `+EGP 4,200`).
3. Tap an option → **swaps live** in 3D (GLB swap or material swap) and the running total ticks.
4. Sheet dismisses; nothing else to learn. There is no "move", "rotate", "delete" — positions come from the layout.

**Whole-home changes are live too:**
- **Look switch** (swipe in the look step, or from the design page): the entire unit re-skins in place — materials + furniture swap. The next look's assets preload while the user looks at the current one.
- **Grade chips** (Lux / Super Lux / Ultra Super Lux): every line swaps to its grade option; total animates.
- **Chat edits** ("warmer", "cheaper bedroom"): the proposal applies to a **preview**; a pill shows `Before / After` toggle + `Keep` / `Undo`. The 3D is the diff.

**Capture — the souvenir moment:** a single camera button in Room state → the current pose + design are sent to the render job → a photoreal image fades into the room's gallery a few seconds later and is added to the Design Book. The Design Book's own renders use the authored preset poses, so they're consistent even if the user never presses the button.

### Screen composition (mobile, 390 px)

```
┌──────────────────────────────┐
│ ‹  Unit B · 3BR    EGP 2.4M   │   ← unit name + running total (tap = bill)
│                              │
│                              │
│        LIVE 3D (≈70%)        │   ← Pascal viewer, no chrome
│                              │
│                         [◉]  │   ← capture (Room state only)
├──────────────────────────────┤
│ Living  Kitchen  Master  Bath │   ← room chips
│ Sand & Linen · Super Lux    ▾ │   ← look · grade (tap to change)
│ ┌──────────────────────────┐ │
│ │ Ask for any change…     ↑ │ │   ← composer
│ └──────────────────────────┘ │
└──────────────────────────────┘
```

Desktop: same stage, the Design Book scrolls in a right column (~420 px) instead of a sheet.

### Performance plan (the reason the old viewport failed)

- **Poster first:** show the pre-baked render of this unit+look instantly; fade the canvas in on `onSceneReadyChange(true)`. The user never stares at a loading 3D scene.
- **Load by room:** Overview loads shells + low-LOD furniture; full GLBs stream for the room in focus.
- **Assets:** Draco GLBs (done: 233 → 37.5 MB), KTX2 textures, one texture set per material, R2 CDN (done).
- **Budget:** `maxFps` 30 on mobile; `renderPaused` whenever the canvas is covered (sheets, book) or off-screen; `disablePostFx` on low-tier devices (and it's currently off anyway — upstream WebGPU post-FX bug, Sep 19).
- **Device tiers:** capability check at boot → high (WebGPU + post-FX) / mid (WebGL, no post-FX) / low (**renders-only mode**: the same flow with pre-baked images per option — the configurator still works, just not live).
- **Perf gate:** a 3-year-old mid-range phone (e.g. Samsung Galaxy A-series / iPhone 12) must hold ≥ 30 fps in Room state and reach first interactive 3D in < 4 s on 4G. Measure before shipping; the existing `perf-budget.mjs` script on `pascal-deploy-proof` is a starting point.

### Integration rules

- Pin the Pascal packages to an exact version; wrap them in one adapter module (`app/viewer/`) — the rest of the app never imports `@pascal-app/*` directly, so an upstream beta change touches one folder.
- The engine compiles `Design` → Pascal scene graph (the existing `wright-pascal.ts` bridge on `pascal-deploy-proof` is the starting point). Live swaps are node updates in Pascal's `useScene` store, not scene reloads.
- Load the built-in node plugin once (`loadPlugin(builtinPlugin)` from `@pascal-app/nodes`) before mounting.

---

## 4. Keep / change / drop inventory

Grounded in `pascal-deploy-proof` + original `frontend/src/scene/`.

### Keep (the valuable 20%)

| Asset | Where | Why |
|---|---|---|
| Backend infra spine | `backend/auth.py`, `db.py`, `migrations/`, `routes/projects.py`, `share.py`, `account.py`, `events.py`, `jobs.py`, `services/quota.py`, `usage.py`, `safe_fetch.py`, `storage.py` (R2) | Already built and tested (143 tests). Generic. |
| Price pipeline | `backend/sourcing/`, `data/prices/*` (IKEA EG 1,742 · Ariika 1,207 · Cleopatra 1,722 rows, **stale since Jul 15**), `data/retailers.json` | Real Egyptian prices = the spec's credibility. Refresh + extend. |
| Finishes pricing | `data/finishes.json` (22 materials × 3 tiers) | Seed for look finish options; needs real SKUs, not just tier estimates. |
| Furniture catalog pipeline | `data/assets.json` schema, asset optimizer (233→37.5 MB), R2 delivery + audit scripts | The pipeline is kept; the **content changes**: the 180 IKEA products don't fit an upper-class buyer. Re-source from Egyptian upper-mid/luxury brands (Eklego, Chic Homz, Emeralds, CocoBolo, DECI, Blend, Archi Touch, Shatta — see `LOOKS.md`). IKEA at most for accessories. |
| Render path | `backend/render/fal.py` | Works; add look style + presets + server capture. |
| LLM provider + errors | `resolver/providers/openrouter.py`, `resolver/errors.py` | Stable plumbing. |
| Eval harness pattern | model bake-off / tiered evals | Reuse for the new tool surface. |
| Layout + validation code | `frontend/src/scene/curated-layout.ts`, `schemes.ts`, `kitchen-layout.ts`, `kitchen-run.ts`, `placement.ts`, `collision.ts`, `obstacles.ts`, `openings.ts`, `build-rooms.ts`; `pascal-experiment/lib/room-layout.ts` (measured rooms) | Becomes the layout compiler + validator. Extract into a pure package. |
| BOM math | `pascal-experiment/lib/domain-bill.ts`, `catalog-binding.ts`, quantity-from-geometry logic | Compiles the bill. |
| **Pascal viewer** | `@pascal-app/viewer` + `core` + `nodes` (MIT), bridge `pascal-experiment/lib/wright-pascal.ts`, material library `wright-material-library.ts`, quality defaults `viewer-quality.ts` | The live 3D stage of the configurator (§3A) and the headless render-capture page. Smoother and better-looking than the original viewport. |

### Change

| What | From → To |
|---|---|
| Agent tools | 50 scene-mutation tools → ~8 choice-edit tools (§2.5) |
| System prompt | 711-line accreted prompt → < 1.5k tokens, rewritten |
| Looks/profiles | 3 thin looks + 3 profiles → full Look schema, 4 looks × 3 grades, designer-authored |
| Catalog scope | IKEA furniture-heavy → upper-segment fit-out first (imported porcelain, Grohe/Hansgrohe, lighting, kitchens) + Egyptian luxury furniture brands: add sanitaryware, kitchens, doors, lighting, gypsum, AC points (Mazloum + El Sallab are configured but have no price snapshots) |
| Source of truth | scene graph → `Design` JSON; scene is compiled |
| Floor plan input | fake extractor / pro wall editor → unit library + simple room-by-dimension builder + (later) plan-image extraction |

### Drop

- **Pascal editor** (`@pascal-app/editor`): toolbars, gizmos, wall/slab/zone tools, layer panels, "Advanced" mode. The viewer stays (§3A); the editor goes. Revisit only if a pro/designer tier ever exists.
- **Original Wright viewport** (`frontend/src/render3d/`): laggy; replaced by the Pascal viewer. Its camera-follow and HDRI tuning ideas can inform viewer defaults.
- All current UI: `pascal-experiment/components/*`, original `frontend/src/workspace/*`, tabs (Viewport/References/Bill/Drawings/Renders/Build), tutorial, gizmos, toolbars.
- Free-form agentic scene editing, Ask→Propose→Apply transaction machinery (`proposal-flow.ts`, `project-transaction.ts`) — replaced by versioned `Design` JSON with a simple before/after diff.
- References moodboard library (becomes a single "photos you like" input to the interpreter).
- Gardens/outdoor, time-of-day, lighting controls, drawings sheets, release-proof PowerShell scripts, `artifacts/` evidence.

### ⚠️ Risks to clear before public launch

- **IKEA 3D models** are pulled from IKEA's web API (`source.model_url` → `web-api.ikea.com/dimma/...`). Confirm usage rights or restrict to non-public/rendered-only use.
- Price snapshots are 2+ months old; EGP prices move fast. Re-scrape cadence + "prices as of" on every document.
- Cleopatra rows include `price_egp: 0.0` entries — clean the pipeline.

---

## 5. UI — start from zero

### 5.1 The decision: which paradigm?

| Option | Fits? | Why |
|---|---|---|
| Blank prompt ("What are we designing today?" — Claude Design, Lovable, v0) | ❌ as entry | Blank-page problem; homeowners can't describe design; the output quality depends on prompting skill. |
| Pro canvas (Figma, Cursor, Pascal) | ❌ | Built for experts; the current slop came from this. |
| Style quiz (Havenly, Modsy) | ⚠️ partial | Works, but text quizzes are tedious. Keep only as visual picks. |
| **Configurator** (Tesla/Porsche build, Apple Store buy flow) | ✅ **core** | A few big visual choices, live price, photoreal result. Egyptians already buy finishing as "style + grade" (Lux / Super Lux / Ultra Super Lux). |
| Photo-led listing page (Airbnb listing, Kinfolk editorial) | ✅ **result page** | The Design Book reads like a beautiful listing of *your* home. |
| Chat composer (Claude Design) | ✅ **refinement layer** | "Talk to your designer" lives at the bottom of the result, not at the entry. |
| Visual gallery (Cosmos, Pinterest — your `Ui inspo/`) | ✅ **inspiration entry** | Finished Wright designs of real compounds; tap one → "make this mine". |

**Answer:** a 3D configurator to get there and live in (your unit, live, tap to swap — Porsche/Tesla), a listing-style Design Book to show and share it, chat to refine it, a gallery to pull people in.

### 5.2 Flow (mobile, 390 px first)

1. **Home** — Full-bleed render gallery of real compound units designed by Wright (Cosmos grid). One CTA: **Start with your apartment**.
2. **Your apartment** — search your compound → pick unit type (pre-digitized, with plan thumbnail). Fallbacks: "upload your plan" (we digitize, you get notified) or "enter room sizes".
3. **Pick a look** — swipeable full-screen cards: each look rendered *in your unit*. Secondary: "Not sure? Show me photos you like" → upload → interpreter recommends.
4. **Budget** — one control: three grade chips + a slider, live total (configurator pattern).
5. **Your design** — the **3D configurator** (§3A): your unit live in 3D, room chips, tap any furniture piece or surface → bottom sheet with 2–4 alternatives within the look, price delta shown, swaps live. Composer: "Ask for any change…" → live before/after preview with Keep / Undo. The **Design Book** (renders, finish schedule, bill, spec) is one swipe/tap away — a sheet on mobile, a right column on desktop.
6. **Share / export** — WhatsApp share (link preview = hero render + total), PDF, "send to my contractor" (quote-sheet link).

Sign-up is deferred to step 5/6 (save or share). No account wall before the payoff.

### 5.3 Anti-slop rules

- One primary action per screen. No tab bars with 6 items. No toolbars.
- Images carry the meaning; copy ≤ one line per block; no explanatory paragraphs.
- Numbers (EGP, m²) in a mono/tabular face; everything else one sans family.
- English only. One sans family (**IBM Plex Sans**), tabular figures for prices.
- No dev chrome in production; no 3D editing controls ever — the 3D stage has gestures and tap-to-choose only (§3A).
- New token set; light, photographic, lots of white; single accent.

### 5.4 Reference board to pull from (Mobbin + live products)

Tesla / Porsche Car Configurator (step flow + live price) · Apple Store buy flow (one decision per step) · Airbnb listing (photo-led detail page, bottom sheets) · Cosmos / Pinterest (gallery) · Havenly / IKEA Kreativ (style → room result) · Claude Design (composer) · Linear / Notion (document typography for the spec) · efreshli (the closest local reference for this segment — study what to beat). Pull concrete screens from Mobbin for: onboarding pickers, configurator steps, bottom sheets, share sheets.

---

## 6. Architecture

```
app/  (new — Next.js App Router, mobile-first)
  ├─ gallery, onboarding (unit → look → budget), design book, share pages (SSR for WhatsApp previews)
  ├─ viewer/  the ONLY place that imports @pascal-app/* — configurator stage (§3A)
  └─ bake/    headless capture page (same viewer, preset cameras) driven by render jobs

engine/  (new — pure TS package, no UI; extracted from frontend/src/scene/*)
  ├─ plans/     unit library + room-by-dimension builder
  ├─ looks/     schema + validators
  ├─ compile/   Design → Scene · BOM · Spec
  ├─ layout/    curated slots + rules fallback + collision/clearance validation
  └─ budget/    fit_budget optimizer

backend/  (kept FastAPI)
  ├─ routes: projects (store Design JSON + versions), share, account, events, catalog, sourcing, render, chat
  ├─ chat: new 8-tool surface, new prompt
  ├─ jobs: render (server-side capture → FAL), PDF export, price refresh
  └─ data: looks/, plans/, prices/, catalog
```

Decision to confirm: engine in TS (shared by app + headless capture page) with the backend storing `Design` JSON. Alternative is Python, but the existing layout/collision code is TS — keep it TS.

---

## 7. Phased plan with exit gates

Distribution runs in parallel from day one — not after the build.

### Phase 0 — Taste + one compound (week 1, mostly no code)
- Choose **one compound** you can reach (buyer group access). Digitize its 2–3 most common unit types.
- Bind the **4 looks × 3 grades** in `LOOKS.md` to real SKUs (data files only). Refresh price snapshots; add Mazloum/El Sallab + sanitary/kitchen/doors/lighting sources.
- Distribution: join the compound's buyer groups; start a "fit-out horror stories" content series (Instagram/TikTok, English); line up the 15–20 people already talked to.
- **Exit:** looks authored, unit types digitized, 10 people have agreed to receive a free Design Book.

### Phase 1 — Engine + Design Book (weeks 2–3)
- Extract `engine/` from `frontend/src/scene/*`; implement `Design` → Scene/BOM/Spec compile, slot layouts, budget fitter.
- Server-side capture + render presets; Design Book page + PDF.
- Produce Design Books for the 10 people (operated by you through the engine — the engine is real, only the front door is manual).
- **Exit gate (the real test):** ≥ 5/10 send their plan/details; ≥ 3 take the Design Book to a contractor or change a decision because of it; ≥ 2 unprompted referrals. **If 0–1 on all three: stop or re-think before Phase 2.**

### Phase 2 — Self-serve app (weeks 4–6)
- New app: home gallery → unit → look → budget → Design Book → share. Chat refinement with the 8-tool surface. Auth at save/share; quotas on renders.
- Deploy (the infra is ready — it's a billing/credentials step).
- **Exit:** 100 designs started from compound-group traffic; share rate and "sent to contractor" rate measured.

### Phase 3 — Expand (after traction)
- More compounds and unit types (each one = new distribution surface); plan-image upload with extraction + human check.
- Contractor referral (lead fee; contractors quote against Wright specs).
- Guided verification checkpoints (photo check-ins against the spec).
- Retailer commissions / affiliate links in the BOM.

---

## 8. Decisions (2026-09-26)

1. **Looks:** authored by Claude from market research — see `LOOKS.md` (Sand & Linen · Quiet Luxury · Neo-Classic · Boho, × Lux / Super Lux / Ultra Super Lux). A paid review by one Egyptian interior designer in Phase 0 is recommended as cheap insurance, not a blocker.
2. **Compound:** not chosen. Build on **archetype units** instead — the 2–3 most common new-compound layouts (e.g. 2BR ~120 m², 3BR ~165 m²). Swap in a real compound's unit types when distribution starts; that's when it starts to matter (buyer groups are per-compound).
3. **Language + segment:** **English only.** Target is the upper-class, Westernized segment — the same one efreshli serves English-only. No Arabic, no RTL.
4. **App:** new **Next.js** app (SSR share pages for WhatsApp previews).
5. **IKEA 3D models:** the GLBs were downloaded from IKEA's own servers; IKEA owns them. OK for a **private pilot**. Before any public launch: get permission, or replace them with licensed/own stand-in models of the same size and look, still linking the real IKEA product and price.
6. **Monetization:** **free** through the self-serve launch. Revisit after traction.
