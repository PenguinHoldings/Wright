# Wright — Ground-Up Rework Plan

**Date:** 2026-09-26 · **Status:** proposal, pre-build · **Supersedes:** every older plan in `research/`, `HANDOFF.md`, `PASCAL-*.md`, `DEPLOY.md` as product direction (they remain as reference for infra details).

> **شطب بدوسة.** Pick your unit, pick a look, set a budget — get a finished design, photoreal renders, and a spec any contractor can quote and build from.

This document is the input for the build "goal prompt". It is grounded in the code as it exists on `pascal-deploy-proof` (Sep 19) and the original Wright scene code (`frontend/src/scene/`), not in the older docs.

---

## 0. What changed and why

Six months of work produced a capable engine and zero users. Three lessons drive this rework:

1. **Distribution was never built.** Execution is cheap now; the product must be shaped around how it spreads (shareable outputs, compound-level reuse, Arabic, mobile, WhatsApp).
2. **The model was asked to be a designer from scratch** — placing furniture tool call by tool call in 3D space it could only read as text. Commit history shows the symptoms: composition metrics that pushed toward scattering, self-review praising furniture that was never placed, an eval that measured correctness but never beauty. Taste had nowhere to live after the "no taste object" decision (July).
3. **The UI grew as a pro tool** (Pascal editor, six tabs, toolbars, gizmos) for a user who is a homeowner, not a designer.

Scope decision (Sep 26): **software only.** Wright guarantees the plan; contractors guarantee the work. Execution (partner contractors, guided verification) comes later, as referral and software, never as a managed-ops promise.

---

## 1. Product principles

1. **The spec is the product; the render is the hook.** Success = a homeowner hands the Wright document to a contractor and gets a quote against it.
2. **Taste lives in data, not in the model.** Humans author looks; the model chooses among good options and never invents from nothing. Nothing the model outputs can be ugly because every option it can pick is pre-vetted.
3. **Configurator, not editor.** The user makes a few big choices (unit → look → budget) and refines by swapping within curated options. No free-form 3D editing on the default path.
4. **Images before 3D.** The user sees renders. 3D is the invisible structure that guarantees renders match the real plan and real products.
5. **Mobile-first, Arabic-first (RTL), WhatsApp-native.** Egyptian homeowners live on phones; every output has a share link with a render preview.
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
  "grade": "standard",               // economy | standard | premium
  "budget_egp": 850000,
  "rooms": {
    "living": {
      "layout_id": "living-L-sofa-tv-north",
      "finishes": { "floor": "porcelain-oak-60x120", "walls": "silk-warm-white", "ceiling": "gypsum-cove-led" },
      "furniture": { "sofa": "ikea:19508857", "rug": "…", "coffee_table": "…" },
      "overrides": { "furniture.sofa": { "grade": "premium" } }
    }
  },
  "preferences": { "warmth": 0.7, "notes": ["big family, durable fabrics"] }
}
```

### 2.2 Looks (the taste layer — human-authored)

A **Look** is a complete design system for an apartment, authored once by a real designer (you or a paid Egyptian interior designer — their name on it is credibility and distribution).

| Field | Content |
|---|---|
| `id`, `name_ar`, `name_en`, `story` | e.g. "Warm Minimal / دافئ وبسيط" + one-line story |
| `palette` | 5–7 colours with roles (base, secondary, accent, wood, metal) |
| `finishes[surface][grade]` | 2–3 vetted options per surface per grade: floor, walls, ceiling, wet-area wall/floor tile, kitchen (fronts, counter, backsplash), doors, sanitaryware, lighting fixtures |
| `furniture[room][slot][grade]` | 2–4 vetted SKUs per slot per grade (sofa, rug, coffee table, bed, wardrobe, dining…) |
| `rules` | never-together pairs, max accent count, metal finish consistency, lighting temperature |
| `references` | 6–10 hero images that define the mood (render guidance) |
| `render_style` | prompt fragment + reference set for the image model |

**Launch set:** 4 looks × 3 grades, chosen for the Egyptian market (e.g. modern warm-minimal, contemporary neo-classic, soft modern-arabic, bold contemporary). Verify the style names against what buyers actually ask for in the first conversations — don't assume.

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
| **Writer** | Spec generation | Design → Arabic/English spec prose, rationale per choice, contractor notes |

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

**System prompt:** rewrite from scratch, target < 1,500 tokens (today's `resolver/prompt.py` is 711 lines). Content: role (a designer working within the chosen look), the design JSON, the tool contract, tone (short, warm, Egyptian Arabic when the user writes Arabic).

### 2.6 Budget fitting (deterministic)

`fit_budget` is plain code: for each line (room × surface/slot), the grade options are known with prices; solve for the mix that hits the budget while respecting user priorities (e.g. "spend on the kitchen, save on bedrooms"). Greedy or small ILP — no LLM arithmetic.

### 2.7 Quality control — measuring beauty for real

- **Hard gates (automated):** every design compiles; every SKU exists and is priced; slots respect envelopes; no rule violations; renders contain the right items (vision check).
- **Taste eval (human):** a golden set of 20 designs (4 looks × 5 unit types). The authoring designer does pairwise A/B review whenever a look or render prompt changes. Keep the existing eval harness pattern (it's good) but add this human tier.

---

## 3. Outputs

### 3.1 The Design Book (the product)

One shareable page + PDF, Arabic/English:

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
- Move capture **server-side** (headless Chromium worker on the existing `jobs` system) so phones never run the 3D engine for renders.

---

## 4. Keep / change / drop inventory

Grounded in `pascal-deploy-proof` + original `frontend/src/scene/`.

### Keep (the valuable 20%)

| Asset | Where | Why |
|---|---|---|
| Backend infra spine | `backend/auth.py`, `db.py`, `migrations/`, `routes/projects.py`, `share.py`, `account.py`, `events.py`, `jobs.py`, `services/quota.py`, `usage.py`, `safe_fetch.py`, `storage.py` (R2) | Already built and tested (143 tests). Generic. |
| Price pipeline | `backend/sourcing/`, `data/prices/*` (IKEA EG 1,742 · Ariika 1,207 · Cleopatra 1,722 rows, **stale since Jul 15**), `data/retailers.json` | Real Egyptian prices = the spec's credibility. Refresh + extend. |
| Finishes pricing | `data/finishes.json` (22 materials × 3 tiers) | Seed for look finish options; needs real SKUs, not just tier estimates. |
| Furniture catalog | `data/assets.json` (180 IKEA products w/ GLBs, dims, EGP), asset optimizer (233→37.5 MB), R2 delivery + audit scripts | Real, placeable, priced furniture. |
| Render path | `backend/render/fal.py` | Works; add look style + presets + server capture. |
| LLM provider + errors | `resolver/providers/openrouter.py`, `resolver/errors.py` | Stable plumbing. |
| Eval harness pattern | model bake-off / tiered evals | Reuse for the new tool surface. |
| Layout + validation code | `frontend/src/scene/curated-layout.ts`, `schemes.ts`, `kitchen-layout.ts`, `kitchen-run.ts`, `placement.ts`, `collision.ts`, `obstacles.ts`, `openings.ts`, `build-rooms.ts`; `pascal-experiment/lib/room-layout.ts` (measured rooms) | Becomes the layout compiler + validator. Extract into a pure package. |
| BOM math | `pascal-experiment/lib/domain-bill.ts`, `catalog-binding.ts`, quantity-from-geometry logic | Compiles the bill. |
| Viewport (original, not Pascal) | `frontend/src/render3d/` (WebGL2, PBR, HDRI) | Only as the **capture renderer** + optional read-only "walk through" view. |

### Change

| What | From → To |
|---|---|
| Agent tools | 50 scene-mutation tools → ~8 choice-edit tools (§2.5) |
| System prompt | 711-line accreted prompt → < 1.5k tokens, rewritten |
| Looks/profiles | 3 thin looks + 3 profiles → full Look schema, 4 looks × 3 grades, designer-authored |
| Catalog scope | furniture-heavy → fit-out first: add sanitaryware, kitchens, doors, lighting, gypsum, AC points (Mazloum + El Sallab are configured but have no price snapshots) |
| Source of truth | scene graph → `Design` JSON; scene is compiled |
| Floor plan input | fake extractor / pro wall editor → unit library + simple room-by-dimension builder + (later) plan-image extraction |

### Drop

- **Pascal** (`@pascal-app/*` 1.0.0-beta.5) from the user path: beta dependency, WebGPU post-processing already broke (Sep 19 fix), pro modeling UI, heavy on phones. Revisit only if a pro/designer tier ever exists.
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
| **Configurator** (Tesla/Porsche build, Apple Store buy flow) | ✅ **core** | A few big visual choices, live price, photoreal result. Egyptians already buy finishing as "style + grade". |
| Photo-led listing page (Airbnb listing, Kinfolk editorial) | ✅ **result page** | The Design Book reads like a beautiful listing of *your* home. |
| Chat composer (Claude Design) | ✅ **refinement layer** | "Talk to your designer" lives at the bottom of the result, not at the entry. |
| Visual gallery (Cosmos, Pinterest — your `Ui inspo/`) | ✅ **inspiration entry** | Finished Wright designs of real compounds; tap one → "make this mine". |

**Answer:** a configurator to get there, a listing page to show it, chat to refine it, a gallery to pull people in.

### 5.2 Flow (mobile, 390 px first)

1. **Home** — `شطب بدوسة`. Full-bleed render gallery of real compound units designed by Wright (Cosmos grid). One CTA: **ابدأ بشقتك** ("Start with your apartment").
2. **Your apartment** — search your compound → pick unit type (pre-digitized, with plan thumbnail). Fallbacks: "upload your plan" (we digitize, you get notified) or "enter room sizes".
3. **Pick a look** — swipeable full-screen cards: each look rendered *in your unit*. Secondary: "Not sure? Show me photos you like" → upload → interpreter recommends.
4. **Budget** — one control: three grade chips + a slider, live total (configurator pattern).
5. **Your design** — the Design Book as a scrolling page: room by room, render on top, finishes and furniture below as swipeable option rows. Tap any item → bottom sheet with 2–4 alternatives within the look, price delta shown. Floating composer: "اطلب أي تعديل…" ("Ask for any change…") → before/after proposal card.
6. **Share / export** — WhatsApp share (link preview = hero render + total), PDF, "send to my contractor" (quote-sheet link).

Sign-up is deferred to step 5/6 (save or share). No account wall before the payoff.

### 5.3 Anti-slop rules

- One primary action per screen. No tab bars with 6 items. No toolbars.
- Images carry the meaning; copy ≤ one line per block; no explanatory paragraphs.
- Numbers (EGP, m²) in a mono/tabular face; everything else one sans family.
- Arabic is first-class: RTL layout, **IBM Plex Sans Arabic** + IBM Plex Sans (keeps the current type family), numerals decision (Western digits recommended for prices).
- No dev chrome in production; no 3D controls on the default path.
- New token set; light, photographic, lots of white; single accent.

### 5.4 Reference board to pull from (Mobbin + live products)

Tesla / Porsche Car Configurator (step flow + live price) · Apple Store buy flow (one decision per step) · Airbnb listing (photo-led detail page, bottom sheets) · Cosmos / Pinterest (gallery) · Havenly / IKEA Kreativ (style → room result) · Claude Design (composer) · Linear / Notion (document typography for the spec) · Arabic references: Talabat / Nawy / Airbnb-AR for RTL patterns. Pull concrete screens from Mobbin for: onboarding pickers, configurator steps, bottom sheets, share sheets, RTL forms.

---

## 6. Architecture

```
app/  (new — Next.js App Router, RTL, mobile-first)
  ├─ gallery, onboarding (unit → look → budget), design book, share pages (SSR for WhatsApp previews)
  └─ optional read-only 3D walk-through (r3f, WebGL2, lazy)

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
- Author **4 looks × 3 grades** with a designer (data files only). Refresh price snapshots; add Mazloum/El Sallab + sanitary/kitchen/doors/lighting sources.
- Distribution: join the compound's buyer groups; start the قصص التشطيب ("fit-out stories") content series; line up the 15–20 people already talked to.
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

## 8. Open decisions (need an answer before the goal prompt)

1. **Who authors the looks?** You, or a paid Egyptian interior designer (recommended — also credibility and distribution).
2. **Which compound first?** Needs real access to its buyers.
3. **Arabic-first confirmed?** (Recommended: Arabic default, English toggle.)
4. **New Next.js app vs. reuse the Vite frontend?** (Recommended: new app; the Vite shell is what's being thrown out, and SSR share previews matter for WhatsApp.)
5. **IKEA 3D model rights** — acceptable risk for a pilot, or restrict to rendered images?
6. **Monetization at launch:** none (free, gather traction) vs. paid full spec pack. (Recommended: free through Phase 2.)
