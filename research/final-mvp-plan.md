# Final MVP Plan — The Professional Session Workspace

_July 2026. The definitive plan for the YC-ready, Nawy-pitchable product. Supersedes the
earlier demo-build plan (now deleted); its two disciplines carry forward: the demo is
judged on a **90-second loop** (floor plan in → styled → edited conversationally without
drift → photoreal render → shoppable package), and the edit loop must pass a
**flawless-run gate** before anything ships. Written for execution by agents: every
workstream specifies files, schemas, and acceptance criteria._

---

## 0. Product definition (settled in discussion, 2026-07-03)

**Wright is the live design session workspace.** An interior designer, event/wedding
planner, or sales agent designs a space *with a client's references, in real time*:
floor plan in → furnished 3D → directed conversationally and by hand → every change
exact, every ambiguity resolved with a visual question from the client's own references
→ the session ends in an approved design and a priced, shoppable spec sheet.

- **YC-first**: "Cursor for spatial design" + "every design becomes a transaction."
  Designers/planners are the customer (per-seat SaaS). The original vision holds:
  designer directs, model produces, scene is the medium.
- **Nawy is an enterprise partner, not the identity**: their Unlocked agents run the
  same session against off-plan units; the spec sheet is their furnish package. If Nawy
  passes, the product loses one deal, not its reason to exist.
- **Wedding/event planners**: same loop, venue plan + rental BOM. No extra build.

### Decisions locked
| Decision | Call |
|---|---|
| Timeline | ~4 weeks |
| Center of gravity | **The viewport.** Professional, 3ds-Max-adjacent. Full unit good at orbit distance; one hero room near-archviz in first person. |
| Direct manipulation | **In scope, full**: drag-move + rotate handle + wall snapping, wired into collision + undo. |
| Path-traced stills | Stretch goal, week 4, isolated experiment. |
| Style Profile | **Killed as a taste object.** No weighting, no mood keywords, no distill step. Replaced by: reference library + factual index + confirmed-decisions log. |
| VLM usage | Factual indexing only (cheap, reliable); never holistic taste extraction. Multimodal resolver turns only when the user explicitly attaches a reference. |
| Sourcing | Curated catalog is the v1 product. Finishes priced by area from the scene IR. Bill → exportable spec sheet. |
| Render (photoreal) | Co-founder's lane. This plan ships the seam (viewport capture + serialized scene + reference images contract). |
| Agent questioning | Ask only on genuine ambiguity, ≤1 question/turn, always visual, camera frames the target. |

### Ground-truth code facts this plan builds on
- Chat is a **client-driven agentic loop** (`ChatPanel.tsx`, `MAX_ITERS=4`); tools execute
  frontend-side in `scene/mutators.ts`; backend `/api/chat/stream` is stateless,
  single-round, OpenRouter-only (`providers/openrouter.py`), prompt split stable/volatile
  in `resolver/prompt.py`.
- `resolver/prompt.py` currently injects **no profile at all** (removed for biasing
  explicit choices — see `_volatile_suffix` docstring). The replacement is §3's
  CONFIRMED PREFERENCES block, which does not have that failure mode.
- `studio/extract.ts` is a filename stub; the board (`board-store.ts`) is decorative.
- `render/fal.py` is text-only `flux/dev`; no image conditioning.
- Viewport: r3f + `meshPhysicalMaterial`, dual-source textures (`textures.ts`,
  16 Poly Haven 1K sets + procedural fallback), walls segmented around openings
  (`wall-segments.ts`), no ceilings, orbit-only camera, synthetic 4-Lightformer env.
- Selection store exists (`scene/selection.ts`); undo stack exists (`scene/undo-stack.ts`,
  `begin()/commit()` groups); edit memory exists (`scene/edit-memory.ts`).
- Catalog: 12 Sketchfab GLBs (`backend/data/assets.json`); `sources.json` empty;
  sourcing provider seam live (`services/sourcing.py`, curated + ddgs search).
- ⚠️ HMR breaks the canvas — **every viewport change: one edit, hard reload, verify**
  (see HANDOFF gotchas; never batch viewport edits).

---

## W1 — The professional viewport ★ center of gravity (~2 of 4 weeks)

Goal: full unit reads as confident archviz at orbit distance; the hero room reads
near-photoreal in first person; interacting with the scene feels like 3D software.

### W1.1 Camera system (first-person + animated rig)
**New file** `frontend/src/render3d/camera-rig.ts` + component changes in `SceneCanvas.tsx`.
- Zustand store `useCameraRig`: `{ mode: 'orbit' | 'firstperson', focusRequest: FocusTarget | null, savedViews: NamedView[] }`.
- **Orbit** stays `OrbitControls` (current behavior, `makeDefault`).
- **First-person**: eye height 1.60 m. Desktop-friendly controls: click-drag to look
  (no pointer lock by default — pointer lock feels like a game; drag-look feels like a
  tool), WASD/arrow keys to move, scroll = dolly. Movement clamped to the floorplate
  polygon inset by 0.3 m (use zone polygons from `useScene`; simple point-in-polygon —
  no physics). Collision with furniture NOT required (clip-through is normal in pro
  viewports).
- **Transitions**: a `CameraAnimator` component inside `<Canvas>` using `useFrame`:
  ease position+target over 700 ms (cubic ease-in-out) whenever mode changes or a
  `focusRequest` lands. While animating, disable controls; re-enable on settle.
- **View chips** (UI, bottom-center of canvas): `Orbit · Walk · [named views]`. Named
  views come from `scene/waypoints.ts` view waypoints; the `set_view` tool sets
  `focusRequest` instead of an instant jump.
- Acceptance: toggling Walk lands at eye height facing the room center; no jump cuts
  anywhere; `set_view` glides.

### W1.2 Camera-follows-edit
- `mutators.ts`: after a successful dispatch that has a spatial target (wall material,
  place/move/swap/rotate/scale object, floor material), compute the target's world AABB
  and call `useCameraRig.getState().requestFocus({ box, soft: true })`.
- `soft: true` = only move if the target is outside the current frustum or subtends
  < ~15% of the viewport — don't yank the camera for something already visible.
- Debounce: compound turns (several tool calls) focus once, on the **last** mutating call
  (implement: focus requests within 400 ms collapse to the latest).
- Acceptance: "put a sofa on the back wall" glides to frame the sofa; three edits in one
  directive produce one glide, not three.

### W1.3 Ceilings + baseboards (the "open game box" fix)
- **Ceiling**: new `Ceiling` component in `SceneCanvas.tsx` — one plane per zone polygon
  at `wall.height`, material = white plaster set (recolorable), `side: BackSide` normal
  facing down, receives shadows. **Visibility rule**: hidden in orbit mode when the
  camera is above `wall.height` (the dollhouse read stays), shown in first-person and in
  low-orbit. Add `ceiling?: Material` to `ZoneNode` (`scene/types.ts`) defaulting to
  white plaster; **un-gate `set_ceiling_material`** in `tools.py` + `mutators.ts` once
  visible (HANDOFF render-gating rule satisfied).
- Check interior light levels in first person with ceilings on (the IBL is an exterior
  dome): if rooms go dark, add one soft `pointLight`/`rectAreaLight` per zone centroid at
  0.8 × ceiling height, intensity tied to the lighting preset. Verify in isolation.
- **Baseboards**: in the `Wall` component, for each **solid** piece from `wallPieces()`,
  add a thin box strip (h 0.10 m, depth `WALL_THICKNESS + 0.02`) at floor level, same
  material as the wall but 8% darker, or white-painted for plaster walls. Skips openings
  automatically because it follows solid pieces. Cheap, huge realism-per-triangle.
- Acceptance: first-person hero-room screenshot shows closed volume, base detail, no
  cave-darkness.

### W1.4 Lighting upgrade: real HDRI
- Download 2–3 CC0 interior-appropriate HDRIs from Poly Haven (e.g. a neutral daylight
  exterior for windows + a soft studio) into `frontend/public/hdri/`.
- Replace `StudioEnvironment`'s Lightformer rig with `<Environment files=...>` behind the
  same `intensity`/`color` API; keep the Lightformer version as a code-path fallback flag.
- Re-tune after swap (in this order, one at a time): `toneMappingExposure`,
  per-kind `envMapIntensity` in `pbrByKind`, N8AO `intensity`.
- ⚠️ Highest-risk visual change in the plan — do it early in a clean session, hard-reload
  per step, screenshot before/after.
- Acceptance: glass, marble, and wood reflections show believable environment detail;
  golden-hour preset still reads warm (env color multiply still applies).

### W1.5 Texture fidelity
- **2K upgrades** for hero-camera surfaces only: `wood-floor` (oak), `plaster`,
  `marble`, `brick`, `dark-wood`. Same Poly Haven slugs at 2K into the same folders with
  the `_2k` filenames; update the `ph()` calls per set. Others stay 1K.
- **Real fabric set**: Poly Haven fabric slugs 404'd (HANDOFF) — pull a CC0 cloth/linen
  set from ambientCG (e.g. `Fabric030`) into `public/textures/linen/`, register with
  `match: 'linen'` and a generic `match: 'fabric'` fallback entry. Kills the procedural
  read on upholstery in PBR mode.
- Per-set `normalScale` audit at first-person distance (1–2 m): plaster ≤ 0.5 so walls
  don't look like stucco soup; wood/brick can hold ~1.0.
- Acceptance: standing 1.5 m from the hero wall/floor, no visible tiling repeat within
  the frame, no procedural-noise read on any hero surface.

### W1.6 Direct manipulation (gizmos) — the "real tool" signal
**New file** `frontend/src/render3d/ItemGizmo.tsx`, integrated in `SceneCanvas.tsx` for
the selected item (selection store already exists).
- **Drag-move**: pointer-down on a selected item starts a drag; raycast against the
  y=0 plane; move the item's `[x, y]` (scene metres). Live feedback each frame; on
  drop, dispatch through the SAME mutation path as chat (`move_object` with an explicit
  position form — add `at: { position: [x, y] }` support in `placement.ts` resolveAt) so
  collision (`scene/collision.ts`), edit-memory, and undo all engage. During drag show a
  ghost (item at 60% opacity) + the existing `SelectionRing`; invalid drop (collision)
  = ring flashes red, item returns.
- **Wall snapping**: while dragging within 0.35 m of a wall edge (walls from
  `useScene`), snap: back face flush (`WALL_THICKNESS/2 + depth/2` offset), rotation
  aligned to face the room (reuse the flush-alignment math in `placement.ts`).
  Visual cue: the wall's hover highlight while snapped. Hold `Alt` to suppress snapping.
- **Rotate handle**: a small arc handle on the selection ring; drag to rotate about Y,
  free by default, `Shift` = 15° detents. Dispatch `rotate_object` on release.
- **Keyboard**: arrows nudge 0.05 m (`Shift` = 0.25 m), `R` rotates 15°, `Del` deletes
  (via `delete_object` so the graveyard/undo work), `Esc` cancels an active drag.
- **Undo integration**: `useUndoStack.begin()` on drag start, `commit()` on drop —
  one undo step per gesture. **Edit-memory**: record as `moved <asset> manually` so the
  resolver can reference it ("the sofa I just moved").
- **Camera guard**: while a gizmo drag is active, disable OrbitControls
  (`controls.enabled = false`) — re-enable on release.
- Acceptance: sofa can be dragged across the room, snaps flush to a wall with correct
  facing, rotates with detents, ⌘Z reverts the gesture, and the agent correctly resolves
  "move the sofa I just moved a bit left" afterwards.

### W1.7 Asset quality pass (with W4's sourcing — same list)
- Audit the current 12 GLBs at first-person distance; score keep/replace.
- Target **~20 hero assets** across sofa / armchair / coffee table / side table / dining
  / rug / floor+table lamp / shelving / art / plant / curtain-adjacent decor. Sources:
  high-quality CC0 (Poly Haven models,, Sketchfab CC0 filtered 4.5★+) or purchased.
  Criteria: real PBR materials (not baked-flat), < 5 MB, plausible scale.
- For each: catalog entry (`assets.json`) with true dimensions, `transform` corrective
  offsets, `profile_tags`, description; **baked thumbnail** (`frontend/public/thumbs/
  <key>.jpg`, ~512px) — one-off Node script `scripts/bake-thumbs.mjs` using
  puppeteer against a minimal three.js turntable page, or manual screenshots if faster.
  Thumbnails feed W3's asset option cards and W4's spec sheet.
- Acceptance: every catalog asset looks intentional at 1.5 m in the hero room; no
  tinted-box fallbacks reachable from the catalog.

### W1.8 Chrome diet (professional surface)
- **New file** `frontend/src/dev.ts`: `export const DEV = new URLSearchParams(
  location.search).has('dev')`.
- Behind `DEV`: PBR/Procedural toggle, provider picker, model picker, Reset button.
  Product surface keeps: view chips (W1.1), Render, Shop, and the composer.
- Hover labels: sentence case, 10px, neutral ring (drop the uppercase gold shout);
  selection = `SelectionRing` + a 1px outline pass, kill the emissive glow on meshes
  (`glow` prop → outline only). Header: replace the hardcoded "Studio Bracq · Living
  room, Antwerp" with an editable project name persisted in `useScene` (`scene.name`).
- Acceptance: a screen recording of a session shows zero developer furniture.

---

## W2 — References: library + index + attach + retrieve (no taste object)

Replaces the Style Profile pipeline. **Delete-list** at the end of this section.

### W2.1 Reference library (import layer)
- Rename concept: board → **Library** (the spatial canvas in `StudioBoard.tsx` survives
  as the browsing view; its arrangement carries **no semantics**).
- `board-store.ts` → extend card shape:
  ```ts
  interface ReferenceCard {
    id: string
    url: string            // fal-uploaded URL (canonical) — localStorage keeps URL only
    source: 'upload' | 'paste' | 'url'
    index?: RefIndex       // §W2.2, filled async
    pinned?: boolean       // pinned refs ride along in every resolver turn (text index only)
    addedAt: number
  }
  ```
- **Import paths** (all land in the same `add()`):
  1. Drag-drop (exists).
  2. **Clipboard paste** — `window` `paste` listener (screenshot workflow; this is how
     real users collect references).
  3. **URL paste** — detect a URL in the paste/composer; backend
     `POST /api/refs/fetch { url }` fetches the page server-side, extracts `og:image`
     (or the URL itself if it's an image), uploads to fal, returns the image URL.
     Handles Pinterest pin pages. New route `backend/routes/refs.py`.
- Images are uploaded via the existing `/api/upload` (fal) so references have stable
  URLs the backend/render can consume; never store base64 in localStorage.

### W2.2 Factual index (the only VLM use at rest)
- Schema (`frontend/src/refs/types.ts` + pydantic mirror):
  ```ts
  interface RefIndex {
    caption: string          // one sentence, factual
    objects: string[]        // ["sofa","arched window","credenza"]
    materials: string[]      // ["red brick","oak","linen"]
    colors: string[]         // dominant hexes, 3-5
    room?: string            // "living room" | "bedroom" | ...
    tags: string[]           // ["warm","minimal"] — descriptive, not a taste model
  }
  ```
- `POST /api/refs/index { image_url }` → `RefIndex`. Implementation: `fal-ai/any-llm/
  vision` with `google/gemini-2.5-flash` (same path `interpret-floorplan` already uses),
  strict JSON schema in the prompt, one retry on parse failure. Cost ≈ fractions of a
  cent per image, called once per reference, cached in the card. Failure mode: card
  keeps `index: undefined` and simply isn't retrievable — never blocks import.
- Frontend queues indexing on add (concurrency 2), shows a subtle "reading…" shimmer on
  the card, then renders the caption as the card note (replaces `extract.ts` output).

### W2.3 Explicit attach (multimodal turns)
- Composer: an attach affordance + paste-image-into-composer; attached refs render as
  small chips above the input. `ChatRequest` gains `attached_ref_urls: string[]`.
- `backend/routes/chat.py` / `providers/openrouter.py`: when `attached_ref_urls` is
  non-empty, the user message becomes multimodal content parts
  (`[{type:'text'},{type:'image_url'}...]`) **and the request routes to a
  vision-capable model** (config `VISION_MODEL = 'google/gemini-2.5-flash'` on
  OpenRouter) for that turn only; text-only turns keep the default model. Prompt
  addition (stable prefix): "When images are attached, they are the user's reference
  for THIS directive — match their materials/colours/objects as closely as the catalog
  allows, and say which reference you matched."
- Acceptance: paste a brick photo + "make the back wall like this" → wall gets a brick
  material spec with a colour sampled from the image, narration cites the reference.

### W2.4 Retrieval (references reach the agent without being attached)
- **New file** `frontend/src/refs/retrieve.ts`: `retrieve(query: string, k=3)` — tokenize
  the user directive, score cards by term overlap against `index.materials/objects/tags/
  caption` (simple TF weighting; no embeddings at this library size). Returns cards+scores.
- Per chat turn, the client runs retrieval on the user text and ships the top-3 as
  compact text (`REFERENCE LIBRARY MATCHES: ref_12 — "red brick loft wall; materials:
  red brick, steel" …`) in the request; `prompt.py` places it in the volatile suffix.
  The model can then (a) use a matched ref's facts directly, or (b) surface refs as
  options in an `ask_user` question (W3) by their ids.
- Pinned refs (§W2.1) are always included regardless of retrieval.

### W2.5 Confirmed-decisions log (the honest "profile")
- **New file** `frontend/src/refs/decisions.ts` — zustand + localStorage:
  ```ts
  interface Decision { key: string   // 'wall_material' | 'floor_material' | 'sofa' | ...
                       value: string // 'red brick' | 'sofa.leather_classic'
                       refId?: string; at: number }
  ```
- Appended when: the user answers an `ask_user` question; the user picks in
  MaterialPicker; the user explicitly names a material/asset that dispatches cleanly.
  Latest decision per key wins; cap 24.
- Injected each turn in the volatile prompt as:
  `CONFIRMED PREFERENCES (user-chosen this project — prefer these when the user is
  unspecific; NEVER override an explicit request): wall_material=red brick (ref_12); …`
- This replaces the removed profile block **without** the substitution bug: it contains
  only things the user actually chose, and the framing subordinates it to explicit words.
- **Looks** (curated starting points, e.g. for Nawy units): a Look = a set of reference
  cards + a seed decisions list + a `render_style_prompt` string. Stored in
  `backend/data/looks.json`, replacing `profiles.json`'s role. Choosing a Look loads its
  refs into the library (tagged) and seeds the decision log. Hand-curated — no distill.

### W2.6 Delete-list (the gimmick purge)
- `studio/extract.ts` (filename stub) — delete; `seed.ts` reseeded with a real
  curated reference set (with pre-baked indexes checked in, so first-run needs no API).
- `StyleProfile.material_palette / object_preferences / mood_keywords / voice` consumers
  — retire from the resolver path (render keeps `render_style_prompt` via Looks).
- Board arrangement semantics: none were implemented — ensure none get added.
- `StudioPanel.tsx` → becomes the **Session panel**: active Look name, 3–4 library
  thumbnails, the confirmed-decisions list (each row: swatch/thumb + value + source ref),
  and "open Library". This is the visible, honest identity of the project.

---

## W3 — Visual questioning (`ask_user`)

### W3.1 Tool schema (`backend/resolver/tools.py`)
```json
{ "name": "ask_user",
  "description": "Ask the user ONE visual question when a directive is genuinely
    ambiguous after checking CONFIRMED PREFERENCES and REFERENCE LIBRARY MATCHES, or
    conflicts with a confirmed preference. Never ask when the directive is fully
    specified. Options should be visual (reference/swatch/asset) whenever possible.",
  "input_schema": { "type":"object", "properties": {
    "question": {"type":"string"},
    "target":   {"type":"string", "description":"waypoint or item id to frame, e.g. 'wall:back'"},
    "options":  {"type":"array","minItems":2,"maxItems":4,"items":{"type":"object",
      "properties":{
        "label":{"type":"string"},
        "kind":{"type":"string","enum":["reference","swatch","asset","text"]},
        "ref_id":{"type":"string"},
        "hex":{"type":"string"}, "texture":{"type":"string"},
        "asset_key":{"type":"string"}},
      "required":["label","kind"]}}},
    "required":["question","options"] } }
```
- Prompt rules (stable prefix): trigger policy above + "at most one ask_user per turn;
  if the user answers 'you pick', choose using CONFIRMED PREFERENCES and proceed."

### W3.2 Client loop integration (`ChatPanel.tsx`)
The loop is already client-driven; `ask_user` is a tool whose "result" is the user's
click, arriving asynchronously:
- In `onToolCall`, `ask_user` does NOT hit `mutators.dispatch`. It appends a new block
  kind `question` (`{ id, question, target?, options, answer?: string }`) and returns a
  **pending** marker.
- Refactor the round loop: collect calls as today; if a round contains an `ask_user`,
  after the stream ends the loop `await`s a promise resolved by the card click
  (store the resolver in a ref keyed by block id). The click writes
  `role:"tool"` content `chosen: <label>` (plus `ref_id` when present) into `convo`,
  patches the block to its answered state, and the loop continues to the next iteration
  (respecting `MAX_ITERS` — bump to 5 to leave room for question + act + confirm).
- A "You pick" ghost button resolves with `chosen: designer's choice — use confirmed
  preferences`. If the user types a new message instead of clicking, resolve the pending
  question with `chosen: (user replied in chat instead)` and let the new message flow
  normally (never leave a dangling await — tie it to component unmount too).
- On `ask_user` with `target`, fire `useCameraRig.requestFocus` (W1.2) so the camera
  frames what's being asked about.

### W3.3 Option cards (`frontend/src/workspace/QuestionCard.tsx`)
- `reference` → the library card's image (by `ref_id`), 16:10 crop, caption under.
- `swatch` → a 96px square rendered from the texture engine (`getMaps(texture, hex,
  true)` onto a tiny always-on canvas is overkill — instead show `hex` fill overlaid
  with the matching texture set's albedo thumbnail if registered, else flat hex).
- `asset` → the baked thumbnail from W1.7 (`/thumbs/<key>.jpg`) + name + price (W4).
- `text` → plain chip. Answered state: chosen card keeps full opacity + accent ring;
  others fade. Cards stay inert in history (no re-answering).
- Every answered question writes to the decisions log (W2.5) with `refId` when the
  chosen option carried one.

### W3.4 Acceptance
- "Make the back wall brick" with two brick refs in the library → camera glides to the
  back wall → question card shows the two actual reference images → click → wall
  changes to that brick, decision logged, and repeating the directive later asks nothing.
- "Make the back wall red brick, #8E3B2F" asks nothing, ever.
- Fixture chats (existing test harness pattern) cover: ambiguous-with-refs,
  fully-specified, conflict-with-confirmed-preference, "you pick".

---

## W4 — Curated sourcing → live bill → spec sheet

### W4.1 Curated SKUs (content, not code)
- Fill `backend/data/sources.json` for every W1.7 hero asset: 1–2 SKUs each
  (`asset_key → [{title, retailer, url, price, currency, image}]`). Provider seam
  already returns these as the "This piece" row.
- Egypt-relevant retailers where possible (the Nawy story), else IKEA/global — the
  point is *real, priced, linkable*.

### W4.2 Priced finishes from the scene IR (the differentiator)
- **New file** `backend/data/finishes.json`: material name → `{ price_per_m2 | price_per_L
  + coverage_m2_per_L, retailer, url }` for the registered texture sets (paint, oak
  floor, marble, brick…).
- **New file** `frontend/src/sourcing/quantities.ts`:
  - Wall area: per wall, Σ solid-piece areas from `wallPieces(wall, openings)` (already
    computes exact solid geometry around openings) → paint litres =
    `area / coverage`, rounded up to whole litres.
  - Floor area: zone polygon shoelace area → flooring m² × 1.1 waste factor.
- ShopDrawer gains a **Finishes** section: rows like `Oak floor — living room — 28 m² —
  EGP 19,600`, from live scene state.

### W4.3 Live bill + spec sheet
- `shop-drawer-store.ts`: subscribe to `useScene` — any item/material change recomputes
  the total; the Shop button shows the running total (`Shop · EGP 512k`) so price is
  ambient during the session (subtle, not a cash register).
- **Spec sheet export**: a print-stylesheet route (`window.print()` on a dedicated
  `SpecSheet` view): project name, hero render (latest), items table (thumb, name,
  retailer, price), finishes table (material, area/qty, price), total. Browser
  print-to-PDF — zero backend work, looks professional with the existing type system
  (Fraunces display + Inter).
- Acceptance: swap the sofa via chat → total changes; export produces a client-ready
  PDF with every line item real.

---

## W5 — Render seam (co-founder's lane; ship the contract)

- `POST /api/render` request grows to:
  `{ description, viewport_image_url?, reference_urls?: string[], camera?: {position,
  target, fov}, look_id }`.
- Frontend implements capture: store the `gl`/scene/camera refs via `onCreated`; on
  render request, `gl.render(scene, camera)` then `gl.domElement.toBlob()` (set
  `preserveDrawingBuffer: false` but capture synchronously right after an explicit
  render call), upload via `/api/upload`, pass the URL + top-3 pinned/attached
  reference URLs + `renderDescription()`.
- `render/fal.py` stays as-is until his pipeline lands; the contract means his work and
  the current path are swappable behind one route. (If his lane slips, the fallback:
  `fal-ai/nano-banana-2/edit` with the viewport image + references — the proven model —
  is a ~1-day integration on this same contract.)

## W6 — Stretch (week 4 only, isolated): path-traced stills
- `frontend/src/render3d/PathTracedStill.tsx` using `three-gpu-pathtracer`: on "Quality
  still", snapshot the current three scene into the path tracer, progressive render to
  a canvas overlay with a sample counter, save/export.
- Time-boxed to 3 days; known risks: GLB material compat, GPU memory on big scenes,
  env sampling. If it fails the time-box, cut with zero dependencies (nothing else in
  the plan references it).

---

## Sequencing (4 weeks)

```
Week 1  W1.4 HDRI → W1.5 textures (early: riskiest visual work, clean sessions)
        W1.8 chrome diet, W1.1 camera rig (orbit+walk+transitions)
        W2.1–2.2 library import + index endpoint      [parallel: backend + refs lane]
Week 2  W1.6 gizmos (full week's headline)
        W1.2 camera-follows-edit, W1.3 ceilings + baseboards
        W2.3–2.5 attach, retrieval, decisions log
Week 3  W3 ask_user end-to-end (loop refactor + cards + camera focus + write-back)
        W1.7 asset pass + thumbnails                  [content-heavy, parallelizable]
        W4.1–4.2 SKUs + finishes pricing
Week 4  W4.3 live bill + spec sheet, W5 render seam + capture
        W6 path-tracer time-box (3 days, isolated)
        Hardening: scripted 15–20 edit sequence at 100%, fixture chats for ask_user,
        Looks curation, latency pre-warm, full session recording
```

**Cut line if compressed** (drop from the bottom): W6 → W1.3 baseboards (keep ceilings)
→ W4.3 spec-sheet export (keep live total) → W1.7 shrinks to 15 assets.
**Never cut**: W1.1/W1.4/W1.5/W1.6/W1.8, W2, W3, W4.1–4.2, W5 contract.

## Acceptance — the product is ready when
1. A cold session — floor plan → Look → 10 minutes of mixed chat + hand manipulation —
   produces zero mis-targeted edits, zero drift, zero dev chrome on screen.
2. First-person in the hero room reads as archviz: ceilings, 2K materials, HDRI
   reflections, real furniture, no tiling artifacts at 1.5 m.
3. Dragging furniture feels native: snap, detents, undo, and the agent can reference
   manual edits afterwards.
4. An ambiguous directive produces a camera-framed visual question built from the
   user's own imported references; the answer is remembered for the rest of the project.
5. A pasted Pinterest screenshot can drive a wall material change in one directive.
6. The Shop total tracks the session live and exports a client-ready spec sheet where
   every furniture line links to a real SKU and every finish line carries a computed
   quantity.
7. The render endpoint receives viewport image + references + serialized scene
   (co-founder's pipeline consumes it; NB2-edit fallback proven once).

## Phased testing plan

Testing runs in six phases gated to the build sequence. Rules that apply to every phase:
- **Green-suite invariant**: the vitest suite (52 tests today) never goes red on a merged
  commit; `npm run build` (`tsc -b && vite build`) and `npm run lint` pass per commit.
- **Viewport protocol** (standing policy, HMR gotcha): one visual change at a time →
  hard reload (Ctrl+Shift+R) → judge → screenshot. Screenshots land in
  `research/qa/<date>-<item>.png` so before/after is reviewable and regressions have a
  baseline. Never batch viewport edits.
- **Recorded-LLM stub** for anything resolver-shaped: fixture chats replay recorded
  tool-call streams so CI never needs a live model or an API key.

### Phase 0 — Baseline freeze (before any new work; merge gate for `resolver-v2`→`main`)
Purpose: pin what "working" means so every later phase diffs against it.
1. `cd frontend && npm run build && npm run lint && npx vitest run` — all green.
2. Backend boot check: `uvicorn app:app` starts; `GET /api/catalog/assets` returns 12
   entries; `GET /api/catalog/profiles` returns 3; `POST /api/source` returns
   `{exact:[], similar:[...]}` without a 500 (ddgs failure must degrade to `[]`).
3. **Manual smoke script (10 min, record it)**: reset scene → each of the 4 suggestion
   chips → one compound directive ("terracotta back wall and a sofa facing the window")
   → undo → redo → describe_scene → manual Render. All targets correct, no console
   errors, no black canvas.
4. Save the recording + screenshots as the *baseline artifact*. Any later "it feels
   broken" gets compared against this, not memory.

### Phase 1 — Viewport foundation (with W1.1–W1.5, week 1)
Unit/automated:
- `render3d/camera-rig.test.ts`: mode transitions produce bounded eased paths (no NaN,
  no teleport frames); point-in-polygon floorplate clamp against 3 fixture rooms
  (rect, L-shaped, with-openings).
- Existing suites stay green (textures/waypoints/placement untouched by W1.1–1.5 —
  verify, don't assume).
Manual (per item, screenshot each):
- HDRI: A/B against baseline for each preset (soft_diffuse/midday/golden/evening) —
  golden hour must still read warm; no blown windows at default exposure.
- 2K sets: stand 1.5 m from hero wall + floor — no repeat within frame, no shimmer
  while orbiting (mip/aniso check).
- Ceilings: orbit high (hidden), orbit low + walk (visible); light level in walk mode
  ≥ readable (no cave), shadows stable.
- Walk mode on a laptop trackpad AND a mouse — drag-look must not feel like pointer-lock.
Perf budget (Chrome dev tools, hero scene): ≥ 50 fps orbit idle, ≥ 40 fps while
walking, first meaningful paint of the canvas < 3 s on the dev machine. Record numbers
in the QA folder; these are the regression thresholds for later phases.

### Phase 2 — Direct manipulation (with W1.6, week 2)
Unit/automated:
- `placement.ts` position-form tests: explicit `at:{position}` respects collision,
  clamps to floorplate, returns model-readable errors.
- `scene/gizmo-math.test.ts`: wall-snap chooses nearest wall under 0.35 m, back-face
  flush offset exact (`WALL_THICKNESS/2 + depth/2`), rotation detents land on 15°
  multiples, Alt suppresses snap.
- Undo semantics: drag gesture = exactly one undo step; cancelled drag (Esc) = zero
  steps; nudge burst (5 arrow presses < 1 s) collapses to one step.
Manual gauntlet (scripted, ~15 min):
- Drag sofa across room / into a wall (blocked, red flash) / onto another item
  (blocked) / to snap on each of 4 walls (correct facing each time).
- Rotate with and without Shift; Del → undo restores from graveyard.
- **Chat-hand interleave**: drag the sofa, then tell the agent "move the sofa I just
  moved a bit left" — resolver must resolve it via edit-memory. Then ⌘Z twice — both
  the chat edit and the manual edit revert in order.
- OrbitControls never fight a drag (camera frozen during gesture, restored after).

### Phase 3 — References + decisions (with W2, weeks 1–2)
Unit/automated:
- `refs/retrieve.test.ts`: fixture library of 12 indexed cards; queries ("brick wall",
  "warm wood floor", "arched window") return expected top-3; empty-index cards never
  surface; pinned cards always ride along.
- `refs/decisions.test.ts`: latest-per-key wins, cap 24, ask_user answers and picker
  choices both append, prompt block renders deterministically.
- Backend `tests/test_refs.py`: `/api/refs/index` with a recorded VLM response parses
  to `RefIndex`; malformed model output → one retry → graceful `422`, never a 500;
  `/api/refs/fetch` extracts og:image from a saved Pinterest HTML fixture; non-image,
  no-og URL → clean error.
Integration (live model, run manually, ~10 images):
- Index 10 real references (mixed: interiors, close-up materials, a screenshot with UI
  chrome, a floor plan). Score: materials/objects factually right on ≥ 8/10; colors
  plausible on 10/10. If under, tighten the schema prompt — do NOT add post-processing
  heuristics.
- Attach flow: paste a brick photo + "make the wall like this" → multimodal turn routes
  to the vision model, material spec's colour is sampled from the image (eyeball hex).
Prompt-regression: with CONFIRMED PREFERENCES populated (`wall_material=red brick`),
"make the wall marble" MUST yield marble — this is the exact bug that got the old
profile removed; it gets a permanent fixture chat.

### Phase 4 — Visual questioning (with W3, week 3)
Fixture chats (recorded-LLM stub, in `backend/tests/resolver_fixtures/` per the
existing pattern) — the policy matrix:
| # | Setup | Directive | Must |
|---|---|---|---|
| 1 | 2 brick refs in library | "brick wall" | ask_user with both refs as options |
| 2 | same | "red brick wall, #8E3B2F" | NO question; direct set_wall_material |
| 3 | confirmed pref = red brick | "brick wall" | NO question; uses confirmed pref |
| 4 | confirmed pref = red brick | "black brick wall" | NO question; explicit wins |
| 5 | 0 relevant refs | "brick wall" | NO question; picks sensible default |
| 6 | question pending | user clicks "You pick" | proceeds via preferences, confirms |
| 7 | question pending | user types new message | pending resolved, new msg handled |
Client-loop tests (vitest, mocked stream): ask_user pauses the loop (no dispatch),
click resumes within MAX_ITERS, unmount during pending question doesn't leak the
await, answered cards are inert on reload (persisted history).
Manual: camera frames the asked-about wall; card images are the user's actual library
images; answering writes the decision (visible in the Session panel immediately).

### Phase 5 — Sourcing/bill + render seam (with W4–W5, weeks 3–4)
Unit/automated:
- `sourcing/quantities.test.ts`: shoelace area on 3 fixture polygons (hand-computed);
  wall solid-area with 0/1/2 openings matches `wallPieces` sums; paint litres round up;
  flooring includes the 1.1 waste factor.
- Bill reactivity: mutate scene in a test store → drawer total recomputes; item without
  a curated SKU shows "price on site" and is excluded from the total (no NaN totals).
- Render contract: capture produces a non-black JPEG (assert > trivial byte size and
  non-uniform pixels) at the current camera; request body carries viewport URL +
  reference URLs + description; backend validates the new fields (recorded fal stub).
Manual:
- Spec sheet print preview: items + finishes + total, every SKU link opens a real
  product page, layout survives 1-page and 3-page cases.
- NB2 fallback (once): render the hero room via nano-banana-2/edit with the captured
  viewport + 2 refs — verify layout and placed items survive into the output. This is
  the insurance test for the co-founder seam.

### Phase 6 — Hardening + the structural eval (week 4)
1. **The scripted session** (extends the flawless-loop gate to the
   new surface): a written 25-step sequence covering every shipped capability — import
   refs (paste + URL), choose Look, 15 mixed chat edits (material / place / move /
   ambiguous → question / time-of-day / undo / redo), 4 manual gestures, bill check,
   spec-sheet export, render. **Pass = 3 consecutive clean runs, cold start each time**
   (fresh localStorage), zero mis-targets, zero console errors, zero dead air > 4 s.
2. **Structural eval sweep** (the Bet-1 evidence, per `scene-ir-and-waypoints.md` §6):
   run the frozen intent suite (~60–100 intents) against the tool surface with
   DeepSeek V4 Flash, GPT-5.4 nano, and Haiku 4.5; grade tool/waypoint/args
   structurally. Ship threshold: ≥ 90% on the demo model. Keep the result table —
   it's also a YC slide.
3. **Soak**: 30-minute freeform session on the hero scene watching for texture-memory
   growth (Performance monitor), GLB leaks on repeated place/delete, and localStorage
   quota (history + library) — cap breaches degrade gracefully, never crash.
4. **Environment matrix**: Chrome + Edge (WebGL2 path), the demo laptop specifically,
   1080p and 1440p, and a projector-safe brightness check of the dark theme.
5. Regression re-run of Phases 1–5 automated suites + the Phase 0 smoke script on the
   release commit; tag it (`demo-rc-1`).
