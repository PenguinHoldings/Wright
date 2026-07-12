# Handoff — Wright

Read with `CLAUDE.md` (stack/commands) and `CONTEXT.md` (product). Latest session first.

> **Note (2026-07-11):** the active build plan is `research/final-mvp-plan.md` (W1–W6).
> The "Forward Plan — 2026-06-13" section below is historical: Plan A shipped (see the
> 2026-06-17 session), Plan B (RoomPlan scan) is deferred, not scheduled. The ⚠️ viewport
> gotchas in the 2026-05-22 session remain standing policy.

---

# Session — 2026-07-12 (main, latest) — W3 complete (ask_user visual questioning)

Verified live with DeepSeek V4 Flash, both acceptance paths:
"wood floor like one of my wood references, not sure which" → camera reframed, question
card with the actual reference + a swatch + "You pick →" → click → floor set, decision
logged (Session panel showed FLOOR MATERIAL=Rich Warm Oak), bill re-priced.
"make the back wall red brick, #8E3B2F" → acted immediately, no question.

- **Schema** `ask_user` in `tools.py` (options: reference/swatch/asset/text) + ASKING
  policy in the stable prompt prefix (never ask when fully specified; ≤1 per turn;
  "you pick" → use CONFIRMED PREFERENCES).
- **Loop** (`ChatPanel.tsx`): ask_user doesn't dispatch — it appends a `question` block
  and the round awaits a promise resolved by the card click. Typing bypasses the
  question (composer stays enabled via `awaitingAnswer`); a turn token (`turnIdRef`)
  stops a bypassed loop's cleanup from clobbering the new turn. `MAX_ITERS=5`.
- **Cards** `QuestionCard.tsx`; answers write to the decisions log (key from target
  wall:/region:/asset category; skipped for "you pick"/bypass). Camera focus via
  `focusOnWaypoint` (mutators.ts export).
- **Loose ends**: fixture-chat regression suite for the 4 ask scenarios (W3.4) not
  built — behavior verified live only. Asset-kind options render name tiles because
  `/thumbs/*` (W1.7 bake) doesn't exist yet.

---

# Session — 2026-07-12 (main, later) — W2 complete (references, no taste object)

W2 shipped end-to-end and was verified live (retrieval acceptance: "make the bedroom walls
like my cream plaster reference" → agent cited `seed_9`, painted 5 walls cream). **Schema
decision: `tags` dropped from RefIndex** — adjective matching is the taste object sneaking
back in; retrieval runs on materials/objects/caption/room only.

- **W2.1 import** — `backend/routes/refs.py`: `/upload` (multipart → fal URL), `/fetch`
  (page URL → og:image → re-host). Frontend `refs/import.ts` (drop + board paste + URL
  paste, optimistic blob preview → hosted swap). NOTE: the plan assumed an existing
  `/api/upload`; there wasn't one — refs routes are the upload layer now.
- **W2.2 index** — `/api/refs/index` via `fal-ai/any-llm/vision` (gemini-2.5-flash),
  strict JSON + one retry; frontend queue concurrency 2 (`refs/indexer.ts`); caption
  becomes the card note; "reading…" shimmer. Cards carry `index`, `pinned`, `source`.
- **W2.3 attach** — composer paperclip + paste-image chips; `attached_ref_urls` →
  multimodal content parts + per-turn routing to `VISION_MODEL` (config, default
  gemini-2.5-flash). Verified against OpenRouter.
- **W2.4 retrieval** — `refs/retrieve.ts` term overlap (materials 3× > objects 2.5× >
  room 2× > caption 1×), top-3 + pinned as `REFERENCE LIBRARY MATCHES` in the volatile
  prompt. Built in `resolver/client.ts` per turn.
- **W2.5 decisions + Looks** — `refs/decisions.ts` (latest-per-key, cap 24) → `CONFIRMED
  PREFERENCES` prompt block; MaterialPicker picks write back. Looks (`backend/data/
  looks.json`, `/api/catalog/looks`) seed the decision log visibly + bridge to a profile
  for render. ask_user write-back lands with W3.
- **W2.6 purge** — `extract.ts` deleted; seed cards ship pre-baked indexes (first run
  needs no API); StudioPanel → **Session panel** (Looks, library glance, decisions list).
  Old profile chips gone from the workspace; profiles persist only as the render bridge.
- **Loose ends**: SearchModal is still fake results; look refs don't load cards (Looks
  seed decisions only); composer-pasted attachments aren't added to the library; the
  filename-keyed images in `/refs/sally/` — 3 of 12 are missing files (placeholders show,
  indexes still retrieve).

---

# Session — 2026-07-12 (main) — W4 complete

W4 (curated sourcing → live bill → spec sheet) is done end-to-end; verified in the running
app (see `.claude/skills/verify/SKILL.md` for the launch/drive recipe this session persisted).

- **W4.1** `backend/data/sources.json` filled: 1–2 SKUs per catalog asset (IKEA Egypt /
  Homzmart **search** links — real product families, stable URLs). Prices are `~EGP` market
  estimates pending verified quotes; replace with deep product URLs + real prices when
  quoting for real. `config.load_sources` now reads UTF-8 (was locale-encoded → mojibake).
- **W4.3 live bill** `frontend/src/sourcing/bill.ts` — `useBill()` is the ONE place totals
  are computed (button, drawer footer, spec sheet all consume it). Furniture prices parse
  via `parsePrice` (`finishes.ts`; rejects foreign currencies, `~` marks estimates and
  flags the total approximate). `ShopButton.tsx` shows the ambient `Shop · ~EGP 365k`.
- **W4.3 spec sheet** `SpecSheet.tsx` — portal to `<body>`, Workspace root is
  `print:hidden`, so `window.print()` → clean client PDF. Opened from the drawer footer.
- **Gotchas hit**: (1) memoizing bill computation must depend on finishes-catalog
  readiness or the bill stays unpriced after the async catalog lands; (2) sourcing results
  are hard-memoized in `localStorage` (`wright.sourcing.*`) — clear after editing
  `sources.json`; (3) don't import store modules from vitest files (`localStorage` at
  module scope, node env) — pure money utils live in `finishes.ts` for that reason.
- **Remaining in the plan**: W2 (references), W3 (`ask_user`), W5 (render seam contract),
  W6 (path-tracer stretch). W1 shipped in the 2026-07-11 sessions (see git log).

---

# Session — 2026-06-17 (branch `resolver-v2`)

This session finished Plan A's resolver work and rebuilt the chat into a real agentic,
Claude/Replit-grade interface. All on `resolver-v2`, not yet merged to `main`. 12 commits
(`e65e6a6`…`df5bbd8`), 52 frontend tests green, `tsc`/`vite build` clean throughout.

## What shipped
- **A3 — reference resolution v2** (`scene/item-ref.ts`): `resolveItemRef(items, ref, ctx)`
  now resolves class+region ("the sofa in the kitchen"), proximity ("the chair near the
  hearth"), ordinal ("the second chair from the window"), and canvas selection ("this one").
  Back-compatible 2-arg form preserved. Selection plumbed client → `ChatRequest` → prompt hint
  (activates once items become canvas-selectable — **item selection UI is the one missing piece**).
- **A4 — new tools** (`tools.py`, `mutators.ts`): `scale_object` (whitelist art/rug/mirror,
  0.5–2×), `describe_scene` (read-only; rendered as a visible **card**, not a buried step),
  `set_lighting_intensity` (sun+env multiplier), `set_time_of_day` (`scene/time-of-day.ts`,
  deterministic sun azimuth/elevation/warmth). SceneCanvas honors both behind null-guards so the
  default render path is byte-for-byte unchanged. **`set_time_of_day` IBL wiring was never
  visually verified** (HMR-fragile per the gotchas below) — confirm with a hard reload.
- **Redo fix**: redo never fired because the stateless backend had no signal a redo was
  available. Now ships `can_undo`/`can_redo` + an EDIT HISTORY prompt hint.
- **Agentic loop + faithful memory** (`ChatPanel.tsx`, `client.ts`, `chat.py`): the chat is now
  a **client-driven agentic loop**. Each round's tool calls + results are appended to the convo
  as OpenAI-shaped `assistant(tool_calls)` + `role:"tool"` messages; the model sees results and
  self-corrects on error. It no longer breaks on success — it runs one more round so the model
  emits a closing confirmation (how Claude Code behaves). `MAX_ITERS=4`. Cross-turn history is
  collapsed to a faithful one-line summary per turn and bounded to ~16 messages (cheap, because
  the scene snapshot carries state). `tool_call_id`s are minted client-side (no backend id work).
- **Model-readable placement errors** (`scene/placement.ts`): `resolveAt` returns
  `{pose,label} | {error}` with specific messages (e.g. too-narrow wall reports usable run vs
  item width). This is what makes self-correction actually work — asset dimensions are the only
  error class invisible to the model (the catalog ships keys, not sizes), so "put a wide sofa on
  the narrow hallway wall" is the reliable self-correction test.
- **Chat Phase 3 + narration + editorial UI**: token-streamed replies (`message_delta` events),
  a dependency-free `<Markdown>`, a **live OpenRouter model picker** (DeepSeek V4 Flash default;
  GPT-5.4 nano / Claude Haiku 4.5 for demos — see `memory/feedback_openrouter_only.md`). The
  agent now **narrates** its work (lead-in + closing line; canned "thought" chips removed); text
  streams interleaved with tool steps as ordered blocks. Full editorial panel rework: warm
  studio atmosphere, a chunky **mallet** loader with carpentry/design phrases ("Wrighting…"),
  Inter body + Fraunces display, clickable empty-state prompts, a polished composer.

## Resolver architecture (current truth)
- Stateless backend; **tools execute on the frontend** (`scene/mutators.ts`), so the agentic
  loop lives in `ChatPanel.tsx`, not the backend. Backend `/api/chat/stream` is single-round.
- **OpenRouter only** in practice (`providers/openrouter.py`, OpenAI chat-completions). Ignore
  `providers/anthropic.py`. Default model `deepseek/deepseek-v4-flash`.
- Prompt split into cached stable prefix + volatile tail (`resolver/prompt.py`).

## Next up — render fidelity (Bet 3), the demo-critical gap
Agreed priority for next session. The editing loop is solid; the **render** is the least-proven
bet and the thing a Nawy owner actually judges (see `memory/project_nawy_gtm.md`: pitch Wright
to **Nawy Unlocked**, then YC Fall 2026). Start by auditing how scene state becomes an image:
`backend/routes/render.py`, `backend/render/fal.py`, `frontend/src/scene/serialize.ts`
(`renderDescription`), and the `render_view` tool path. Find where fidelity breaks (object
hallucination, material drift, scale), then design conditioning around it. Target: a faithful,
profile-styled, client-grade image.

## Known loose ends
- **Item selection UI** in the canvas (would activate the "this one" selection ref — plumbing is done).
- **`set_time_of_day` / `set_lighting_intensity` IBL** never visually verified — hard-reload and check.
- Hammer loader geometry was iterated blind then against one screenshot; may want a final visual pass.
- Gated surface tools (ceiling/baseboard/cornice/opening) still renderer-track, not exposed.
- Bundle ~1.6 MB (code-split deferred). `resolver-v2` not merged to `main`.

---

# Session — 2026-05-22 (branch `rebuild`)

## Where things stand
The deterministic render pipeline is working and looks good. Floor plan → Scene IR →
4-stage compiler (Resolver → Mutator → Scene → Render). The r3f viewport renders real
scanned PBR materials with IBL, ACES tone mapping, soft + contact shadows, and N8AO.
No diffusion in the core path (see `memory/project_render_pipeline_direction.md`).

Recent commits (newest first):
- `42df602` Sharpen viewport: 512 env IBL + per-material normal relief
- `222c759` Wire real PBR sets: colour tint model, PBR/procedural toggle, flash-free swaps
- `adb8055` Add 15 CC0 PBR texture sets (Poly Haven, 1K)
- `928731f` Rebuild: scene-IR + waypoint compiler, deterministic PBR viewport

Working tree is clean except `.claude/settings.local.json` (local settings, ignore).

## Render system quick map (`frontend/src/render3d/`)
- **`SceneCanvas.tsx`** — the whole viewport. Walls segmented around openings, glass panes,
  hover/select labels, MaterialPicker selection, EffectComposer (N8AO/Bloom/SMAA).
  `normalScaleByKind` and `pbrByKind` tune relief/material per surface class.
- **`textures.ts`** — dual-source `getMaps(name, hex, pbr)`. Real CC0 sets in `TEXTURE_SETS`
  (15 registered) with a procedural value-noise fallback. `MaterialMaps.tintable` decides
  whether the picker colour multiplies the albedo (paintable plaster/paint = true; natural
  wood/marble/stone = false — one set covers all colours, no per-colour variants needed).
  Async loader tracks `ready`/`loaded`; `useStableMaps` shows the instant procedural
  stand-in while a real set decodes (no black flash); `preloadRealSets()` warms on idle.
- **`wall-segments.ts`** — cuts walls into solid columns/sills/lintels + glass.
- Texture assets: `frontend/public/textures/<dir>/` (60 jpgs). Add a set by dropping a
  folder + one line in `TEXTURE_SETS` (match order is specific→generic, first match wins).

## ⚠️ Gotchas (these bit us this session)
1. **Vite HMR breaks the 3D canvas.** Any edit to `SceneCanvas.tsx`/`textures.ts` can leave
   the canvas black/half-rendered because module-level state (texture cache), the WebGL
   context, and the r3f scene graph don't survive hot-reload. **Always hard-reload
   (Ctrl+Shift+R) before judging a render change.** Several "it broke!" reports this session
   were HMR, not the code.
2. **Make render changes ONE at a time + hard-reload + verify.** A batched perf PR had to be
   fully reverted because the culprit couldn't be isolated. Don't batch viewport edits.
3. **Don't `.dispose()` geometry in a render-tied `useEffect`** — under StrictMode the cleanup
   fires on mount and disposes the live geometry → meshes vanish. (This was a real bug.)

## Possible next steps
- **Floor displacement/parallax** — the biggest remaining realism lever (depth in grout /
  plank gaps). Needs `disp` maps downloaded per floor set + subdividing the floor
  `PlaneGeometry` + a small `displacementScale`. Higher risk; do it isolated to floors and
  verify carefully. This is the one we deferred.
- **Linen fabric has no real set** — all Poly Haven fabric/cloth slugs 404'd, so "Linen Rug"
  stays procedural in PBR mode. Find a CC0 cloth set elsewhere (ambientCG) if wanted.
- **Perf (deferred, apply carefully one-by-one):** `frameloop="demand"` (needs proper
  `invalidate()` on texture-load + env-ready, else renders once then freezes — that's why it
  looked broken); `meshStandardMaterial` for plaster/generic (cheaper shader, but verify it
  actually renders on the target GPU — it appeared to drop surfaces last time); procedural
  LRU cache cap; scoped `wallPieces`. `antialias:false`, dropping `enableNormalPass`, and
  env-res were tried — env-res is safe and shipped; the others are unverified.
- GLB asset support for furniture (currently dimensioned placeholder boxes).

## Run
```powershell
make dev            # backend + frontend together
# or: cd frontend; npm run dev   |   cd backend; .venv\Scripts\Activate.ps1; uvicorn app:app --reload
cd frontend; npm run build       # tsc -b && vite build (type-check)
cd frontend; npm run lint
```
Bundle is ~1.5 MB (postprocessing) — code-split is a known future cleanup, not urgent.

---

# Forward Plan — 2026-06-13

Two workstreams agreed this session. Both have full specs below; pick one to implement
first. (A) builds directly on the in-flight edit-memory work; (B) is a new feature with
no current code.

## In-flight (uncommitted) snapshot
- **Studio board → tactile surface**: toroidal canvas, multi-select + z-order, resize
  handle, inline caption editing, stable centre-axis collision push, debounced
  localStorage writes. `StudioBoard.tsx`, `board-store.ts`, `ReferenceCard.tsx`.
- **Resolver session memory**: `edit-memory.ts` (rolling 8-entry log, persisted)
  recorded by every mutator; shipped in each `/api/chat` body; `prompt.py` formats it
  as a `RECENT EDITS` section so the model can resolve "the wall I just painted", "it",
  "the sofa". Backend stays stateless.
- **Profile-aware voice**: `StyleProfile.voice?: Record<tool, string>` overrides
  ChatPanel's thinking-aloud line per active profile.
- **Click-to-3D prototype** (untracked, `segmentation/click_3d.py`): image + premade
  mask → GLB via `fal-ai/sam-3/3d-objects`. Standalone, not yet wired.

These should be committed before either plan below lands so the diff stays legible.

---

## Plan A — Resolver + Scene editing layer (v2, deepened)

### Outcome
After this work the designer can issue any reasonable scene edit and the Resolver
dispatches a typed, reversible mutation, expressed in a spatial vocabulary that
*describes the room*. No more dead-ends from a missing verb; no more guessing what
"back wall" means in a non-rectangular room with three windows.

### Two structural changes (these come before any new tool)

#### Structural change 1 — Waypoints become a derived spatial vocabulary
Today's waypoints are a flat 4-direction grid (`wall:back/front/left/right`,
`region:living/kitchen/bathroom`, a handful of `anchor:*`). They work, but they're
*generic*. The model has to guess which wall the user means from absolute direction,
and important spatial concepts (corners, openings, alcoves, focal points, sight axes)
aren't waypoints at all.

The goal: waypoints become **a small set of primitive types — like the primitives of a
graphics pipeline (vertex, edge, face, normal, light) — derived deterministically from
the scene IR, each carrying a stable ID and a live set of descriptive attributes**.
Direction is a fallback attribute, not the default vocabulary.

Design principle (revised after review): **a waypoint's identity and its description are
separate things.** The ID is the handle the model emits in a tool call; the description
is what `resolve_ref` matches the user's phrase against. Conflating them — encoding the
description *into* the name and re-deriving the name as the scene changes — was the
original spec's mistake. See "Identity vs description" below.

##### Primitive taxonomy
`backend/scene/waypoints.py` derives the following per scene (replaces the current
ad-hoc registry build):

| Class | Primitives | Fields |
|---|---|---|
| **Surface** | `wall`, `floor_patch`, `ceiling_patch`, `opening` | edge / polygon, normal, openings[], role |
| **Edge** | `corner`, `baseline` (wall–floor), `coving` (wall–ceiling), `jamb`, `sill`, `lintel` | edge, adjacent surfaces, dihedral (convex/concave) |
| **Volume** | `region`, `niche` (concave alcove), `threshold` (volume around an opening), `reach:<anchor>:<r>` | polygon / sphere, bounding surfaces |
| **Point** | `corner_point`, `centroid`, `focal_point` (hearth, window centre, large fixture/art centre) | position, semantic source |
| **Axis / direction** | `axis:entry` (line of sight on entering), `axis:window:<opening>` (inbound light), `axis:between:<a>:<b>`, `normal:<surface>` | origin, direction |
| **Anchor** (pose = position + rotation) | `anchor:against:<wall>:<align>`, `anchor:facing:<focal_point>`, `anchor:nook:<niche>`, `anchor:flank:<focal_point>:<side>` | position, rotation, derived-from |

Composability: every waypoint can be referenced inside another waypoint's args. A tool
that takes a pose accepts any primitive that resolves to one — the dispatch layer
coerces (wall → centred anchor, niche → nook anchor, etc). This collapses today's
two-arg split (`against` vs `anchor_waypoint`) into one.

##### Identity vs description (the core of the redesign)
Each waypoint is `{ id, attributes }`:

- **`id` — descriptive-at-birth, then frozen.** When a primitive is first derived we mint
  a readable ID from its most salient feature at that moment (`wall:hearth_wall`,
  `region:reading_nook`, `niche:fireplace_alcove`). The ID **never changes** for the life
  of that primitive, even if the feature later goes away. If the hearth is removed, the
  handle stays `wall:hearth_wall` — slightly stale, but a stable, unique handle. Stability
  beats perpetual accuracy: a stable handle is what makes edit-memory back-refs, undo
  inverses, and group membership safe without an ID↔name rewrite layer.
- **`attributes` — live, structured, recomputed every scene state.** These are what carry
  current truth and what `resolve_ref` matches against:
  - `role` — `entry | facing | flanking_left | flanking_right` (once entry is known)
  - `cardinal` — `north | … ` when known (Plan B's RoomPlan provides it; null otherwise)
  - `adjacent_content` — e.g. `["fireplace", "tv"]` (drives matching "the fireplace wall")
  - `openings` — windows/doors on this surface
  - `geometry` — edge/polygon, normal, dimensions
  - `description` — a one-line English sentence generated from the above, shown in the
    prompt: *"the wall facing you as you enter, holds the fireplace, 4.2 m wide."*

The prompt presents each waypoint as **`id — description`**. The model emits the **`id`**;
the user's phrase resolves against the **attributes/description**. This kills the rename
machinery (IDs are frozen), kills the deterministic-naming brittleness (no clever
re-naming to predict — the description does the semantic work and is free to change), and
makes reference resolution *better* because the model matches against structured
descriptors rather than one overloaded string.

Why ID-collision is a non-issue: minting is deterministic and uniqueness-checked at birth
(`wall:window_wall`, `wall:window_wall_2` if a second qualifies). Salience tiebreakers
(longest edge, clockwise from entry) only decide the *birth label*; because labels never
change, the model never has to predict a re-derivation.

Bounded surface: at most ~24 waypoints enumerated in the prompt per room (priority:
surfaces > volumes > anchors > points > axes > edges). Less-salient primitives stay
derivable and resolve fine if referenced; they just aren't pre-listed.

#### Structural change 2 — Spatial relations are structured args, not a string DSL
Today the resolver passes flat args (`wall_waypoint=wall:back`). Richer placement needs
relations ("left of the hearth", "between the windows"). The **original spec proposed a
6-operator string mini-language** (`wall:hearth_wall.left_of(focal_point:hearth)`).
**Rejected on review** — it requires a bespoke parser, prompt docs for the DSL, and the
model emitting syntactically valid strings (a brand-new parse-error failure mode). LLMs
are trained to emit structured JSON tool args, not DSLs.

Instead, a pose-resolving `at:` arg takes a **structured object**:

```json
"at": { "ref": "wall:hearth_wall", "relation": "left_of", "relative_to": "focal_point:hearth" }
```

- `ref` (required) — the anchoring waypoint ID.
- `relation` (optional) — one of `left_of | right_of | opposite | adjacent_to | near | between`.
- `relative_to` (optional) — second waypoint ID, when the relation needs one.
- Bare `{ "ref": "niche:fireplace_alcove" }` is valid — relation defaults to "at/in".

No parser to write; schema validation is free; errors are structured and model-readable
(`{ error: "relation 'left_of' is undefined for volume primitive 'niche:...'" }`).
`relation` is resolved in the room's **enter-frame** by default (documented in
`backend/scene/waypoint_resolve.py`). This replaces `against`/`anchor_waypoint` entirely.

### Tool surface v2

Every tool takes a waypoint ID (or the structured `at:` object) and the dispatch layer
coerces it to the geometry the tool needs (wall → centred pose, niche → nook pose, etc.).

**Hard rule — render-gating.** A tool ships only when the Scene→Render path can visibly
show its effect. A tool that "succeeds" while the viewport shows no change is the worst
UX in the product: the model reports done, the user sees nothing, trust collapses. Each
tool below is tagged **[R]** render-backed today, or **[gate]** ship only once the
renderer supports it.

#### Surface tools
| Tool | Args | New? | Status | Notes |
|---|---|---|---|---|
| set_wall_material | wall, material_spec, (sub_region?) | tightened | [R] | `sub_region` ∈ `full \| feature_strip` (drop wainscot/chair-rail until rendered) |
| set_floor_material | floor_patch, material_spec, (sub_region?) | tightened | [R] | `sub_region` ∈ `full \| rug_zone` |
| **set_ceiling_material** | ceiling_patch, material_spec | new | [gate] | ship once ceiling surfaces render |
| **set_opening_treatment** | opening, treatment_spec | new | [gate] | curtains/blinds need geometry the viewport doesn't have yet |
| **set_baseboard** | wall \| 'all', spec | new | [gate] | edge primitive; ship once baseboard meshes exist |
| **set_cornice** | wall \| 'all', spec | new | [gate] | coving; same gate as baseboard |

The gated surface tools stay in the spec because the primitive taxonomy already derives
their target geometry (edges, ceiling patches) — they're a renderer task away, not a
resolver task away. Don't expose them to the model until the render lands.

#### Object tools
| Tool | Args | New? | Status | Notes |
|---|---|---|---|---|
| place_object | asset_key, at:, (offset?) | tightened | [R] | `at:` is the structured object above |
| move_object | item_ref, at: | tightened | [R] | |
| rotate_object | item_ref, degrees | unchanged | [R] | |
| **delete_object** | item_ref | new | [R] | item_ref ∈ id \| last_of_kind \| last_edit \| ordinal+class |
| **swap_object** | item_ref, new_asset_key | new | [R] | preserves placement; if the new asset doesn't fit, keep the anchor and report a fit warning rather than silently overlapping |
| **duplicate_object** | item_ref, at: | new | [R] | new id |
| **scale_object** | item_ref, factor 0.5..2.0 | new | [R] | **whitelist only**: art, rug, mirror. Scaling a sofa is wrong, not stylish — reject non-whitelisted categories with a model-readable error |
| **clear_region** | region | new | [R] | strip all items → graveyard |

**Grouping deferred.** `group_objects`/`ungroup` were cut. Persistent groups add state,
undo-membership complexity, and naming collisions. "The seating", "the gallery wall"
resolve as **dynamic queries** in `resolve_ref` (class + proximity to a focal point) with
none of that. Revisit explicit groups only if dynamic resolution proves insufficient.

#### Composition tools — CUT from the core plan (see appendix)
The original spec proposed `anchor_conversation`, `decorate_wall`, `light_region`,
`stage_for_photo`, `frame_view`. **Removed**, for two reasons:
1. **Vision violation.** `decorate_wall(intent='gallery')` hardcodes gallery-composition
   logic in backend Python. main.tex puts taste in the **Style Profile** and has the model
   compose via primitives. These tools move creative decisions out of the profile and into
   imperative code — the exact "a feature per intent" trap the tool-surface bet exists to
   avoid.
2. **Premature.** "Set up a reading nook" should be the model emitting several primitive
   calls guided by the profile. Only if the small model *demonstrably* fails at that do we
   reconsider. `frame_view` was also a plain duplicate of `set_view`.

See **Appendix — composition tools (deferred)** for the trigger condition to revisit.

#### Lighting / camera / state
| Tool | Args | New? | Status | Notes |
|---|---|---|---|---|
| set_lighting_preset | preset | unchanged | [R] | |
| **set_lighting_intensity** | preset, level 0..1 | new | [R] | |
| **set_time_of_day** | hour 0..24 | new | [R] | drives env IBL + window sun-axis; sequence carefully — IBL path is HMR-fragile (see gotchas) |
| apply_style_profile | profile_id, mode: `'future' \| 'rewrite'` | tightened | [R] | `rewrite` only touches items where `provenance == 'wright_ai'` |
| set_view | view_waypoint \| axis | tightened | [R] | accepts an axis waypoint (absorbs the cut `frame_view`) |
| **undo** | n=1 | new | [R] | client stack |
| **redo** | n=1 | new | [R] | client stack |
| **describe_scene** | region? | new | [R] | read-only; returns structured list (rendered as a chat block) |

### Reference resolution v2
Backend helper `resolve_ref(scene, edits, conversation_refs, selection, phrase)`
returns a structured ref `{ kind, id }` or a typed model-readable error. Capabilities:
- **Ordinal + class** — "the second sofa from the window"
- **Class + region** — "the sofa in the reading nook"
- **By colour / material** — "the terracotta wall", "the wood chair"
- **By proximity to a primitive** — "the chair near the hearth"
- **Chained back-ref** — "that one" → most recent conversation referent
- **Dynamic group ref** — "the seating" → all seating-class items clustered near a shared
  focal point; "the gallery wall" → art-class items on one wall. Computed on demand; no
  persistent group state (see "Grouping deferred").
- **Selection ref** — "this" / "the selected one" when canvas selection is present

### Undo / redo design
Two stores, separated by intent:
- `useEditMemory` (already shipped) — *for the model's context*. Last 8 edits as
  English phrases.
- `useUndoStack` (new) — *for reversal*. Capped at 32. Each entry is
  `{ forward: ToolCall[], inverse: ToolCall[] }` per user message. Compound calls
  (one prompt → many tools, or a composition tool's expansion) collapse to one undo
  step.

Inverses by tool:
- set_*_material → previous material captured at dispatch
- place_object → delete_object(item_id)
- move_object → move_object(prev_anchor)
- rotate_object → rotate_object(-degrees)
- delete_object → re-add from soft-delete graveyard
- swap_object → swap back to original asset_key
- duplicate_object → delete the new id
- scale_object → scale by 1/factor
- clear_region → re-add all from graveyard
- lighting / set_time_of_day → previous values
- apply_style_profile → previous profile_id (locked into its own undo step)

Soft-delete graveyard: removed items live on `useScene.graveyard: Item[]` until
session reset; undo restores them. Capped at 32; oldest evicted on overflow.

Hotkeys ⌘Z / ⌘⇧Z bound in `Workspace.tsx`. Per-step undo affordance in ChatPanel:
hovering a tool-call row reveals "↶ undo this step" — click emits a targeted undo
(item-id specific, not stack-pop) so undoing mid-stack works.

### UX details
- **Selection**: lift the canvas selection from `useViewer` into a Wright-owned
  `useSelection` store; ship `selection_item_ids` in the `/api/chat` request.
- **Recent-edit overlay**: a thin overlay on the canvas shows the most recent edit
  phrase for 2 s post-dispatch — a *what just happened* anchor.
- **Waypoint dev overlay** (opt-in, query string): renders each derived waypoint as a
  labelled gizmo (ID + live description) so derivation and resolution can be debugged
  visually.
- **Chat tool-call rows**: each row gets the inline undo button described above.

### Data model changes
- `Scene.graveyard: Item[]` — new.
- `Item.provenance: 'wright_ai' | 'roomplan_scan' | 'manual'` — new (foreshadows Plan B).
- `Wall.provenance` and `Wall.locked: boolean` — new (foreshadows Plan B; default
  `locked=false` for non-scanned walls).
- `Waypoint` = `{ id (frozen, descriptive-at-birth), attributes (live) }`. No name
  re-derivation; `description` is generated from attributes at prompt-format time.
- `EditRecord` stores frozen waypoint IDs directly — no rewrite layer needed.

### Files touched
**Backend (new / changed)**
- `backend/scene/waypoints.py` — NEW (primitive derivation; replaces current registry)
- `backend/scene/waypoint_id.py` — NEW (descriptive-at-birth ID minting, uniqueness check)
- `backend/scene/waypoint_describe.py` — NEW (live attributes → one-line description)
- `backend/scene/waypoint_resolve.py` — NEW (structured `at:` relation resolution)
- `backend/resolver/ref_resolver.py` — NEW
- `backend/resolver/prompt.py` — declare expanded tool schemas (no DSL; structured args)
- `backend/routes/chat.py` — accept `selection_item_ids`

(`waypoint_expr.py` and `compositions.py` from the earlier draft are dropped — no string
DSL, no composition macros in the core plan.)

**Frontend (new / changed)**
- `frontend/src/scene/mutators.ts` — implement new dispatches; wrap each user batch in
  an undo group; snapshot inverse data before forward
- `frontend/src/scene/undo-stack.ts` — NEW
- `frontend/src/scene/selection.ts` — NEW
- `frontend/src/scene/store.ts` — graveyard, provenance fields, `loadScene`
- `frontend/src/scene/waypoint-overlay.tsx` — NEW (opt-in dev overlay)
- `frontend/src/workspace/ChatPanel.tsx` — per-step undo button, voice for new tools
- `frontend/src/workspace/Workspace.tsx` — ⌘Z / ⌘⇧Z hotkey
- `frontend/src/resolver/client.ts` — ship selection in request

### Milestones (waypoints land first — everything else depends on them)
| # | Scope | Days | Acceptance |
|---|---|---|---|
| **A0** | Waypoint primitives: derivation + frozen descriptive IDs + live descriptions + structured `at:` resolution | 7 | Same scene IR → same IDs every run; IDs survive feature changes (remove hearth, `wall:hearth_wall` still resolves). Prompt enumerates ≤24 waypoints as `id — description`. Structured `at:{ref,relation,relative_to}` resolves; bad relations return structured errors. Dev overlay renders each primitive. |
| **A1** | Tool surface v2 — render-backed surfaces + objects + structured `at:` | 6 | Ships only **[R]** tools: delete_object, swap_object, duplicate_object, scale_object (whitelisted), clear_region, set_ceiling? per gate. Existing prompts still work (shimmed). Gated surface tools (baseboard/cornice/opening/ceiling) tracked but not exposed. |
| **A2** | Undo / redo + graveyard + per-step undo in chat | 5 | "Undo that" works; ⌘Z works; compound prompts collapse to one undo step; mid-stack undo via the chat row works. |
| **A3** | Reference resolution v2 (ordinal / class+region / material / proximity / dynamic-group / selection) | 7 | All ref-resolution cases work; "the seating" resolves dynamically; failures surface as model-readable errors and the model retries with an alternative ref. |
| **A4** | Lighting / camera additions (set_lighting_intensity, set_time_of_day, describe_scene) + profile-switch semantics | 3 | Time-of-day shifts env IBL coherently; describe_scene returns a clean structured list rendered as a chat block; profile switch with `mode='rewrite'` only touches `wright_ai`-provenance items. |

Total: ~4.5 working weeks (was ~5; composition tools cut, grouping deferred). Gated
surface tools (ceiling/baseboard/cornice/opening treatment) are a separate renderer
track — schedule when the viewport work for each lands.

### Edge cases
- **Stale-but-stable IDs**: a frozen ID can outlive its feature (`wall:hearth_wall` after
  the hearth is removed). This is intended — the handle stays valid and unique; the live
  `description` tells current truth. `resolve_ref` matches on description/attributes, so a
  user saying "the old fireplace wall" still lands while "the fireplace wall" may not (no
  hearth anymore) — both behaviours are correct.
- **Relation frame**: `relation: left_of` resolves in the room's enter-frame by default.
  Documented in `waypoint_resolve.py`.
- **Bad relation on wrong primitive class**: e.g. `left_of` on a volume → structured
  model-readable error; the model retries with a valid form.
- **Render-gating**: a tool whose effect can't render is not exposed to the model at all
  (not "exposed but no-op"). Gated tools live in the registry flagged off.
- **scale_object misuse**: non-whitelisted category (sofa, table…) → rejected with a
  model-readable error explaining only art/rug/mirror scale.
- **swap_object fit**: if the replacement asset's footprint doesn't fit the anchor, keep
  the anchor, place anyway, and return a fit-warning rather than silently overlapping.
- **Profile switch with mode='rewrite'**: rewrites only items where
  `provenance == 'wright_ai'`. Scanned items (Plan B) and manually-placed items preserved.
- **Compound batching**: a single user prompt that produces both a successful and a
  failed tool call → the undo step records only successes.
- **Soft-delete eviction**: undo past the eviction point fails with a clear error in chat
  ("can't undo — too far back").
- **Ordinal queries**: stable spatial sort defined as *left-to-right in the room's
  enter-frame*. Documented in `ref_resolver.py`.
- **Selection vs back-ref conflict**: explicit selection wins over conversation back-ref.
- **Waypoint budget**: if derivation produces >24 surfaceable waypoints, the trimmer
  prefers surfaces > volumes > anchors > points > axes > edges in the listed set; the rest
  stay derivable and resolve fine if referenced by description.

### Telemetry
- Per-tool success rate (dispatched OK / errored / model said "can't").
- Reference-resolution miss rate by phrase shape.
- `at:` relation-resolution failure rate (a signal the prompt's waypoint descriptions
  need work).
- Undo depth distribution per session.

### Test plan
- 15–20 fixture chats replayed against a snapshot scene; assert tool-call sequence
  and waypoint ID resolution. Lives in `backend/tests/resolver_fixtures/`. Pytest
  harness with a recorded-LLM stub.
- Snapshot tests for waypoint derivation: 3 reference scenes (rectangular,
  L-shaped, with-hearth-and-window), assert deterministic ID sets **and** that IDs are
  stable across a follow-up edit (add/remove a feature → existing IDs unchanged).
- Manual: 5-minute design session that exercises every shipped tool once against a
  scanned-feeling scene (irregular geometry, mixed provenance items).

### Appendix — composition tools (deferred)
Cut from the core plan above. Revisit **only** if, after A3 ships, replayed fixture chats
show the small model reliably *fails* to compose multi-step intents ("set up a reading
nook", "make a gallery wall") from primitives + profile — i.e. it stalls, asks for
clarification, or produces incoherent placements on >~20% of composition intents.

If that trigger fires, the fix is still **profile-first, not Python-first**: prefer
encoding composition patterns as profile data the model reads (preferred groupings, seat
counts, art-hanging heights) over hardcoding `decorate_wall`-style macros. A macro tool is
the last resort, and if added it must (a) read all taste from the active profile, never
embed it, and (b) collapse to one undo step whose `inverse` is its expanded primitives'
inverses in reverse order.

Candidates, in rough priority: `anchor_conversation` (seating around a focal point),
`light_region` (layered lighting per profile), `decorate_wall` (gallery/statement/
shelving). `frame_view` and `stage_for_photo` are **not** revisited — `set_view` +
`set_lighting_preset` already cover them.

---

## Plan B — Scan a real space → import into Wright (RoomPlan-first)

### Outcome
Designer opens Wright in the browser, taps **Scan a room**, sees a QR. Opens the Wright
iOS app on iPhone (LiDAR), the app launches RoomPlan, designer walks the room. On Save,
the captured room uploads to a Wright endpoint. The browser session polls, receives a
parsed Wright scene IR, and loads it into the viewport — walls, openings, and rough
furniture boxes — ready for the Resolver to operate on. Wall-clock target: ≤3 minutes
for a 4-wall room.

### Why RoomPlan over photogrammetry / panorama
RoomPlan returns `CapturedRoom`: walls with edges and heights, doors, windows, and
labeled furniture boxes (sofa, chair, bed, table, …). It maps 1:1 onto Wright's wall-
edge IR with no mesh-to-structure inference. Photogrammetry returns a mesh — extracting
structured walls from a mesh is its own ML project. Panorama is web-friendly but lossy
on occluded geometry. Native iOS is not a hostile gate for interior designers.

### Architecture
```
[Web]                       [Wright API]                 [iOS app]
  tap Scan Room                │                           │
  POST /api/scan/session ────▶ │                           │
  ◀── { session_id, qr, code } │                           │
  show QR + 6-digit code       │                           │
                               │ ◀── deep link opens app ──│
                               │     wright://scan/<id>    │
                               │                           │ RoomCaptureView
                               │                           │ user walks room
                               │                           │ saves CapturedRoom JSON
                               │ ◀── POST /api/scan/<id> ──│ (json + optional thumb)
                               │ parse → Wright scene IR   │
                               │ status='ready'            │
  GET /api/scan/<id> ────────▶ │                           │
  ◀── { status, scene_ir } ────│                           │
  merge modal → loadScene      │                           │
```

### What we parse
RoomPlan exports `CapturedRoom` as JSON-encodable:
- `walls[]` — transform, dimensions, completeEdges
- `doors[]`, `windows[]`, `openings[]` — child surfaces, anchored on a parent wall
- `floors[]` — polygons in room frame
- `objects[]` — category (sofa, chair, bed, table, refrigerator, stove, sink, washerDryer,
  toilet, bathtub, oven, dishwasher, television, stairs, storage, fireplace), confidence,
  transform, dimensions

We do **not** parse the USDZ mesh. The JSON is the source of truth; the USDZ is the
preview-only output. iOS sends `CapturedRoom` JSON (plus a thumbnail JPEG for the merge
modal) — no large binary upload.

### Parser (Python) → Wright IR
- Each wall transform → an edge `(start, end)` in meters in the level frame, plus height
  from `dimensions.height`. Deduplicate shared edges (shared walls between two rooms
  collapse to one — same pattern as `interpret-floorplan` already does).
- Doors/windows attach to their parent wall via the existing `wall_id` field; positions
  expressed as fractions along the parent edge.
- Floors → zones; one zone per floor polygon. Name = room category if available
  (`livingRoom`, `kitchen`, `bathroom`), else `region:room_<n>`.
- Each `object` → a placed `Item` with:
  - `assetKey: 'roomplan_box_<category>'` (a placeholder category-coloured box matching
    the captured dimensions)
  - `provenance: 'roomplan_scan'`
  - `confidence: 0..1` from RoomPlan
  - position from `transform`

Until the designer swaps in real assets, the viewport shows labelled dimensioned boxes —
a clean "scanned skeleton" look that signals "this is real, not Wright's guess".

### Wright IR additions
- `Item.provenance` — already foreshadowed in Plan A.
- `Wall.provenance` and `Wall.locked: boolean` — scanned walls are locked by default;
  the designer can unlock from the canvas if they want the Resolver to mutate them.
- `Scene.source: 'manual' | 'floorplan' | 'roomplan_scan'` — Resolver reads this to
  adjust prompt nuance ("the scene came from a real scan, mention its provenance only if
  asked").

### iOS companion app
- SwiftUI, minimum **iOS 17** (RoomPlan APIs from iOS 16 are deprecated in 17).
- One screen: **Start Scan** → `RoomCaptureView` overlay → **Save** → uploads.
- Entry: deep link `wright://scan/<session_id>`. Camera-less fallback: tap "Pair with
  code" and enter the 6-digit pairing code shown in the web UI.
- Auth: session_id is single-use, 15-min TTL, no login required for v1.
- **Distribution (no Apple Developer Program membership)**: TestFlight and App Store
  both require the $99/yr membership, which we're skipping for v1. That leaves two
  paths:
  - **Free 7-day personal-team signing** (default for v1): build in Xcode and
    cable-install onto your paired iPhone. The provisioning profile expires every 7
    days, requiring a re-install. Fine for personal demoing; bad for handing the app
    to anyone outside arm's reach.
  - **Defer to v2** when the demo needs to ship beyond your device: at that point,
    pay the $99 and switch to TestFlight without changing any app code.
- Upload: `POST /api/scan/<id>` with `multipart/form-data` (CapturedRoom JSON + 256×256
  preview JPEG). Retry with exponential backoff on transient failure.

### Pairing UX (web)
- Modal shows a QR (encodes the deep link) and a 6-digit code below.
- Status pill, polling at 1 Hz: **Waiting for iPhone → Scanning → Processing → Loaded**.
- Heartbeat from the iOS app while RoomCaptureView is open keeps the web status alive.
- Modal auto-dismisses when status transitions to `Loaded` and the merge modal opens.

### Scene merge UX (web)
After parse, the scanned IR is staged on the session record, not auto-applied. Modal:
- Side-by-side preview: current scene (left), scanned scene (right, mini orbit view).
- Three options:
  - **Replace current room** (default if the scene is empty / unmodified template)
  - **Use as floor plan only** — drop the furniture, keep walls/openings
  - **Cancel**
- On confirm: `useScene.getState().loadScene(scanned)`. `useEditMemory.clear()`,
  `useUndoStack.clear()`, chat memory clears. Scene `source` field updates.

(v1 deliberately omits "merge furniture into current room" — it implies geometry
matching which is its own problem.)

### Backend endpoints
- `POST /api/scan/session` → `{ session_id, qr_url, pairing_code, expires_at }`
- `POST /api/scan/<session_id>` (multipart) → stores parsed IR, `status='ready'`
- `GET /api/scan/<session_id>` → `{ status, scene_ir?, preview_url?, error? }`
- `POST /api/scan/<session_id>/heartbeat` → from iOS, sets `status='scanning'`
- `DELETE /api/scan/<session_id>` → cleanup
- Storage: in-memory dict keyed by session_id, 15-min TTL. No DB (per repo conventions).

### Files touched / created
**Backend**
- `backend/routes/scan.py` — NEW
- `backend/scan/roomplan_parse.py` — NEW (CapturedRoom JSON → Wright IR)
- `backend/scan/session_store.py` — NEW (in-memory TTL dict)
- `backend/main.py` — mount scan router

**Frontend**
- `frontend/src/scan/ScanPanel.tsx` — NEW (QR + status)
- `frontend/src/scan/ScanMergeModal.tsx` — NEW
- `frontend/src/scan/client.ts` — NEW (poll endpoint)
- `frontend/src/workspace/Workspace.tsx` — "Scan a Room" CTA
- `frontend/src/scene/store.ts` — `loadScene`, provenance/source fields
- `frontend/src/scene/types.ts` — provenance on Wall/Item, source on Scene

**iOS**
- `ios/Wright.xcodeproj/` — NEW Xcode project (SwiftUI app)
- `ios/Wright/ScanView.swift` — RoomCaptureView host
- `ios/Wright/CaptureCoordinator.swift` — RoomCaptureSession delegate
- `ios/Wright/Pairing.swift` — deep-link + 6-digit code entry
- `ios/Wright/Upload.swift` — multipart upload with retry
- `ios/Wright/Info.plist` — `wright://` URL scheme, camera & microphone permissions

### Milestones
| # | Scope | Days | Acceptance |
|---|---|---|---|
| **B1** | Parser + session store + endpoints | 5 | Posting a fixture CapturedRoom JSON via `curl` returns a valid Wright scene IR; `GET` retrieves it. |
| **B2** | iOS app — scan + upload | 10 | Real iPhone scan of a real room arrives in backend in ≤60 s after Save. |
| **B3** | Web pairing + merge UX | 5 | Web user taps Scan, completes loop, sees their room in the viewport; ≤3 min wall-clock for a 4-wall room. |
| **B4** | Polish | 3 | 5 demo runs without hand-holding; iOS upload retry; session expiry messaging; thumbnail in merge modal. |

Total: ~4.5 working weeks (assumes Xcode + Apple Dev account already in place; add 1
week if not).

### Edge cases
- **iOS dev environment**: confirm Xcode + Apple Developer account before starting B2.
  Without TestFlight, internal demo means side-loading via Xcode → physical device.
- **RoomPlan on furnished rooms**: partial wall occlusion is handled but object boxes
  can be noisy. Surface `confidence` per object in the merge preview so the designer
  can drop low-confidence items in one click.
- **Universal Links vs custom scheme**: `wright://` for v1 (no web-origin config
  needed); Universal Links later if the QR is scanned by the OS Camera app rather than
  the Wright app.
- **Multi-room scans**: RoomPlan supports them on iOS 17. Defer to v2 — v1 is one room
  per session. Document the limitation in the iOS scan UI.
- **Privacy**: scans contain a user's home interior. HTTPS in transit; session payload
  purged on consume; no persistence. Note in the iOS first-run screen.
- **Session expiry mid-scan**: if the 15-min TTL elapses while the user is scanning,
  iOS upload returns 410. The web UI flips to "Session expired — start over". iOS shows
  the same message and offers a "Scan to new session" CTA.
- **Co-existence with Phase-1 floor-plan upload**: both produce a scene IR via
  `useScene.loadScene`. Same loader path; the rest of Wright is source-agnostic.

### Telemetry
- Wall-clock time from QR scan to scene loaded.
- Parser failure rate per scan, by failure mode (no walls / no floor / corrupt JSON).
- iOS upload payload size and duration.
- Merge-modal choice distribution (replace / floor-plan-only / cancel).

### Test plan
- Backend: 3 fixture CapturedRoom JSONs (small / medium / multi-furniture) checked into
  `backend/tests/scan_fixtures/`. Pytest snapshot tests on parser output.
- iOS: manual run on 3 different real rooms (1-wall, 4-wall, irregular).
- Web: pairing flow tested with a `make scan-fixture` target that simulates an iOS post
  to an open session — exercises the full web UX without an iPhone.

---

## Sequencing decision

A lands first, then B. The waypoint redesign in A0 is foundational: it changes the
shape of every tool arg, so anything built before it (including Plan B's parser
output) would need to be reshaped after the fact.

- **A0 → A1 → A2** first (≈19 days). Waypoints, expanded tool surface, undo.
  This is the editing loop the demo runs through. Without it, B's scan just lands a
  read-only floor plan.
- Then **B in parallel with A3 → A4 → A5** (≈18 days for A's tail; B is ~4.5 weeks).
  Plan B uses A's IR additions (`provenance`, `locked`, `loadScene`) which are landed
  by A2.
- B's iOS work is the long pole because of the 7-day signing constraint (no Apple
  Developer Program). Personal-team signing is fine for iterating on your own device;
  expect to re-install before each demo until/unless we pay the $99 fee.

