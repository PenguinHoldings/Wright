# Co-Founder TODO — Floor Plan → Scene, Scene → Render

_2026-07-11. The two lanes you own, per `research/fitout-plan.md`. Everything here is
specced against current code on `main` — file paths are real, ground truth verified.
Omar's lane (viewport, references, ask_user, Bill/BOM, annotations) plugs into yours
only through the two contracts below, so neither lane blocks the other._

## Ground truth (read first)

- **Floor-plan import does not exist.** The old Pascal-era pipeline was deleted in the
  rebuild. Every session opens on a hardcoded template (`frontend/src/scene/template.ts`,
  "Hyde Park Flat"). You are building this lane from zero against a well-defined target.
- **Render is a stub.** `backend/render/fal.py` is text-only `fal-ai/flux/dev` — the
  prompt is `renderDescription()` (a faithful English serialization of the scene,
  `frontend/src/scene/serialize.ts`) + a style string. No image conditioning of any kind.
- The scene IR — your target in lane F and your source in lane R — is
  `frontend/src/scene/types.ts`: `Scene { walls: WallNode[], zones: ZoneNode[],
  openings: OpeningNode[], items: ItemNode[], lighting }`. Walls are 2D edges
  (`start/end` `[x,y]` metres + height); openings anchor to a parent wall; zones are
  polygons. Study `template.ts` — it is a complete, hand-written example of a valid scene.
- Dev commands, conventions, HMR gotchas: `CLAUDE.md`. Backend routes pattern:
  `backend/routes/*.py` registered in `app.py`.

---

## Lane F — Floor plan → scene

**Goal**: a Cairo developer floor plan (PDF page screenshot / photo / marketing plan)
becomes an editable Wright scene in under a minute, accurate enough that the Bill's
computed areas are trustworthy.

### F1 — Interpretation endpoint
- `POST /api/floorplan/interpret { image_url, known_dimension? }` → new route
  `backend/routes/floorplan.py`.
- Vision model (Gemini flash via FAL `any-llm/vision` or direct — your call) extracts
  rooms, walls, doors, windows as JSON **in metres**. Strict JSON schema in the prompt,
  one retry on parse failure, structured 422 on second failure (never a 500).
- Python post-pass: snap near-collinear walls, deduplicate shared edges between rooms,
  close small gaps, attach openings to their parent wall as fractions along the edge.
- Output shaped exactly to the `Scene` type (pydantic mirror of `types.ts`). Include a
  `confidence` per element — low-confidence walls surface in the review step (F3).

### F2 — Scale calibration
Vision models get proportions roughly right and absolute scale wrong. Two mechanisms:
- `known_dimension`: user supplies one real measurement ("this wall is 4.2 m") → uniform
  rescale.
- Fallback heuristics: door openings ≈ 0.9 m, ceiling height default 2.7 m, sanity range
  for total unit area (40–400 m²) with a warning outside it.
- Acceptance: total floor area within ±5% of the developer's stated BUA on the 3 fixture
  plans (below). The Bill prices paint and flooring off these areas — this is the number
  that must be right.

### F3 — Import UX (minimal)
- Upload/paste plan image → interpreted scene renders in the viewport as a preview →
  user confirms or nudges ("the kitchen is the one on the left") → `loadScene`. A
  one-shot review, not an editor — fixing geometry by hand is Omar's gizmo lane later.
- Wire through the existing store pattern (`useScene`, imperative `getState()` calls).

### F4 — Fixtures + tests
- 3 checked-in fixture plans: a clean developer PDF plan, a phone photo of a printed
  plan, an irregular (non-rectangular) unit. Recorded VLM responses so tests never need
  a live key (`backend/tests/floorplan_fixtures/`).
- Snapshot tests: fixture → valid `Scene`, walls dedup'd, openings attached, areas
  within tolerance.

**Definition of done**: the three fixtures import into editable scenes with correct
topology (every room enclosed, doors between the right rooms) and ±5% area accuracy;
a bad image fails with a readable error, not a hang.

### F5 (next, after F1–F4) — RoomPlan scan intake
HANDOFF.md "Plan B" is a full spec (endpoints, session store, pairing UX, CapturedRoom
parser). The parser lands in your lane; it reuses F1's post-pass. Don't start until the
floor-plan path ships — the demo units have developer plans.

---

## Lane R — Scene → render

**Goal**: a photoreal image that is *faithful to the scene* — layout, placed items,
materials, camera — styled by the session's references. This is the payoff frame of the
demo; fidelity beats beauty.

### R1 — The seam (contract first; do this before any model work)
Grow `RenderRequest` (`backend/routes/render.py`) to the W5 contract:
```
{ description: string,              // renderDescription() — already real
  viewport_image_url?: string,      // captured canvas frame (Omar ships capture)
  reference_urls?: string[],        // top pinned/attached refs (Omar's W2)
  camera?: { position, target, fov },
  look_id?: string }
```
Accept + validate now, even while `fal.py` still ignores the new fields — the contract
unblocks both lanes. Keep `/api/render` as the single route; your pipeline and the
current stub stay swappable behind it.

### R2 — Conditioned baseline (the insurance render)
`fal-ai/nano-banana-2/edit` with the **viewport capture as the base image** +
`description` + reference images. NB2 is the proven model in this repo (see
`memory/feedback_nano_banana_best_model.md`). This is ~1–2 days and immediately makes
renders scene-faithful (the viewport already has correct layout/materials — the model
only has to add photorealism). Ship this before any deeper pipeline: it is the demo
fallback if everything else slips.

### R3 — Fidelity pipeline (your main research lane)
Beat R2 on the three failure modes: object hallucination, material drift, scale error.
Directions are yours to choose (ControlNet depth/canny off the viewport frame, hybrid
PBR-render + img2img low-denoise, region conditioning). Evaluate every variant the same
way:
- **Fixture matrix**: 5 frozen scenes × 3 cameras, rendered by each candidate.
- **Fidelity checklist per image**: every placed item present (y/n), no phantom
  furniture (y/n), wall/floor materials match spec (y/n), openings where the scene says.
- Score = % checklist passed. R2 baseline gets scored first; nothing ships that scores
  below it.

### R4 — Looks (render styling)
`render_style_prompt` currently comes from the dead profiles system. Port it to Looks
(`backend/data/looks.json`, per final-mvp-plan W2.5): a Look carries the render style
string + reference images. Hand-curate 2–3 (e.g. warm minimal, contemporary Cairo).

**Definition of done**: demo scene → render where a stranger can match every furniture
piece and material between viewport and render; references visibly steer palette/mood;
R2 path documented as the fallback switch.

---

## Interfaces with Omar's lane (so nobody blocks)

| Contract | Producer | Consumer |
|---|---|---|
| `Scene` type (`types.ts`) — do not change shape without a joint session | both | both |
| Viewport capture upload → `viewport_image_url` | Omar (W5 capture) | R2/R3 |
| `reference_urls` from the library | Omar (W2) | R2/R3 |
| Imported scene → `loadScene` | F3 | Omar's store |
| Construction annotations (W7) render markup | Omar | F (scan later), R (render should ignore annotations) |

**Priority order**: R1 (half a day, unblocks everything) → R2 (insurance) → F1–F4
(demo-critical: real Cairo units enter through this door) → R3 in the background →
F5/R4 as they fit. The demo needs F and R2 at minimum.
