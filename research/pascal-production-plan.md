# Wright on Pascal: production convergence plan

**Status:** adopted direction; implementation plan

**Decision date:** 2026-09-01

**Product:** Cursor for the built environment — a consumer can bring an apartment, find a design
direction, edit every room by hand or with Wright, walk and render it, and leave with a priced,
reviewable design-and-build package.

## 1. Decision and boundary

The Pascal experiment has answered the foundation question positively. It keeps one responsive
canvas, supports native architectural editing, accepts Wright mutations into the same graph, and
can drive drawings and a priced furniture schedule. Wright should adopt Pascal as the editor
foundation.

This is a convergence, not a rewrite of the whole company and not a request to carry two editors in
production. The target ships one frontend route, one 3D runtime, one scene graph, and one persistence
contract. The legacy R3F viewport remains only until parity gates pass; it must never be bundled into
the Pascal workspace. After cutover it is deleted in a separate measured cleanup.

“Bring every feature over” means preserve every user-valued capability. It does not mean porting
obsolete implementation or known scaffolding. In particular:

- port the walk/render outcome, not the old renderer;
- port bill, build, reference, drawing, project, auth, and share behavior against Pascal's graph;
- retain the honest manual room builder while measured plan import is built;
- do not port the fake floor-plan extractor or the unfinished path tracer into production;
- do not create a second Wright scene store beside Pascal. Conversion is an import/migration seam,
  not the steady-state edit loop.

## 2. Current code truth

The repository already contains more production infrastructure than the older roadmap describes:

| Capability | Current source | Production convergence call |
| --- | --- | --- |
| Home and project list | `frontend/src/home/Home.tsx` | Port into the canonical Pascal app shell, then redesign around projects and inspiration. |
| Auth | `frontend/src/auth/*`, Supabase JWT verification in `backend/auth.py` | Reuse; verify production issuer/audience, logout, expired sessions, and account deletion. |
| Durable projects | `frontend/src/projects/*`, `backend/routes/projects.py`, `Project` and `SceneVersion` | Migrate to a versioned Wright/Pascal project document; stop making `[Pascal experiment]` copies. |
| Manual room intake | `frontend/src/scene/RoomBuilder.tsx` | Port as the truthful fallback and connect directly to Pascal wall/zone creation. |
| Walk mode | `frontend/src/render3d/CameraRig.tsx` | Reimplement as a Pascal-host camera mode; preserve eye height, floorplate clamp, view transition, and edit framing. |
| Walk-to-render | `frontend/src/workspace/Workspace.tsx`, `render3d/capture.ts` | Reconnect to Pascal capture; enforce interior camera and explicit paid-render approval. |
| References and decisions | `frontend/src/refs/*` | Port to project-owned records and resolver context; preserve provenance and deletion. |
| AI loop | `frontend/src/workspace/ChatPanel.tsx`, `backend/resolver/*` | Keep the stateless resolver seam, replace the runtime executor with Pascal-native transactional tools. |
| Catalog and sourcing | `frontend/src/sourcing/*`, `backend/routes/catalog.py`, price snapshots | Normalize around stable products/variants; expose Place only for geometry-ready products. |
| Bill and budget | `frontend/src/sourcing/bill.ts`, `allocator.ts`, `quantities.ts` | Extract into graph-derived domain services and add price/freshness/procurement state. |
| Build programme | `frontend/src/sourcing/scope.ts`, `programme.ts`, `BuildTab.tsx` | Port calculations first; make every issue navigate to its Pascal object. |
| Drawings | `frontend/src/drawings/*` | Port the proven sheet emitters against a Pascal graph query layer, then add revision manifests. |
| Renders/jobs/storage | `backend/routes/jobs.py`, `job_handlers.py`, `render/fal.py`, `storage.py` | Reuse the async job and R2 durability path; make jobs project/revision scoped. |
| Share | `frontend/src/share/*`, `backend/routes/share.py` | Expand the existing render-only public share into explicitly permissioned review packages later. |
| Analytics/usage | `frontend/src/analytics/*`, backend event and usage models | Keep separate product analytics and paid-action metering; add funnel and reliability events. |

## 3. Target product journey

### Wright product shell parity is a release requirement

Pascal supplies the engine; it does not define the consumer product. The production workspace must
port the original Wright interaction model and vocabulary rather than expose Pascal's professional
information architecture by default:

- port the original Home -> project -> workspace journey, thin project header, ambient save/bill
  state, stable Wright rail, stage tabs, checkpoint transcript, and `Walk in to render` action;
- make room, furniture, surfaces, references, budget, drawings, renders, and build readiness the
  primary nouns. Terms such as node, graph, slab, registry, MEP tool, and material slot stay inside
  Advanced unless a user explicitly needs them;
- preserve the original contextual editing: click a wall to change its finish, click a product to
  move, rotate, or replace it, and frame an affected object from a Wright checkpoint;
- default the left rail to the current room and its next useful action, not a global tool inventory;
- keep advanced Pascal inspectors and parametric tools available behind `Advanced`, with a stable
  way back to `Design your home`;
- port behavior and visual hierarchy from `frontend/src/home/Home.tsx`,
  `frontend/src/workspace/Workspace.tsx`, and the existing Wright pickers before inventing new
  controls. A feature is not at parity if it exists only through Pascal's professional UI;
- run beginner comprehension tests using task language such as `change this wall`, `add a sofa`,
  and `walk into the room`, recording first-click success, time, wrong turns, and requests for help.

The visual direction remains Wright's quiet paper/ink/brass instrument, with the apartment as the
richest object on screen. The distinctive gesture is the living plan plus inspectable Wright
checkpoints—not decorative AI branding or dense CAD chrome.

### Home is the front door

Home is not a blank prompt and it is not the editor. It has four jobs:

1. Continue a real project with thumbnail, progress, last edit, unresolved issue count, and current
   budget—not a generic `updated` row.
2. Start a home from measured input: upload a PDF/image, draw rooms manually, or open the example.
3. Browse a licensed editorial inspiration library by room, direction, practical need, and vendor.
4. Open saved boards and vendor collections, then apply a board to a new or existing project as a
   proposal, never as a silent mutation.

The first home release should include a concise hero, `Your homes`, `Explore directions`, and
`Vendor collections`. It must remain light: editorial imagery loads responsively and the Pascal
editor chunk begins warming only on credible project intent.

### Project creation and onboarding

Use one decision per step and persist progress so the flow can be resumed:

1. Home basics: name, Cairo location/compound when useful, household, children/pets/accessibility,
   ownership/renovation status, timeline, and rooms in scope.
2. Measured shell: PDF/image upload with one known-dimension calibration and a repair screen. Until
   extraction is real, offer manual room drawing prominently and label upload as unavailable.
3. Retained conditions: structural/protected elements and furniture that stays.
4. Budget: target, flexibility, and whether delivery/installation are included.
5. Editorial discovery: six pairwise image choices plus `neither`; show the inferred direction in
   plain language and let the user correct it.
6. Practical choices: storage, maintenance, entertaining, privacy, work-from-home, and finish
   tolerance. Ask only choices that change the first proposal.
7. Starting schemes: two materially different, budget-aware proposals with a reference board,
   palette, key SKU-bound products, bill range, and trade-offs.
8. Review and enter workspace: accept, combine, or reject by room; accepted choices become explicit
   project constraints and one immutable starting revision.

Editorial content needs its own model: board, licensed images, creator/source/license, room tags,
preference vector, material palette, product anchors, vendor sponsorship disclosure, and publish
state. Pinterest is the browsing interaction, not a source of content rights.

### Workspace

The default rail is `Design your home`: room selector, real product picker, surface picker, current
room progress, and next unresolved decision. Wright is adjacent and can act on the same selection.
Advanced Pascal tools remain available but visually secondary. The top stages remain:

`Viewport · References · Bill · Drawings · Renders · Build`

Every mutation—manual or model—must update the same graph. Every Wright turn presents changed
objects, bill delta, validation issues, Frame, Keep, and Undo. A beginner should complete the home
without learning CAD nouns; an expert can open native tools and inspectors without changing apps.

### Viewport fidelity is product truth, not optional polish

The original Wright viewport is the parity reference. The current Pascal experiment is flatter for
two verified code reasons: Pascal Editor opens in `solid` shading with illustrative edges, and Wright
finish records currently carry color/roughness but not the original multi-map PBR sets. Pascal also
uses a small procedural gradient environment, while Wright uses real 2K HDRIs, ACES exposure,
directional/window lighting, contact shadows, N8AO, and asset texture tuning.

Port fidelity in measured steps:

1. Default the homeowner route to Pascal `rendered` shading, authored GLB textures, shadows on, and
   edges off. Keep solid/edge modes in Advanced display settings.
2. Build a fixed A/B room containing the same six IKEA GLBs and six finish types in both viewports.
   Capture identical camera, resolution, and time-of-day states.
3. Preserve each GLB's authored material maps; verify sRGB/linear color spaces, normal/roughness/AO,
   mipmaps, anisotropy, shadow flags, scale, and no unwanted material replacement.
4. Extend Wright/Pascal finish materials to bind the existing CC0 2K albedo, normal, roughness, AO,
   and optional displacement maps at real-world repeat scale. A diffuse color image alone does not
   count as parity.
5. Add a Wright environment preset using the existing licensed HDRIs, ACES exposure, one shadow sun,
   window light contribution, contact grounding, and restrained AO. Add each element separately and
   retain it only when the fixed room improves without unacceptable GPU or load regression.
6. Add texture prewarm, bounded decode concurrency, adaptive DPR/effect quality, context-loss
   recovery, and a Performance fallback that reduces effects without reverting to gimmicky clay.
7. Evaluate orbit and first-person views on target hardware. Score material identity, scale,
   grounding, interior light, color accuracy, aliasing, cold load, interaction FPS, GPU memory, and
   human preference separately.

**Fidelity gate:** users must rate the Pascal/Wright room no worse than the original on furniture
material identity, finish realism, lighting, and grounding while it retains the accepted Pascal
interaction performance. Product cutover pauses if this gate fails, even if feature parity passes.

## 4. Canonical technical shape

### One web client

Promote the Next-based Pascal app to the canonical client because it is the proven host for the
fork. Port the original app's user-valued modules into it by domain, not by copying the Vite shell.
Keep `frontend/` running as the parity oracle until cutover. Do not deploy both frontends to users.

Suggested routes:

- `/` — marketing-aware signed-out home or signed-in project/inspiration home;
- `/sign-in` and `/auth/callback`;
- `/projects/new/*` — resumable measured-shell and direction flow;
- `/projects/[projectId]` — Pascal workspace;
- `/projects/[projectId]/issue/[revisionId]` — revisioned review/export;
- `/share/[token]` — least-privilege public review.

### One project document

Introduce `wright-project/2` and make Pascal `SceneGraph` the editable spatial source of truth:

```text
ProjectDocument
  format: "wright-project/2"
  graph: Pascal SceneGraph
  brief: household, budget, rooms, retained/protected decisions
  direction: preference vector, approved board and palette
  references: project-owned reference IDs
  decisions: confirmed and rejected decisions
  unresolved: explicit specifications and professional-review flags
  schemaVersion, graphRevision, createdAt, updatedAt
```

Wright-specific object data—stable product ID, construction intent, semantic room role, protection,
source/provenance—lives in typed node metadata or related records keyed by stable node ID. Bills,
drawings, build issues, and resolver context are projections of this document. `pascalToWright`
remains temporarily for parity calculations and legacy import, then narrows into query adapters.

Database rules:

- store the current document on `Project` for fast open and immutable documents in `SceneVersion`;
- add optimistic concurrency with `base_revision`; return `409` instead of overwriting newer work;
- autosave operation batches or debounced snapshots, never every pointer frame;
- key jobs, references, renders, exports, decisions, and shares to owner + project + graph revision;
- use private object storage and signed URLs for user uploads; public URLs only for intentionally
  public share artifacts;
- migrations are explicit, reversible, fixture-tested, and never performed silently in the UI.

### Backend deployment shape

Keep FastAPI as the domain/AI API, Postgres/Supabase as durable data, R2 as object storage, and a real
worker queue for render/index/import jobs. The web client should not contain provider secrets. Required
production boundaries:

- API and worker are separately deployable; jobs survive web restarts;
- idempotency keys and usage records wrap every paid action;
- per-user/project authorization on every row and object access;
- allowlisted remote fetch with DNS/IP revalidation and bounded file size/type;
- structured logs, trace IDs, error reporting, job latency/cost dashboards, and restore drills;
- staging uses production schemas/providers with hard quotas and non-production buckets;
- CI runs migrations, unit/integration tests, the fixed-scene agent suite, and a browser smoke before
  deploy; production deploy supports rollback to the previous web/API/schema-compatible release.

## 5. AI designer contract

Wright should behave like an editor with a compiler and review system:

```text
read project slice + selection + protected decisions
-> retrieve eligible products/finishes
-> propose a bounded plan
-> dry-run tools
-> validate geometry, product truth, budget and artifact delta
-> ask one question only when necessary
-> commit one atomic transaction
-> report and frame the checkpoint
```

Implement three explicit modes:

- **Ask:** read-only explanation, comparison, or project review.
- **Propose:** return one to three previews with bill and trade-offs; do not mutate.
- **Apply:** commit the approved proposal or a bounded unambiguous edit.

The tool surface needs typed read/query tools, mutation tools, and validation tools. Each mutation
declares preconditions, affected IDs, dry-run result, bill delta, drawing impact, and inverse/history
behavior. Product retrieval filters by geometry readiness, footprint, room role, budget, region,
availability, and approved direction before the model sees candidates. Unknown product identity,
price, dimension, or availability becomes an unresolved spec—not invented prose.

Release evaluation is fixture based. Required cases include selection pronouns, recent manual edits,
wall/opening repair, all-walls finish transactions, retained items, protected rooms, multi-room
continuity, budget substitution, out-of-stock replacement, catalog hallucination, clash/circulation,
transaction rollback, bill/drawing delta, reload, and a 25+ turn session. Score tool validity, graph
validity, constraint adherence, catalog truth, completion, clarification burden, latency, and cost
separately. Model changes ship only when they beat the current production route on this suite.

## 6. Feature-convergence releases

Each release is vertical and deployable to staging. A phase is not complete because components were
ported; its named user loop must pass in a production build.

### P0 — lock the winning experiment

**Deliver:** current asset URL/material fixes, intuitive product/surface panel, local commit, license
and notice audit, production build, verification log, and a remote branch checkpoint.

**Gate:** six real IKEA meshes render; a product placement and room finish update graph, viewport,
bill/drawings, undo/redo, and reload; one canvas and no legacy renderer import.

### P1 — canonical app and durable project loop

**Implementation status (2026-09-01):** the P1 application-shell slice is landed locally. The Pascal
client reads and writes `wright-project/2`, explicitly migrates both `wright-pascal/1` envelopes and
legacy Wright scenes, keeps the Pascal graph as the sole spatial state, and consolidates brief,
direction, references, decisions, and unresolved records. Saves are serialized, local recovery is
scoped per project, and the backend rejects stale `base_revision` updates with `409`. The canonical
`/` Home, `/projects/[id]` workspace, `/sign-in`, and `/auth/callback` routes now exist. Home can list,
create blank or example projects, open, rename, and delete; rename updates the canonical document and
advances its graph revision. Loading, offline-local, conflict, empty, and destructive-confirmation
states are visible. The Home client manifest contains no editor host or Pascal workspace module.
P1 remains open for configured Supabase issuer/audience verification with two real accounts, the
second-browser exact-graph gate, and forced browser tests of offline/conflict recovery.

**Deliver:** Next route shell, Supabase auth, home/project list, create/open/rename/delete, backend
`wright-project/2`, optimistic concurrency, autosave/recovery, schema migration from Wright scenes and
experiment envelopes, plus error/offline states.

**Gate:** two accounts cannot access each other's projects; create -> edit -> close -> sign in on a
second browser -> reopen restores the identical normalized graph; conflict and offline recovery are
tested; the editor chunk is absent from the home bundle.

### P2 — editor parity and homeowner clarity

**Implementation status (2026-09-01):** the first P2 homeowner-authoring slice is landed locally.
An honestly blank project now opens on Wright's measured-room path instead of requiring Pascal's
professional wall/zone tools. The ported metric planner supports named room types, 0.5 m drag and
resize, numeric dimensions, additions and removals, and blocks overlaps, undersized rooms, and
detached layouts. Its deterministic compiler splits partial shared edges into one physical wall,
adds one connecting door per room pair, creates exterior windows and an entry, and emits floor and
ceiling intent into the canonical Pascal graph. The editorial direction study now waits until a
measured shell exists. A homeowner Room tab now exposes room readiness plus plain-language wall,
door, and window controls. Manual controls and the AI share one opening tool path that enforces wall
end clearance, collision-free placement, valid height/sill bounds, and deterministic spatial
indexing. Exact furniture can now be marked `Keep` in the room: the decision is canonical Pascal
metadata, reaches model context and schedules, survives reload, and blocks move, rotate, group move,
swap, scale, delete, and bulk room clearing until explicitly released. Existing rectangular shells
now reopen in the same graph-paper room editor. Updates are transactional: product bindings, Keep
decisions, finishes, valid openings, construction notes, lighting, slabs, and ceilings are preserved,
or the edit stops with the blocking object named. Older Wright walls are reconciled by physical
position when the measured compiler splits them. Product rows select and frame the native Pascal
object while leaving professional inspectors secondary. P2 remains open for the full three-run mixed
manual/AI cold-start gate and broader beginner comprehension testing.

**Deliver:** room-focused product and finish editing, direct furniture transforms, selection/frame,
walls/openings/zones/slabs/ceilings, native advanced build tools, retained/protected elements, room
completion guidance, keyboard shortcuts, stable checkpoints, and the original Wright shell/picker
interaction model ported over Pascal.

**Gate:** a novice can build and furnish the measured R1 living room without help; a manual edit is
understood by Wright; a model edit appears in native Pascal inspection; the mixed sequence passes
three cold production starts; common homeowner tasks do not require opening Advanced.

### P2.5 — viewport fidelity parity

**Deliver:** fixed cross-viewport A/B fixture, rendered/textured homeowner default, authored IKEA
material validation, Wright multi-map finish bridge, HDRI/lighting/contact/AO parity passes, adaptive
quality, and asset/material loading telemetry.

**Gate:** the fidelity gate above passes in orbit and walk views; no finish is represented by a flat
color when a reviewed PBR set exists; exact SKU/variant identity remains unchanged; target-hardware
interaction and load performance stay within the accepted budget.

### P3 — robust AI designer

**Deliver:** Ask/Propose/Apply modes, project/selection context, eligible-catalog retrieval, dry-run,
atomic validation, protected decisions, whole-apartment planner, checkpoint review, cancellation,
cost/latency traces, and the fixed behavior suite.

**Gate:** the representative eval set reaches the agreed validity threshold with zero invented SKU,
price, or dimension; every failed multi-tool turn leaves the graph unchanged; bounded edits remain
useful on the selected low-cost model.

### P4 — walk, references, and render loop

**Deliver:** Pascal-host orbit/walk mode, named views, frame-selected transition, reference upload,
index/delete/provenance, explicit attach, deterministic Pascal viewport capture, async FAL job,
durable R2 result, render history, retry/cancel, and explicit cost approval.

**Gate:** walk into a real room, frame a view, attach a reference, render, close/reopen, and view the
durable result; camera structure is preserved, failed jobs do not charge twice, and uploads can be
deleted from both database and storage.

### P5 — bill, drawings, and build truth

**Deliver:** exact product variants; finish quantities; target-budget allocation; price date,
availability, delivery, installation, and lead-time fields; GA/furniture/demolition/power/RCP/plumbing
sheets; schedules; build milestones; object-linked issues; PDF + CSV/XLSX + scene export; immutable
revision manifest and checksum.

**Gate:** one edit changes the graph, viewport, bill, relevant sheet, and build issue coherently;
every artifact names the same graph revision; totals recompute from lines; unpriced/stale items remain
visible; schematic/professional-review boundaries are explicit.

### P6 — editorial home and full-apartment onboarding

**Deliver:** production homepage, resumable intake, real measured-shell import/repair, licensed
editorial boards, vendor collections, preference inference/correction, two starting schemes,
room-by-room approval, retained items, and whole-apartment completion review.

**Gate:** five Cairo users with their own apartments reach a corrected measured shell and accepted
living-room direction without developer intervention; editorial choices materially alter eligible
products and finishes; no unlicensed imagery ships.

### P7 — commerce and private beta

**Deliver:** normalized product spine, 300-500 geometry-ready high-coverage SKUs, vendor ingestion,
freshness jobs, alternatives, quote/reservation/procurement states, checkout or concierge handoff,
payments only after the commercial workflow is chosen, project review/share, support tooling,
accessibility, backups, quotas, security/privacy audit, monitoring, runbooks, legal policies, and
data export/deletion.

**Gate:** ten diverse apartment trials finish without developer data repair; a user can understand
what is purchasable, estimated, stale, and unresolved; support can diagnose a failed save/job; restore
and rollback drills pass; unit cost and gross-margin exposure are measured per project.

### P8 — cutover and legacy deletion

**Deliver:** route users to the Pascal product, hold a rollback window, compare product/error/perf
metrics, then remove the legacy viewport, duplicate Three/R3F packages, conversion-only runtime code,
and stale flags in a separate cleanup change.

**Gate:** all parity scenarios pass on production-like data, no user project requires the legacy
editor, Pascal license/notices are distributed correctly, and before/after bundle + memory evidence
confirms only one 3D stack ships.

## 7. What “ready for paying users” means

The first paid/private-beta release is not “every apartment automated.” It is a reliable assisted
service wrapped in software. Wright can charge when one supported Cairo apartment type can complete
this contract:

- the measured shell is user-confirmed;
- every in-scope room has an approved direction and required-role status;
- placed products are real variants or explicitly unresolved;
- the bill distinguishes current price, allowance, delivery, installation, and unknowns;
- artifacts agree on one revision and carry schematic/professional-review labels;
- the user can recover, undo, export, share, and request human help;
- Wright can observe cost, failure, support, and conversion without reading private project content.

Start with a concierge private beta. Human review is not a product failure; hidden human correction
is. Record every intervention as a product gap and feed it into the next release.

## 8. Operating metrics and stop rules

Track the funnel and the truth of the output:

- home -> project start -> measured shell -> direction accepted -> first room complete -> render ->
  issue package -> quote/purchase intent;
- time and correction count for measured shell, first accepted room, and full apartment;
- valid geometry-ready product coverage by required room role and budget band;
- priced/current/available bill coverage and stale-price rate;
- model invalid mutation, rollback, clarification, latency, and cost rates;
- graph/bill/drawing/build consistency failures;
- save conflicts, failed jobs, crash-free sessions, and support interventions;
- render cost and resolver cost per completed room/project;
- quote request, purchase intent, and assisted conversion—not raw catalog browsing.

Pause expansion when one living room cannot be completed reliably. Reject polish that increases
correction time or hides unresolved truth. Do not expand catalog count without role coverage. Do not
automate procurement before product identity and price freshness are trustworthy. Do not delete the
legacy editor before the cutover gate.

## 9. Immediate implementation sequence

1. Land P0 and tag the verified experiment checkpoint.
2. Write the `wright-project/2` schema and migration fixtures before porting Home.
3. Build `/`, `/projects/new`, and `/projects/[id]` around the existing backend/auth path.
4. Make one real project persist a Pascal graph directly; remove experiment-prefix copying for that
   path while keeping legacy import read-only.
5. Port one end-to-end living-room vertical: manual shell -> editorial choice -> product/surface edit
   -> Wright checkpoint -> walk/render -> bill/drawings/build -> reload/export.
6. Run five instrumented living-room trials. Use the failures to order full-apartment work.

The immediate product goal is not seven perfect style collections or thousands of assets. It is one
real living room that a Cairo user can measure, understand, design, price, render, and hand off with
confidence—inside the same product architecture that can later widen to the whole apartment.
