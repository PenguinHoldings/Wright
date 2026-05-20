# Research: Scene-as-IR and the Waypoint Primitive Layer

**Status:** research synthesis, May 2026
**Question:** Can we avoid expensive vision models for *understanding and editing* a
scene by defining a layer of structured primitives ("waypoints") that a cheap LLM
manipulates through a sharp tool surface — reserving expensive generative models only
for the final render? Can we fine-tune a small model on these primitives?

**Short answer:** Yes. Every part of this thesis has independent precedent in the
literature, and the pieces have not yet been combined into the product Wright is
describing. The strongest correction is terminological: the leverage does **not** come
from touching the *graphics pipeline* (vertices/fragments/GPU primitives). It comes from
a **retained-mode scene IR** (an intermediate representation of the scene) plus a
**typed tool + query surface** that offloads spatial computation from the model. Getting
that framing right is what makes the idea both buildable and defensible.

---

## 1. The idea, restated precisely

The raw intuition: *"use primitives from the graphics pipeline so a cheap model can edit
the scene directly, and only pay for the big model at render time."*

Sharpened into the correct CS framing, this is four claims stacked:

1. **Retained-mode scene, not immediate-mode pixels.** Keep a structured, persistent
   model of the scene as the source of truth. Mutate the model; render is a downstream
   projection. (This is the difference between a *retained-mode* graphics API that holds
   a scene graph and an *immediate-mode* one that redraws from scratch each frame — and
   it is exactly `main.tex` §1.4 "Substrate Problem.")
2. **A scene IR — a structured language of parametric primitives.** The scene is a
   compact sequence/graph of typed commands (`wall`, `zone`, `opening`, `item`,
   `material`, `light`). This is an *intermediate representation*, the same role IR plays
   in a compiler between source (intent) and target (pixels).
3. **A typed tool + query surface that offloads spatial computation.** The model never
   does quantitative geometry and never sees pixels. "The back wall," "near the window,"
   "the wall I just changed" resolve through a **deterministic index over the IR**, not a
   vision model. The model's only job is language → typed call.
4. **Generation is strictly downstream and stateless.** The expensive model renders one
   faithful image of a *known* state. It is never in the iteration loop, so drift is
   impossible by construction.

The **waypoint layer** is claim 2+3 fused: a stable *symbol table* of named, semantic
spatial primitives (`wall:back`, `region:living_room`, `anchor:facing_window_1`,
`view:hero_3q`) that the model addresses by name instead of by coordinate. In compiler
terms, waypoints are **named symbols/labels**; the index that resolves them is the
**symbol resolver**. This is the novel, ownable layer.

---

## 2. The graphics-pipeline analogy — where it holds and where it misleads

**Holds:** The *retained-mode scene graph* concept is exactly right and is the
load-bearing idea. The render pipeline's discipline — distinct stages, each transforming
a structured representation toward the next, state separated from rendering — is a clean
mental model and `main.tex` §3 already uses it well (Resolver → Mutator → Scene →
Render).

**Misleads:** "Primitives from the graphics pipeline" literally means GPU primitives —
vertices assembled into points/lines/triangles, then rasterized into fragments/pixels.
You do **not** want the LLM operating at that level; it is too low, too dense, and has no
semantic handles a designer would ever name. The useful primitives are **semantic scene
primitives** (a wall, a zone, an anchor), one or two abstraction levels *above* triangles
— closer to a CAD/BIM feature or a scene-description-language statement than to a vertex
buffer.

**Recommendation:** Drop "graphics pipeline primitives" from how you describe and build
this. Use **"scene IR + waypoint symbol layer."** It is more accurate, it is the term the
prior art uses, and it stops reviewers/engineers from expecting you to manipulate GPU
state.

---

## 3. Prior art — the thesis is well-supported, the *product* is open

### 3.1 Scene-as-structured-language is proven: **SceneScript** (Meta, ECCV 2024)
SceneScript represents an entire 3D scene as an autoregressive sequence of structured
commands — the single closest precedent to your "primitives that define a scene":

```
make_wall(id, a_x,a_y,a_z, b_x,b_y,b_z, height)
make_door(id, wall0_id, wall1_id, pos_x,pos_y,pos_z, width, height)
make_window(id, wall0_id, wall1_id, pos_x,pos_y,pos_z, width, height)
make_bbox(id, class, pos_x,pos_y,pos_z, angle_z, scale_x,scale_y,scale_z)
```
Tokenized as `[START, PART, CMD, PARAM_1..N, PART, ..., STOP]`. They explicitly chose
this over meshes/voxels/point-clouds/NeRFs and claim three properties Wright wants
verbatim: **compactness** ("a large scene to only a few bytes"), **editability /
interpretability** (human-readable parametric commands), and **extensibility** (add a new
entity by adding one command — they demonstrate `make_prim` for object parts). It
validates the entire representational bet. *Difference:* SceneScript's model *infers* the
commands from egocentric video (a perception task); Wright *authors and edits* them from
language — an easier problem, because the scene already exists as state.
([abs](https://arxiv.org/abs/2403.13064) · [html](https://arxiv.org/html/2403.13064v1) · [Meta](https://ai.meta.com/research/publications/scenescript-reconstructing-scenes-with-an-autoregressive-structured-language-model/))

### 3.2 Offloading spatial reasoning to a structured index beats vision — and helps small models *more*
"Structured Interfaces for Automated Reasoning with 3D Scene Graphs" (2025) is the direct
evidence for the "no vision model" claim. They store the scene graph in a graph database
and give the LLM **Cypher queries as a tool** instead of serializing the scene into
context. Findings that map straight onto Wright:
- The LLM does **not** do quantitative geometry. Cypher computes point-to-point distance
  and point-in-bbox containment; the model only composes logic. ("operations that can
  directly compute the distance between two points or whether a point is contained within
  a bounding box.")
- **Smaller models benefit disproportionately.** GPT-4.1-**mini** + Cypher matches
  GPT-4.1 on small graphs and *beats* it on large ones. Offloading "removes failure
  modes" small models have: long-context reasoning, quantitative calc, hierarchy.
- **Two orders of magnitude fewer input tokens** vs. serialization.

This is the academic proof of `main.tex` §3.1's "'the back wall' is resolved through a
scene index, not vision." ([html](https://arxiv.org/html/2510.16643v1))

### 3.3 Small models can drive the tool surface: **BFCL / Gorilla**, **TinyLLM**
- The **Berkeley Function Calling Leaderboard** is the standard executable benchmark for
  tool-calling, with AST-based correctness over thousands of functions and serial/parallel
  calls — i.e. the exact eval methodology Bet 1 needs ("structural correctness on the
  scene graph, not image quality"). ([repo](https://github.com/ShishirPatil/gorilla) · [BFCL](https://gorilla.cs.berkeley.edu/blogs/8_berkeley_function_calling_leaderboard.html))
- **TinyLLM** (2025): sub-3B models handle agentic tool/API calling well enough for
  on-device use; medium-small families (xLAM, Qwen2.5) are strong. Supports the
  local-first claim in `main.tex` §3.5. ([html](https://arxiv.org/html/2511.22138v1))

### 3.4 Fine-tuning a small model on a DSL works — and beats bigger general models: **Text-to-CadQuery**
The fine-tuning bet has the cleanest quantitative support. Text-to-CadQuery (2025)
fine-tunes models from **124M to 7B** to emit CadQuery (a structured parametric program)
from text, on ~170k pairs (annotated semi-automatically with Gemini 2.0 Flash + human
verification):
- Qwen2.5-**3B**: 69.3% exact match vs 58.8% baseline; **48.6% lower** geometric error.
- The **124M** model *still beat* the prior Text2CAD transformer baseline, trained in
  **58 minutes**.
- Why it works (their words): pretrained code models "already excel at Python generation
  and spatial reasoning," so fine-tuning on text→DSL pairs is "highly effective" without a
  bespoke pipeline.

Read across to Wright: a small model fine-tuned on `intent → waypoint tool-calls` should
beat a large general model at *reliability*, cheaply. ([abs](https://arxiv.org/abs/2505.06507) · [html](https://arxiv.org/html/2505.06507v1)) Adjacent: CAD-Coder adds CoT + a geometric reward (GRPO) — a v2 path. ([pdf](https://arxiv.org/pdf/2505.19713))

### 3.5 You can manufacture the training data: distillation from a teacher
You don't need a human-labeled corpus. The distillation literature shows the standard
recipe: a large teacher generates traces/tasks, a small student is fine-tuned on them.
- "Distilling LLM Agent into Small Models with Retrieval and Code Tools" — transfers full
  task-solving behavior, not just answers. ([pdf](https://arxiv.org/pdf/2505.17612) · [code](https://github.com/Nardien/agent-distillation))
- "Distilling step-by-step" (Google) — small models beat larger ones with *less* data by
  training on rationales. ([Google](https://research.google/blog/distilling-step-by-step-outperforming-larger-language-models-with-less-training-data-and-smaller-model-sizes/))
- Practical: distil labs / "back-translated traces" — fine-tune on 5k–10k of your own
  agent traces for (multi-turn) tool calling. ([distil labs](https://www.distillabs.ai/) · [back-translation](https://arxiv.org/pdf/2506.19171))

**Concrete path for Wright:** run a large model (Sonnet-class) as the Resolver in
production, log `(intent, scene snapshot, emitted tool-calls, accepted/edited)` tuples,
then distill into a small/local student once you have a few thousand clean traces. The
product *is* the data flywheel.

### 3.6 LLM-driven layout is real but its failure modes argue *for* your design
Holodeck (GPT-4 + constraint optimization over 50k Objaverse assets), LayoutGPT
(CSS-style in-context numeric layouts), ATISS (autoregressive set generation), Co-Layout
(LLM → integer-programming constraints). Crucially, LayoutGPT-style free numeric output
produces "floating objects or intersecting geometries... due to the absence of spatial
constraints." That is the argument **for** named anchors + a deterministic Mutator: don't
let the model emit raw coordinates it can't validate — let it emit a *waypoint*, and let
deterministic code place the object. ([Holodeck](https://yueyang1996.github.io/holodeck/) · [LayoutGPT](https://proceedings.neurips.cc/paper_files/paper/2023/file/3a7f9e485845dac27423375c934cb4db-Paper-Conference.pdf) · [ATISS](https://arxiv.org/pdf/2110.03675) · [Co-Layout](https://arxiv.org/html/2511.12474v2))

### 3.7 Whole-scene-as-code: **SceneCraft / 3D-GPT / Holodeck 2.0**
LLM-agent-writes-Blender-Python (SceneCraft), instruction-driven modeling (3D-GPT),
language-guided generation + editing (Holodeck 2.0). These prove the agent-emits-structured-
output loop, but they target *generation* and use *large* models with broad code surfaces.
Wright's narrower, typed, named surface is the differentiator and the reliability story.
([SceneCraft](https://www.semanticscholar.org/paper/SceneCraft:-An-LLM-Agent-for-Synthesizing-3D-Scene-Hu-Iscen/ecd3091debcd2f393379508df70bceb94db0be3b) · [Holodeck 2.0](https://arxiv.org/html/2508.05899v1))

---

## 4. The Waypoint primitive layer — a concrete proposal

Waypoints are the **stable symbol table** between fuzzy language and exact geometry. Four
primitive *kinds*, each a named entity in the IR with a deterministic resolver:

| Kind | Example name | Resolves to | Used by |
|------|--------------|-------------|---------|
| **Surface ref** | `wall:back`, `wall:left` | a wall/face node id + plane | `set_wall_material` |
| **Region** | `region:living_room` | an axis-aligned 2D bbox / zone id | `set_floor_material`, containment queries |
| **Anchor** | `anchor:facing_window_1` | a position + default orientation | `place_object`, `move_object` |
| **View** | `view:hero_3q`, `view:kitchen` | a camera pose | `render_view` |

Design principles, each backed by §3:
1. **The model emits names, never coordinates** (§3.6 failure mode; §3.1 ids over floats).
2. **Resolution is a deterministic query over the IR, not vision** (§3.2). `query_region`
   and `list_scene` must be *real* server-side functions over the scene snapshot — in the
   current code they are no-op `return {ok:true}` stubs, which silently defeats the entire
   thesis. **This is the single most important thing to fix in the rebuild.**
3. **Waypoints are derived from the scene, and partly authored.** Some are computed from
   geometry (back wall = wall with max +Y centroid; window anchors = offsets from window
   openings). Some are named by the user/Studio ("the reading nook"). Both live in the IR.
4. **Extensible like SceneScript** — a new primitive kind = one new entry in the registry
   + one resolver, no architecture change.

**Stateless contract (fixes today's two bugs):** the frontend owns the IR; every
`/api/chat` call ships a *scene snapshot* + the waypoint registry; every `/api/render`
ships the *serialized live scene* (not a hardcoded string). The Resolver is stateless; the
Scene is the single source of truth.

---

## 5. Risks, failure modes, open questions

| Risk | Evidence / mitigation |
|------|----------------------|
| Aesthetic intent ("cozier", "more like Ando") doesn't decompose into typed calls | Decompose **through the Style Profile**, not model taste (`main.tex` Bet 2). Open question: how much fuzzy intent the profile can absorb before you need a bigger model. Must be measured. |
| Ambiguous reference resolution ("that wall") | Force a `query_region` round-trip before mutating; deterministic index returns candidates (§3.2). |
| Small model emits invalid calls / wrong waypoint | BFCL-style AST eval in CI (§3.3); JSON-schema-constrained / structured decoding; fall back to bigger model on low confidence. |
| Render doesn't honor scene state (object/material drift) | `main.tex` Bet 3; condition the render on a serialized scene + reference images; this is the *only* place the expensive model is, and it has the easy job (one faithful image, no iteration). |
| Building a 3D scene IR from scratch is heavy | The thesis is the *tool surface + symbol layer*, not a 3D engine. Keep the engine thin; own the IR. |
| No data to fine-tune at v1 | Don't fine-tune at v1. Ship with a hosted model, log traces, distill later (§3.5). Fine-tuning is the moat-deepener, not the MVP. |

---

## 6. Mapping to `main.tex` and a falsifiable eval plan

This research turns Bet 1 from an assertion into a measurable claim. Concrete protocol:

1. **Build a frozen intent suite** — ~100 design intents spanning every tool (set
   material, place/move object, lighting, style switch, save/restore, ambiguous
   reference, compound multi-call).
2. **Define correctness structurally** (BFCL-style): right tool, right waypoint, right
   args — graded against the resulting scene graph, *not* image quality.
3. **Sweep the model axis:** large hosted (Sonnet-class) vs small hosted (Haiku-class) vs
   local (Ollama/Qwen2.5-3B). The bet pays off if a small model clears ~90% with the
   waypoint index doing the spatial work.
4. **Ablate the index:** same model *with* vs *without* `query_region`/`list_scene` as
   real functions — quantify how much the symbol layer (not the model) is carrying the
   result. This is the experiment that proves the thesis is the *system*, not the model.
5. **(v2) Distill + fine-tune** the small model on logged traces; re-run; show the gap to
   the large model close (cf. Text-to-CadQuery §3.4).

If step 4 shows the index carries most of the accuracy and step 3 shows a small model
suffices, the moat ("tool surface + taste primitive, not the model") is demonstrated, not
just claimed.

---

## 7. Bottom line

- **The thesis is sound and well-precedented**, but no shipped product combines:
  *retained-mode scene IR* + *named waypoint symbol layer* + *deterministic spatial index*
  + *small/distilled resolver* + *render strictly downstream*, aimed at *professional
  interior designers with a persistent Style Profile*. That combination is the opening.
- **Reframe** "graphics-pipeline primitives" → **"scene IR + waypoint symbol layer."**
- **The rebuild's #1 correctness fix:** make `list_scene` / `query_region` real
  deterministic functions over a frontend-owned scene snapshot, and make `render` consume
  serialized live state. Without that, the cheap-model claim is unproven by construction.
- **Fine-tuning is a phase-2 moat**, fed by a trace-logging flywheel — not an MVP
  dependency.

### Sources
- SceneScript — [arXiv abs](https://arxiv.org/abs/2403.13064) · [HTML](https://arxiv.org/html/2403.13064v1) · [Meta](https://ai.meta.com/research/publications/scenescript-reconstructing-scenes-with-an-autoregressive-structured-language-model/)
- Structured Interfaces for Reasoning over 3D Scene Graphs — [HTML](https://arxiv.org/html/2510.16643v1)
- Berkeley Function Calling Leaderboard / Gorilla — [repo](https://github.com/ShishirPatil/gorilla) · [blog](https://gorilla.cs.berkeley.edu/blogs/8_berkeley_function_calling_leaderboard.html)
- TinyLLM (SLMs for agentic edge tasks) — [HTML](https://arxiv.org/html/2511.22138v1)
- Text-to-CadQuery — [arXiv abs](https://arxiv.org/abs/2505.06507) · [HTML](https://arxiv.org/html/2505.06507v1); CAD-Coder — [pdf](https://arxiv.org/pdf/2505.19713)
- Agent distillation — [pdf](https://arxiv.org/pdf/2505.17612) · [code](https://github.com/Nardien/agent-distillation); Distilling step-by-step — [Google](https://research.google/blog/distilling-step-by-step-outperforming-larger-language-models-with-less-training-data-and-smaller-model-sizes/); distil labs — [site](https://www.distillabs.ai/) · back-translated traces — [pdf](https://arxiv.org/pdf/2506.19171)
- Holodeck — [site](https://yueyang1996.github.io/holodeck/); LayoutGPT — [pdf](https://proceedings.neurips.cc/paper_files/paper/2023/file/3a7f9e485845dac27423375c934cb4db-Paper-Conference.pdf); ATISS — [pdf](https://arxiv.org/pdf/2110.03675); Co-Layout — [HTML](https://arxiv.org/html/2511.12474v2); SceneCraft — [Semantic Scholar](https://www.semanticscholar.org/paper/SceneCraft:-An-LLM-Agent-for-Synthesizing-3D-Scene-Hu-Iscen/ecd3091debcd2f393379508df70bceb94db0be3b); Holodeck 2.0 — [HTML](https://arxiv.org/html/2508.05899v1)
</content>
</invoke>
