# W9 — Floor Plan Import (scoped 2026-07-13)

_The missing first beat of the product: every surface promises "floor plan in," and today
the scene is a hardcoded template. This plan turns a developer marketing plan into a
Scene IR in under a minute, with quality guaranteed by construction, not by model luck._

## 1. Framing

**Input**: what buyers actually have — a developer floor plan, one of:
- **(a) Raster marketing plan** (JPEG/PNG from a listing page, WhatsApp, brochure screenshot) — the common case.
- **(b) Vector PDF brochure** (developer sales kits — lines survive as vectors) — the quality case.
- **(c) DWG/DXF** (via the developer channel) — the perfect case, rare at v1.

**Output**: a `Scene` (`frontend/src/scene/types.ts`) — walls (start/end/exterior), zone
polygons with categories, openings with `wallId + position + width`, metres, origin SW.
Wall height from a country preset (Egypt: 2.8 m default), editable later.

**Quality bar**: after confirm, the scene is *dimensionally trustworthy* — room areas
within ~3% of the plan's stated areas — because the Bill prices off these polygons.
Wrong geometry = wrong quantities = the moat leaks.

## 2. The cost argument (settles the VLM question)

Import runs **once per project**. The edit loop stays VLM-free as it is today. So the
question is not "are VLMs cheap enough to use" but "what is each dollar of one-shot
inference buying":

| Path | Cost/plan | Latency | Geometric quality |
|---|---|---|---|
| Frontier VLM one-shot → coordinates | ~$0.02–0.05 | ~20 s | **Poor.** VLMs are strong at labels/OCR/topology, weak at precise coordinates; walls come out skewed, rooms don't close. Quality ceiling too low at any price. |
| Pro-class VLM semantic pass only (labels, OCR, boxes — no scene coordinates) | ~$0.02–0.03 (Gemini 2.5 Pro list: $1.25/M in, $10/M out; ~2.5k tok in, ~2k out; fal adds a markup — direct API is the cheaper + better path) | ~10 s | N/A (feeds the pipeline below) |
| SAM-class segmentation (fal or local) | ~$0.01 | ~2 s | Excellent region masks when prompted well |
| Human-in-the-loop conversion services (CubiCasa-style) | $5–30 | **hours–24 h** | High, but kills the live-import demo moment and puts a vendor in the critical path |
| Custom-trained detector (RoomFormer/CubiCasa5K lineage) | $0 marginal | fast | Trained on Finnish/US corpora; unproven on Egyptian marketing plans; fine-tuning needs a labeled corpus we don't have yet |

**Total for the recommended pipeline: ≈ $0.03–0.12 per import, once** — noise against a
five-figure fit-out transaction and against the ~$0 marginal cost of every later edit.
The cost discipline that matters is architectural: **VLM for semantics only, geometry is
deterministic, and nothing model-priced runs per-edit.**

## 3. Recommended architecture — hybrid compile with a confirm gate

The principle: use each tool for the only thing it's reliable at, and make the final 10%
the user's 2 minutes instead of the model's 99th percentile.

### Stage A — Acquire & normalize
- Accept image/PDF drop (Home already has the drop target). PDF → detect vector content
  (`pymupdf`): if line-art present, extract segments directly and **skip Stage C's raster
  inference entirely** — vector plans compile near-losslessly.
- Raster: deskew, upscale small images (≥1500 px long edge), binarize a wall-ink mask.

### Stage B — Semantic read (the only VLM call)
One structured call (Gemini Flash-class, JSON schema, same pattern as `refs/index`):
- Room labels + a **point** per room (VLM pointing/grounding is reliable; polygons are not).
- OCR of every dimension string and per-room area label ("4.2 × 3.6", "16.8 m²"), total
  unit area, scale bar if present.
- Door/window approximate boxes (arcs and triple-lines are visually distinctive).
- North arrow / plan orientation if present.

### Stage C — Geometry proposal (deterministic / promptable, no coordinates from the VLM)
- **Room regions**: SAM-class segmentation prompted with Stage B's room points → one mask
  per room. On clean developer plans this is the highest-quality room extractor available
  without training anything.
- **Walls**: the complement — the wall-ink mask between adjacent room masks; skeletonize
  → centerline segments. (Vector-PDF path: classify parallel stroke pairs as walls directly.)

### Stage D — Constrained reconstruction (where the quality actually comes from)
Pure geometry, testable with fixtures, no model in the loop:
- Manhattan snap: cluster segment angles to the two dominant axes; snap.
- Merge collinear runs; snap near-coincident endpoints; extract planar-graph faces →
  room polygons; shared face edges → interior walls; outer boundary → `exterior: true`.
- **Scale solve**: least-squares fit of one scale factor against every OCR'd dimension and
  room-area label simultaneously (Nawy listings always carry at least total m²). Residuals
  > threshold flag the import as "check dimensions."
- Openings: snap Stage B boxes to the nearest wall → `position` (0..1) + real width from
  scale; doors default 2.1 m, windows sill 0.8 m from the country preset.
- Zone categories from Stage B labels (Arabic + English label lexicon).

### Stage E — Confirm editor (non-negotiable, and half the value)
A 2D plan editor rendered over the source image (SVG overlay, scene-IR-native):
- Drag wall endpoints (snap to axes/junctions), add/delete walls, drag openings along
  their wall, resize opening width, rename/recategorize rooms, nudge the global scale.
- Live per-room m² readouts in `font-data` against the plan's stated areas — the user
  *sees* the numbers agree before entering the workspace. This is a trust feature, not
  just a fixup tool: the buyer watches Wright measure their actual unit.
- "Looks right → Start designing" lands in the workspace with the new scene.

### Explicitly rejected
- **Pure-VLM geometry** (quality ceiling), **human-in-the-loop services** (latency +
  vendor risk + kills the demo moment), **training a custom model now** (no corpus yet;
  revisit at ~200+ confirmed imports, which Stage E conveniently accumulates as labeled
  training data — every confirmed import is a ground-truth pair).

## 4. The developer-channel multiplier

B2B2C means plans arrive in *known styles*. Two compounding advantages:
1. **Per-developer format profiles**: Nawy's top ~10 developers cover most Unlocked
   inventory; once a compound's plan style is verified (colors, wall weight, label
   conventions), every unit of that compound imports clean. Cache per-compound settings.
2. **Upstream vector files**: a developer partner can hand over the actual PDF/DWG the
   marketing plan was rendered from — then Stage C is lossless line parsing. Worth asking
   for in every W8 conversation; it's a one-sentence ask with a step-change quality payoff.

## 5. Build plan

- **Phase 0 — corpus + harness (blocks everything)**: 20–30 real plans across ~6
  developers/compounds; hand-author ground-truth scenes for 8–10; scoring script (room
  count, area error %, wall IoU, opening placement). This is the eval that keeps the
  pipeline honest per change.
- **Phase 1 — the seam + the editor (ships value alone)**: `POST /api/floorplan/import`
  (Stage A+B+scale), the confirm editor on a new `import` view, Home wiring ("drop a
  floor plan" becomes true). Even with rough auto-geometry, trace-assisted import over
  the source image already beats the template.
- **Phase 2 — auto-geometry**: Stages C+D; target ≥80% of corpus plans needing < 5
  corrections in the editor.
- **Phase 3 — channel tuning**: vector-PDF path, per-compound profiles, Arabic labels,
  regression suite green across the corpus.

Sequencing note: Phase 1's editor is also the future RoomPlan/LiDAR confirm surface —
the import UI is scan-ready by construction.

## 6. Test data

- **Public Nawy listing plans**: fetchable directly from nawy.com listing pages
  (marketing images). Modest sample for internal R&D.
- **Developer brochure PDFs + Nawy Unlocked unit plans**: not public — collected via
  Omar's channel. These are the ones that unlock the vector path and the real demo
  ("this is an actual unit you can buy").
