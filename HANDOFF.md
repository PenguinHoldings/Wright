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

## Plan A — Resolver + Scene editing layer (v2)

### Outcome
After this work the designer can issue any reasonable scene edit ("delete that",
"swap it for the linen one", "undo", "what's in the kitchen?", "the second chair from
the left") and the Resolver dispatches a typed, reversible mutation. No more dead-ends
where the model says "I can't do that" because the tool surface is missing a verb.

### Gap analysis (today)
- No destructive edits (delete, clear)
- No object lifecycle (swap, duplicate, scale)
- No undo/redo — edit-memory records, but nothing is reversible
- Reference resolution misses ordinals, class-in-region, by-material queries
- No introspection tool — model can't ask the scene "what's in zone X"
- No camera/view control from chat (waypoints exist, tool doesn't)
- Profile switch semantics undefined (rewrite existing materials? or just future picks?)

### Tool surface v2 (additions in **bold**)
| Tool | Args | Notes |
|---|---|---|
| set_wall_material | wall_waypoint, material_spec, (relation, relative_to) | unchanged |
| set_floor_material | zone_waypoint, material_spec | unchanged |
| place_object | asset_key, (against+align \| anchor_waypoint) | unchanged |
| move_object | item_id, target_waypoint | unchanged |
| rotate_object | item_ref, degrees | unchanged |
| **delete_object** | item_ref | item_ref = id \| last_of_kind \| last_edit |
| **swap_object** | item_id, new_asset_key | keeps placement, reflows for size |
| **duplicate_object** | item_id, against/anchor | new id |
| **scale_object** | item_id, factor (0.5..2.0) | art/rug primarily |
| **clear_region** | region_waypoint | strip items |
| set_lighting_preset | preset | unchanged |
| **set_lighting_intensity** | preset, level 0..1 | |
| apply_style_profile | profile_id, mode='future'\|'rewrite' | explicit semantics |
| **set_view** | view_waypoint \| direction | |
| **undo** | n=1 | client stack |
| **redo** | n=1 | client stack |
| **describe_scene** | region? | read-only; returns structured list |
| query_region | region | unchanged |

### Reference resolution v2
Today's resolver handles: waypoint name; relational walls (relation+relative_to); recent
edit back-refs. We add:
- **Ordinal + class**: "the second sofa from the window", "the leftmost chair"
- **Class + region**: "the sofa in the living room"
- **By colour / material**: "the terracotta wall", "the wood chair"
- **Chained back-ref**: "that one" → most recent referent in the *conversation*, not
  just the edit log

Implementation: a single `resolve_ref(scene, edits, conversation_refs, phrase)` helper
on the backend that returns a structured ref `{ kind: 'item'|'wall'|'region', id }` or
a typed error. Failures surface as tool errors so the model self-corrects on retry.

### Undo/redo design
Two stores, kept separate by intent:
- `useEditMemory` (already shipped) — *for the model's context*, last 8 edits, formatted
  as English phrases.
- `useUndoStack` (new) — *for reversal*, capped at 32, stores `{ forward: ToolCall[],
  inverse: ToolCall[] }` per user message. Compound calls (one prompt → many tools)
  collapse into a single undo step. Wrapped by the dispatch loop in `mutators.ts`.

Inverses by tool:
- set_wall_material → previous material captured at dispatch
- set_floor_material → previous material captured at dispatch
- place_object → delete_object(item_id)
- move_object → move_object(prev_anchor)
- rotate_object → rotate_object(-degrees)
- delete_object → re-add from soft-delete graveyard
- swap_object → swap back
- duplicate_object → delete the new id
- scale_object → scale back
- clear_region → re-add all from graveyard
- lighting → previous preset/intensity
- apply_style_profile → previous profile_id

Soft-delete graveyard: removed items live on `useScene` under `graveyard: Item[]` until
session reset; undo restores them. Bounded to last 32 deletions.

Hotkeys: ⌘Z / ⌘⇧Z bound in `Workspace.tsx`. Per-step undo affordance in ChatPanel (hover
on a tool-call row reveals "↶ undo this step").

### UX details
- Selection: lift the canvas selection from `useViewer` into a Wright-owned
  `useSelection` store; ship `selection_item_ids` in `/api/chat` request; Resolver can
  treat "this" / "the selected one" as a deterministic ref.
- ChatPanel: each rendered tool-call row gets a tiny inline undo button. Clicking emits
  `undo` targeted at that exact step (item-id-targeted, not stack-pop) so undoing mid-
  stack works.
- Scene canvas: a thin overlay shows the *most recent edit* for 2 s after dispatch (the
  same phrase that goes into edit-memory) — a "what just happened" anchor.

### Data model changes
- `EditRecord` (edit-memory): unchanged.
- `UndoEntry`: new in `frontend/src/scene/undo-stack.ts`.
- `Scene.graveyard: Item[]` — new field on `useScene`.
- `Item.provenance: 'wright_ai' | 'roomplan_scan' | 'manual'` — new, foreshadows Plan B.

### Files touched
**Backend**
- `backend/resolver/prompt.py` — declare new tool schemas, document them in the system
  prompt block.
- `backend/resolver/ref_resolver.py` — NEW; structured ref resolution.
- `backend/routes/chat.py` — accept `selection_item_ids` field.

**Frontend**
- `frontend/src/scene/mutators.ts` — implement new dispatches, wrap each user batch in
  an undo group, snapshot inverse data before applying forward.
- `frontend/src/scene/undo-stack.ts` — NEW.
- `frontend/src/scene/selection.ts` — NEW (or fold into existing viewer state).
- `frontend/src/scene/store.ts` — graveyard, provenance field, `loadScene`.
- `frontend/src/workspace/ChatPanel.tsx` — per-step undo button, voice for new tools.
- `frontend/src/workspace/Workspace.tsx` — ⌘Z hotkey.
- `frontend/src/resolver/client.ts` — ship selection in request.

### Milestones
| # | Scope | Days | Acceptance |
|---|---|---|---|
| **A1** | delete_object, clear_region, undo, redo, graveyard | 5 | "Delete the sofa I just added" → gone. ⌘Z → back. Compound prompts undo as one step. |
| **A2** | swap_object, duplicate_object, scale_object | 5 | "Swap that sofa for the linen one" → asset switches in place. "Duplicate it against the right wall" → two sofas, correct alignment. |
| **A3** | ref_resolver: ordinal / class+region / by-material; selection in request | 7 | "The second chair from the left" works. "The terracotta wall" works. "Move this one" with a selection works. |
| **A4** | set_view, set_lighting_intensity, describe_scene, profile-switch semantics | 3 | "Look at it from the kitchen" works. "What's in the living room?" returns a structured list rendered as a chat block. |

Total: ~3 working weeks.

### Edge cases
- **Undo across profile switch**: profile change might invalidate edit semantics
  (different material catalog). Lock each `apply_style_profile` into its own undo step
  (no batching with other tools in the same prompt).
- **Compound batching**: a single user prompt that produces both a successful and a
  failed tool call → the undo step records only the successes.
- **Soft-delete eviction**: graveyard caps at 32 deletes; oldest evicted on overflow.
  Undo past the eviction point fails with a clear error in chat ("can't undo — too far
  back").
- **Ordinal queries depend on a stable spatial sort**: define once as
  *left-to-right in the room's enter-frame* and document in `ref_resolver.py`. Document
  what "left" means when multiple regions are on screen.
- **Selection vs back-ref conflict**: "this" with no canvas selection falls through to
  the conversation back-ref. Always prefer explicit selection when present.

### Telemetry
- Per-tool success rate (tool dispatched OK / tool errored / model said "can't").
- Reference-resolution miss rate by phrase shape.
- Undo depth distribution per session.

### Test plan
- 15–20 fixture chats replayed against a snapshot scene; assert tool-call sequence.
  Lives in `backend/tests/resolver_fixtures/`. Run via a pytest harness that stubs the
  LLM with a recorded response.
- Manual: 5-minute design session that exercises every new tool once.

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
- Distribution: TestFlight for internal demo; App Store later.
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

A and B are independent. A is lower-risk (no new infrastructure, all in this repo) and
strengthens the demo by making every edit reversible. B is higher-risk but produces the
strongest YC demo moment. Recommendation: **A1 + A2 first (≈10 days)**, then start B in
parallel with A3+A4. This lands a reversible edit loop before the scan loop arrives,
which the scan loop then plugs straight into.

