# Handoff — Wright (branch `rebuild`)

Last updated: 2026-05-22. Read with `CLAUDE.md` (stack/commands) and `CONTEXT.md` (product).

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
the scene IR and named from the room's content**. Direction is a fallback, not the
default vocabulary.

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

##### Descriptive naming rules
`backend/scene/waypoint_naming.py` applies these rules in order:
1. **Content trumps geometry** — a wall with a fireplace becomes `wall:hearth_wall`,
   not `wall:back_wall`.
2. **Role over direction** — once the entry is known, the wall opposite is
   `wall:facing_wall`, not `wall:back_wall`.
3. **Cardinal when known** (Plan B's RoomPlan provides this) — `wall:north_window_wall`
   beats `wall:big_window_wall`.
4. **Stable across edits** — removing a chair from a "reading nook" doesn't rename the
   region; adding a hearth to a blank wall *does* rename `wall:east` → `wall:hearth_wall`.
5. **Deterministic** — same scene IR → same names. Sort tiebreakers explicit (clockwise
   from entry, longest edge first).
6. **Bounded** — at most ~24 named waypoints surfaced to the prompt per room, to keep
   the system message small. Less-salient primitives stay derivable but unnamed; they
   surface only when a tool error explicitly asks for them.

##### Stable IDs vs display names
Internally each waypoint has a stable hash ID derived from its geometry +
semantic source. The display name is a function of current scene state. The Resolver
sees the name in the prompt; the dispatch records use IDs. Edit-memory entries store
IDs and rewrite to current names at prompt-format time, so a wall that's been renamed
mid-session still resolves back-refs cleanly.

#### Structural change 2 — Tool args become spatial expressions
Today the resolver passes flat args (`wall_waypoint=wall:back`). With richer waypoints,
a single arg can be a **spatial expression** chaining a waypoint with a relation.

Examples the model can emit:
- `at = wall:hearth_wall.left_of(focal_point:hearth)`
- `at = niche:fireplace_nook`
- `view = axis:entry`
- `at = centroid(region:reading_nook)`
- `at = wall:facing_wall.adjacent_to(opening:north_window)`

A tiny grammar (≤6 operators) lives in `backend/scene/waypoint_expr.py`:
`.left_of(X)`, `.right_of(X)`, `.opposite()`, `.adjacent_to(X)`, `.near(X, radius)`,
`.between(X, Y)`. Small enough to document inline in the system prompt. The model emits
expressions as strings; the dispatcher parses, resolves, and returns
model-readable errors on mismatch (e.g. `"niche:fireplace_nook.left_of: 'left_of' is
not defined on volume primitives"`).

### Tool surface v2

Every tool accepts **any** waypoint type that resolves to its expected geometry. The
dispatch layer coerces. This collapses today's tool-arg explosion (`against` vs
`anchor_waypoint`) into a single `at:` arg.

#### Surface tools
| Tool | Args | New? | Notes |
|---|---|---|---|
| set_wall_material | wall, material_spec, (sub_region?) | tightened | `sub_region` ∈ `full \| wainscot \| feature_strip \| above_chair_rail` |
| set_floor_material | floor_patch, material_spec, (sub_region?) | tightened | `sub_region` ∈ `full \| rug_zone` |
| **set_ceiling_material** | ceiling_patch, material_spec | new | mirror of floor tool |
| **set_opening_treatment** | opening, treatment_spec | new | curtains, blinds, frame paint, trim |
| **set_baseboard** | wall \| 'all', spec | new | edge primitive in action |
| **set_cornice** | wall \| 'all', spec | new | coving primitive in action |

#### Object tools
| Tool | Args | New? | Notes |
|---|---|---|---|
| place_object | asset_key, at: expr, (align?, offset?) | tightened | `at:` accepts any pose-resolving waypoint |
| move_object | item_ref, at: expr | tightened | |
| rotate_object | item_ref, degrees | unchanged | |
| **delete_object** | item_ref | new | item_ref ∈ id \| last_of_kind \| last_edit \| ordinal+class |
| **swap_object** | item_ref, new_asset_key | new | preserves placement, reflows for new size |
| **duplicate_object** | item_ref, at: expr | new | new id |
| **scale_object** | item_ref, factor 0.5..2.0 | new | art / rug primarily |
| **group_objects** | item_refs[], group_name | new | "the seating", "the gallery wall" — becomes an addressable handle |
| **ungroup** | group_name | new | |
| **clear_region** | region | new | strip all items → graveyard |

#### Composition tools (higher-order primitives — chain other tool calls)
Not new model capabilities; macros that emit ordered primitive calls so the model can
treat compositions as first-class verbs. Each one is one undo step.

| Tool | Args | Behaviour |
|---|---|---|
| **frame_view** | view_waypoint \| axis | sets camera to look along an axis or at a focal point |
| **stage_for_photo** | view_waypoint | runs a subroutine: declutter, set lighting preset, choose camera lens via render-settings |
| **anchor_conversation** | focal_point, seat_count | places seating around a focal point, respecting profile preferences |
| **decorate_wall** | wall, intent | `'gallery' \| 'single_statement' \| 'shelving'` — composes art / lighting / shelf primitives from the active profile |
| **light_region** | region, mood | adds floor / table / wall lighting per profile defaults |

#### Lighting / camera / state
| Tool | Args | New? | Notes |
|---|---|---|---|
| set_lighting_preset | preset | unchanged | |
| **set_lighting_intensity** | preset, level 0..1 | new | |
| **set_time_of_day** | hour 0..24 | new | drives env IBL + window sun-axis |
| apply_style_profile | profile_id, mode: `'future' \| 'rewrite'` | tightened | `rewrite` only touches items where `provenance == 'wright_ai'` |
| set_view | view_waypoint \| axis | tightened | accepts axis primitive |
| **undo** | n=1 | new | client stack |
| **redo** | n=1 | new | client stack |
| **describe_scene** | region? | new | read-only; returns structured list (rendered as a chat block) |

### Reference resolution v2
Backend helper `resolve_ref(scene, edits, conversation_refs, selection, phrase)`
returns a structured ref `{ kind, id }` or a typed model-readable error. Capabilities:
- **Ordinal + class** — "the second sofa from the window"
- **Class + region** — "the sofa in the reading nook"
- **By colour / material** — "the terracotta wall", "the wood chair"
- **By proximity to a primitive** — "the chair near the hearth"
- **Chained back-ref** — "that one" → most recent conversation referent
- **Group ref** — "the seating" → group_name set by `group_objects`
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
- composition tools → expanded primitives' inverses, applied in reverse order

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
  labelled gizmo so naming rules can be debugged visually.
- **Chat tool-call rows**: each row gets the inline undo button described above.

### Data model changes
- `Scene.graveyard: Item[]` — new.
- `Item.provenance: 'wright_ai' | 'roomplan_scan' | 'manual'` — new (foreshadows Plan B).
- `Wall.provenance` and `Wall.locked: boolean` — new (foreshadows Plan B; default
  `locked=false` for non-scanned walls).
- `Waypoint` ID is now a stable hash; display name is recomputed each scene state.
- `EditRecord` stores waypoint IDs, not names; format-time rewrite.

### Files touched
**Backend (new / changed)**
- `backend/scene/waypoints.py` — NEW (primitive derivation; replaces current registry)
- `backend/scene/waypoint_naming.py` — NEW
- `backend/scene/waypoint_expr.py` — NEW (expression grammar parser)
- `backend/resolver/ref_resolver.py` — NEW
- `backend/resolver/compositions.py` — NEW (composition-tool macros)
- `backend/resolver/prompt.py` — declare expanded tool schemas + expression grammar
- `backend/routes/chat.py` — accept `selection_item_ids`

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
| **A0** | Waypoint primitive taxonomy + naming + expression grammar | 7 | Same scene IR → same waypoint names every run. Prompt enumerates ≤24 waypoints per room with descriptive labels. `wall:hearth_wall` resolves. `centroid(region:reading_nook)` resolves. Bad expressions return model-readable errors. Dev overlay renders each primitive. |
| **A1** | Tool surface v2 — surfaces + objects + collapsed `at:` arg | 7 | New: set_ceiling_material, set_opening_treatment, set_baseboard, set_cornice, delete_object, swap_object, duplicate_object, scale_object, group_objects, clear_region. Existing prompts still work (shimmed). |
| **A2** | Undo / redo + graveyard + per-step undo in chat | 5 | "Undo that" works; ⌘Z works; compound prompts collapse to one undo step; mid-stack undo via the chat row works. |
| **A3** | Composition tools (anchor_conversation, decorate_wall, light_region, frame_view, stage_for_photo) | 5 | "Set up a reading nook in the left alcove" emits a coherent chain of primitive calls; two contrasting profiles produce visibly different results from the same intent. |
| **A4** | Reference resolution v2 (ordinal / class+region / material / proximity / group / selection) | 7 | All ref-resolution cases above work; failures surface as model-readable errors; the model retries with an alternative ref on failure. |
| **A5** | Lighting / camera additions (set_lighting_intensity, set_time_of_day, describe_scene) + profile-switch semantics | 3 | Time-of-day shifts env IBL coherently; describe_scene returns a clean structured list rendered as a chat block; profile switch with `mode='rewrite'` only touches `wright_ai`-provenance items. |

Total: ~5 working weeks.

### Edge cases
- **Waypoint churn**: edits that rename a waypoint (adding a hearth → `wall:east`
  becomes `wall:hearth_wall`) must not break edit-memory back-refs. Resolution above
  (IDs internal, names at format time).
- **Expression frame**: `wall:hearth_wall.left_of(focal_point:hearth)` — "left of"
  relative to whose frame? Default: the room's enter-frame. Document in
  `waypoint_expr.py`.
- **Composition tool failure**: if one expanded primitive fails, the macro continues
  with the rest and reports per-step results. Only successful primitives go into the
  undo step's `inverse`.
- **Profile switch with mode='rewrite'**: rewrites only items where
  `provenance == 'wright_ai'`. Scanned items (Plan B) and manually-placed items
  preserved.
- **Compound batching**: a single user prompt that produces both a successful and a
  failed tool call → the undo step records only successes.
- **Soft-delete eviction**: undo past the eviction point fails with a clear error in
  chat ("can't undo — too far back").
- **Ordinal queries**: stable spatial sort defined as *left-to-right in the room's
  enter-frame*. Documented in `ref_resolver.py`.
- **Selection vs back-ref conflict**: explicit selection wins over conversation
  back-ref.
- **Waypoint budget**: if naming produces >24 named waypoints, the trimmer prefers
  surfaces > volumes > anchors > points > axes > edges in the named set; unnamed
  primitives stay derivable.

### Telemetry
- Per-tool success rate (dispatched OK / errored / model said "can't").
- Reference-resolution miss rate by phrase shape.
- Waypoint expression parse failure rate (grammar errors are a signal the docs in the
  prompt need work).
- Undo depth distribution per session.

### Test plan
- 15–20 fixture chats replayed against a snapshot scene; assert tool-call sequence
  and waypoint-name resolution. Lives in `backend/tests/resolver_fixtures/`. Pytest
  harness with a recorded-LLM stub.
- Snapshot tests for waypoint derivation: 3 reference scenes (rectangular,
  L-shaped, with-hearth-and-window), assert deterministic name sets.
- Manual: 5-minute design session that exercises every new tool once against a
  scanned-feeling scene (irregular geometry, mixed provenance items).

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

