# Pascal experiment verification contract

The repository `verify` skill is useful for the legacy Vite application, but it is not a
sufficient acceptance test for this experiment. It assumes port 5173 and Vite HMR, treats a
page load as the primary viewport signal, and does not inspect bundle/runtime weight or prove
that Pascal manual edits and Wright AI edits share one scene.

## What remains useful from the skill

- Start the Wright backend from `backend/.venv` on port 8000.
- Treat the catalog endpoints as the backend health signal.
- Use a real browser and hard/cold reload before judging WebGL output.
- Never open the blocking print dialog during automated browser QA.

## Pascal-specific gates

1. Start `pascal-experiment` on port 5190; do not start or mount the legacy Vite viewport.
2. Production build and typecheck must pass before browser QA.
3. Record `.next` route/chunk sizes and `npm ls three`; the experiment route must resolve one
   Three version and one WebGL canvas. The legacy R3F renderer must not occur in its module graph.
4. Cold-load with an empty experiment localStorage key. No hydration errors, console errors,
   failed Pascal node registrations, or black canvas.
5. Validate Wright → Pascal → Wright round-trip for walls, zones, floors/ceilings, openings,
   items/products, transforms, lighting, and construction annotations.
6. Make a manual Pascal transform, then inspect the resolver request: its scene summary must
   carry that transform. Make an AI edit, then inspect Pascal's graph and native inspector.
7. Switch References, Bill, Drawings, Renders, and Build repeatedly. The canvas must remain
   mounted beneath overlays and WebGL context count must remain one.
8. Reload after autosave and compare the scene graph. The original Wright project must remain
   untouched; the backend copy name begins `[Pascal experiment]`.
9. Exercise native wall, door/window, item move/rotate/scale, material, undo, and redo controls.
10. Run the scripted mixed-edit session three cold starts before calling Phase 6 complete. Paid
    render execution remains opt-in and must show its cost warning before submission.

## Weight decision gate

During the experiment both codebases exist in the branch, but they are separate applications.
The Pascal browser page must never load Wright's `render3d` modules. If Pascal wins, the legacy
viewport is removed from the shipped route; retaining two loaded 3D runtimes is a rejection
condition, not a migration strategy.

## 2026-08-30 measured result

- Strict TypeScript, production build, six conversion/spatial/mixed-executor tests: pass.
- Initial page-specific JS: 19.0 KiB raw / 5.4 KiB gzip.
- Deferred complete Pascal editor: 5,381.0 KiB raw / 1,512.7 KiB gzip.
- Runtime: one canvas, no legacy viewport imports, no broken images, no console errors after the
  compatibility fixes. The primary Three.js `0.185.1` and R3F `9.5.0` copies are deduplicated;
  `stats-gl` retains an optional nested Three.js `0.170.0` package.
- Native wall creation persisted into the separate experiment envelope; undo persisted as well.
- Bill, drawings, build, references, renders, viewport, and Wright AI surfaces all render while
  the single canvas stays mounted.
- A live `openai/gpt-5.6-luna` fixture run completed in 24.7 seconds: Luna called
  `set_floor_material`, verified with `describe_scene`, preserved the kitchen finish, and the
  change survived reload with one canvas and no console errors. The request used only the
  synthetic `?fixture=1` scene; a paid render remains intentionally unexecuted.

## 2026-08-30 frontend pass

- Replaced the prototype shell with Wright's paper/ink/brass tokens, IBM Plex typography,
  compact instrument header, ambient save state, bill total, and Cursor-inspired AI rail.
- Added a branded architectural plan-trace cold loader, root retry screen, deferred-view
  skeletons, scoped chunk retry boundaries, actionable empty states, import errors, keyboard
  focus treatment, and reduced-motion behavior.
- Wright AI, build/catalog panels, and artifact stages are separate deferred chunks. Measured
  production gzip sizes: AI 3.9 KiB, build/catalog 1.9 KiB, artifact stages 4.4 KiB.
- Secondary surfaces warm during browser idle only after the Pascal scene becomes interactive.
- Desktop browser sweep: Viewport, References, Bill, Drawings, Renders, and Build all opened
  while the live canvas count remained exactly one.
- Mobile browser sweep at 390 × 844: cold loader rendered, viewport became interactive, and the
  mobile stage selector opened References through the host-owned overlay.
- Final production page: zero console errors and zero broken images. Pascal beta still emits
  upstream Three.js `Clock` and BVH `maxLeafSize` deprecation warnings.

### Browser evidence

Before the Luna edit:

![Pascal Editor before the Luna edit](verification-evidence/pascal-luna-before.png)

After the Luna edit and production reload:

![Pascal Editor after the Luna edit](verification-evidence/pascal-luna-final.png)

## 2026-08-31 R0 checkpoint and desktop Luna run

- Replaced generic robot/sparkle identity with the repo-native Wright plan-corner mark. The panel
  is labelled `Wright`; `Luna` is subordinate model metadata.
- Resolver requests now include actual Pascal-selected item IDs and a rolling, actor-labelled diff
  of recent manual edits. Backend prompt coverage verifies readable geometry/opening edit context.
- A resolver round is applied as one Pascal temporal transaction. Unit coverage proves a multi-tool
  turn creates one history state and that undo/redo restores the complete before/final graph.
- Added Pascal-native wall create, move, resize, join, and delete tools. The lifecycle test covers
  all five operations; hosted opening behavior remains part of the next mixed browser fixture.
- Strict TypeScript passed. Backend prompt tests: 15 passed. Pascal conversion/spatial/edit/tool
  tests: 9 passed across four files.
- The initial Turbopack production build compiled but OneDrive replaced
  `.next/server/pages-manifest.json` with 58 NUL bytes after the build. A clean webpack production
  build passed; all 26 generated JSON manifests were then parsed and scanned for NUL bytes before
  `next start`. Webpack reports Pascal core's direct `import.meta` access as a compatibility warning,
  but the runtime checks below prove the registries and editor initialized.
- Desktop production cold load: one Pascal canvas, complete apartment geometry, no browser errors,
  and only the known upstream Three.js Clock/BVH deprecation warnings.
- A fresh isolated `?fixture=1` browser tab sent `Change the living room floor to warm oak` through
  `openai/gpt-5.6-luna`. Luna produced `set_floor_material`, the transcript rendered one compact
  `1 change` checkpoint, Undo exposed Redo, and Redo restored the final state.
- The Bill overlay then showed `Living room · warm oak flooring · 34.4 m²` while canvas count stayed
  exactly one and browser error count stayed zero. No paid FAL render was requested.
- The apparent restart hang was a browser test mistake: `Restart experiment import` correctly opened
  its destructive confirmation dialog. Automation did not accept it; a fresh fixture tab supplied
  isolated session storage without deleting data.

## 2026-08-31 room-envelope checkpoint

- Added typed Resolver and Pascal executor coverage for zone, slab, and ceiling create/update/delete,
  plus room ceiling finishes. `create_zone` creates the room, its floor, and its ceiling in one
  temporal transaction; deletion removes that envelope but deliberately preserves walls and items.
- Wright ↔ Pascal conversion now round-trips authored room companions and standalone slabs/ceilings,
  including holes, elevations, thicknesses, heights, finishes, and stable source IDs. Manual changes
  to these nodes are reported back to the Resolver as user-authored geometry intent.
- The prompt restricts building geometry to user-supplied dimensions or approved plan geometry and
  requires explicit intent for destructive geometry operations.
- Strict TypeScript passed. Backend prompt tests: 16 passed. Pascal conversion/spatial/edit/tool
  tests: 11 passed across four files. A clean webpack production build passed; all 26 generated JSON
  manifests parsed and contained no NUL bytes. The direct Pascal `import.meta` build warning remains.
- A fresh production `?fixture=1` tab sent one measured request to `openai/gpt-5.6-luna`: create a
  4 × 3 m office named Studio at exact supplied coordinates, with cork flooring and a 2.7 m white
  gypsum ceiling. Luna emitted one `create_zone` checkpoint and the drawing schedule showed
  `Studio · office · 12.0 m² · cork flooring`.
- One Undo removed the complete three-node room envelope and exposed Redo; one Redo restored it.
  After a full browser reload, Studio remained in the drawing schedule, save state was `Saved`, and
  canvas count remained exactly one. Browser error count was zero; only known upstream Clock/BVH
  deprecation warnings appeared. No paid FAL render was requested.
- The Bill reports finish ordering quantities with the existing 10% allowance (12.0 m² becomes
  13.2 m²); its UI now labels that allowance so the commercial and measured areas are not confused.

## 2026-08-31 editorial preference slice

- Added a desktop-first six-pair visual direction study covering atmosphere, material temperature,
  light, composition, surface, and local/international point of view. The result is a correctable
  preference vector and plain-language editorial collection, not a self-diagnosed style dropdown.
- The twelve-room contact sheet was generated specifically for Wright and is served locally from
  `public/editorial/wright-living-directions-v1.webp` with synthetic-study provenance. The 2.26 MB
  generated PNG was encoded as a 170.8 KB WebP for the shipped route. The UI does
  not republish Pinterest or magazine photography and has no remote image dependency.
- The inferred brief includes a floor/wall/accent palette and exactly three recommended anchors
  drawn from placement-ready GLBs. Catalog-only price rows are ineligible. The verified Quiet
  Natural fixture selected LANDSKRONA sofa, AGEN armchair, and LÄTTBETONG rug.
- `Apply to living room` changes the floor, places the three anchor products, and sets light as one
  Pascal temporal transaction. A browser-discovered role bug initially expanded `chair` into four
  copies; the final implementation uses the singular `armchair` role and a regression test proves
  the resulting scene has exactly one sofa, one armchair, and one rug.
- A second browser audit caught that the inherited room compiler gave every role the room-centre
  coordinate. The final seating compiler now derives measured positions from the target room bounds:
  the sofa is inset against one side and faces inward, the rug sits in front of it, and the armchair
  occupies the opposite side and faces the sofa. Unit coverage asserts three distinct positions and
  90°/270° facing; a fresh production top view showed three separated footprints in the Pascal graph.
- Production bill result: `EGP 45,189`, with one priced line for each anchor and `Living room · pale
  oak`. Ctrl+Z removed the complete palette/product transaction; Ctrl+Shift+Z restored it. A reload
  preserved the brief, floor, products, bill total, and one canvas.
- A cheap live Luna readback was asked to state the direction and anchors without editing. It
  returned Quiet Natural and all three exact SKU keys, and emitted no tool calls. This proves the
  saved brief reaches Resolver context rather than remaining decorative client state.
- Pascal tests: 13 passed across five files. Strict TypeScript and clean webpack production build
  passed; all 26 `.next` JSON manifests parsed with no NUL bytes. Browser error count was zero; only
  the known upstream Clock/BVH deprecation warnings appeared. No paid FAL render was requested.

## 2026-08-31 R1 complete living-room package

- The hard catalog baseline is code-verified: `backend/data/assets.json` contains 180 records and
  all 180 have GLBs. The pricebook contains 4,671 rows, so only 180 products are placement-ready and
  the other 4,491 rows are browse/specification data. The Pascal Catalog now states its live
  placement-ready count and does not expose the larger pricebook as renderable geometry.
- The editorial room transaction now includes six distinct roles: sofa, armchair, rug, reachable
  table, storage, and room lighting. All six are selected only from records with GLBs and retain
  their exact IKEA product titles, prices, URLs, dimensions, and SKU keys.
- A deterministic room-readiness contract scores placed scene items by zone. The verified fixture
  reports the Living room complete and `1 / 2` apartment rooms complete; the adjacent Kitchen remains explicitly incomplete with
  base cabinets, refrigeration, cooking, and sink missing. Wright does not mistake one finished
  room for a finished apartment.
- The Drawings stage now includes a six-line furniture schedule with zone, measured position, and
  price. The exported JSON is generated by a unit-tested pure package builder and is labelled
  schematic with professional review required before construction.
- The production browser downloaded `wright-pascal-apartment-issue-package.json`. The file was read
  back from disk and verified as `wright.issue-package.v1` with six items, `EGP 75,678` bill total,
  two unpriced finish lines, Quiet Natural editorial context, living complete, and kitchen
  incomplete. The browser download-event adapter timed out for Blob URLs, but the two files on disk
  prove both button attempts completed successfully.
- One browser Ctrl+Z removed the entire six-product/palette/light transaction, producing zero
  products and `0 / 2` complete rooms. One Ctrl+Shift+Z restored all six products, `EGP 75,678`, and
  `1 / 2` complete rooms. A production reload preserved that state and the complete furniture
  schedule.
- Pascal tests: 15 passed across seven files. Strict TypeScript and a Next.js production build
  passed. No browser errors were recorded; the known upstream Clock/BVH warnings remain, and one
  non-fatal viewer-readiness timeout showed the editor shell while the 3D scene completed loading.
  No paid FAL render was requested.

## 2026-09-01 homeowner controls and rendered-material repair

- The red wireframe boxes were Pascal's broken-item fallback. Wright supplied same-origin asset
  paths such as `/assets/ikea/<sku>.glb`, but Pascal's CDN resolver rewrote them to
  `https://editor.pascal.app/...`, where they returned 404. Asset catalog URLs and persisted item
  URLs are now rebased to the active Wright origin before the graph reaches Pascal; external CDN
  URLs remain untouched.
- A fresh production fixture rendered the six-item living-room package as real IKEA geometry—sofa,
  armchair, rug, table, storage, and lamp—with no red fallback boxes.
- Added a homeowner-first `Design your home` rail ahead of Wright and advanced build tools. It
  provides a room selector, search over the 180 placement-ready assets, room-role category filters,
  exact title/dimensions/price rows, and direct Place actions. Advanced parametric tools remain
  available but are no longer the default mental model.
- Added room-focused floor and wall finish boards, including individual-wall targeting and a clear
  warning that shared physical walls affect both rooms. The Wright empty state now links directly
  to furniture and surface tasks.
- Browser verification placed the real ROCKSJÖN sofa and the bill/drawing schedule retained its
  exact title and `EGP 12,995` price. The surface board changed the living room to terracotta tile
  and mineral blue paint; both were visibly rendered in the Pascal canvas, appeared in room/wall
  schedules, and survived a full reload.
- The first surface implementation exposed an important bridge bug: raw hex values in Pascal node
  slots updated Wright metadata but rendered Pascal's default material. Wright finishes now create
  deterministic Pascal `SceneMaterial` records and node slots reference them with `scene:` refs.
  Conversion, live wall/floor/ceiling edits, and architecture creation/update use the same helper.
- Regression coverage verifies same-origin asset migration, persisted-graph repair, stable scene
  material IDs/refs, visible color properties, conversion references, and live tool registration.
  Pascal tests: 19 passed across nine files; strict TypeScript and the Next.js production build
  passed. No paid resolver or FAL run was required for this repair.

## 2026-09-01 Wright visual-fidelity baseline

- The washed-out, gimmicky appearance was reproduced and traced to code rather than treated as a
  subjective styling issue. Pascal initializes the editor in `solid` shading with soft edges, while
  the original Wright viewport uses authored GLB materials, a real 2K HDR environment, ACES tone
  mapping, a shadowed sun, window lights, contact shadows, AO, and multi-map CC0 finish materials.
- Wright now overrides Pascal's authoring-oriented default once the editor is ready: rendered
  shading, textures on, shadows on, studio lighting, and edges off. A fresh production-browser run
  confirmed the sketch outlines are gone and real catalog assets use their authored material path.
- Finish parity is deliberately not marked complete. The Pascal bridge currently serializes only
  color and roughness, so it cannot reproduce Wright's albedo, normal, roughness, AO, displacement,
  real-world tiling, and anti-tiling pipeline. A diffuse-only workaround is not accepted as parity.
- The production plan now makes the original Wright product shell and viewport fidelity explicit
  release gates. It requires fixed-scene A/B comparison against the original viewport and blocks
  release if furniture, finish detail, lighting, or grounding are worse without a measured
  performance justification.
- Regression coverage verifies the homeowner render defaults. Pascal tests: 20 passed across ten
  files; strict TypeScript and the Next.js production build passed.

## 2026-09-01 canonical project document foundation

- Replaced the experiment persistence envelope with `wright-project/2`. One document now owns the
  Pascal graph, project brief and budget, approved editorial direction, references, confirmed or
  rejected decisions, unresolved records, timestamps, and graph revision. The graph remains the
  only editable spatial source of truth.
- Added explicit migrations for both `wright-pascal/1` envelopes and legacy Wright scenes. The
  canonical save path uses the real project name and no longer creates `[Pascal experiment]` copies.
- Autosaves are serialized. Local recovery records the last server-accepted graph revision
  separately from offline local progress; the API rejects a stale `base_revision` with `409` and
  leaves the newer project untouched.
- A production-browser fixture opened on `Design your home` even after Advanced had been the prior
  Pascal panel. Placing the exact ROCKSJÖN sofa produced `EGP 12,995` in the graph-derived bill; a
  full reload restored the same variant, price, bill, and homeowner rail from the normalized project
  document.
- Pascal tests: 24 passed across eleven files; strict TypeScript and production build passed. The
  full backend suite passed 101 tests using a repository-external writable pytest temp directory.
  P1 remains open for auth/Home CRUD, visible conflict recovery, and authenticated cross-browser
  verification.

## 2026-09-01 canonical Home and durable project loop

- Added the production route shell: Home at `/`, the editor at `/projects/[projectId]`, and optional
  Supabase sign-in/callback routes. The editor remains dynamically loaded behind the project route;
  its host and workspace modules do not appear in the Home client-reference manifest.
- Home lists graph-derived project summaries and supports an honestly empty project or the measured
  example, plus open, rename, and confirmed delete. A production-browser run created and opened both
  project types, then deleted the verification records and returned to the empty state.
- Browser verification caught a real rename seam: the card changed while the canonical document did
  not. The fix now snapshots the prior scene, updates `meta.name`, increments `graphRevision`, and
  enforces `base_revision`. The final run advanced the card from `ISSUE 00` to `ISSUE 01`, and the
  reopened editor displayed `Renamed family home`.
- Project loading now uses the requested id and project-scoped local recovery. Visible states cover
  initial failure, local/offline work with retry, and revision conflict with recovery download or
  opening the latest server document.
- Pascal tests: 27 passed across twelve files. The full backend suite passed 103 tests using an
  external writable pytest temp directory. Strict TypeScript and the production Next build passed.
  P1 is still open for configured two-account Supabase verification, exact graph restoration in a
  second browser, and forced browser simulations of conflict and offline recovery.

## 2026-09-01 measured-room homeowner path

- Ported the original Wright graph-paper room builder into the Pascal homeowner surface. A blank
  project now explains the three-step journey and opens a metric planner rather than requiring the
  user to discover wall, zone, slab, and ceiling tools.
- The pure layout compiler rejects overlaps, rooms below 1.5 m, and detached plans. It atomizes
  partial shared edges, so two touching rooms produce one physical shared wall and one connecting
  door instead of duplicate coincident walls. Exterior segments receive the entry and one window per
  eligible room; Pascal conversion adds the corresponding zone, slab, and ceiling nodes.
- A production-browser run created a blank project, added a touching bedroom to the living room,
  built the two-room shell, changed the living-room floor to warm smoked oak, and placed the exact
  ROCKSJÖN sofa. After a full reload both rooms, the selected finish, and sofa remained; the Bill
  showed warm smoked oak, ROCKSJÖN, and EGP 12,995 from the same graph.
- A second clean browser run proved the sequencing boundary: the direction study was absent while
  the project was blank and opened immediately after the first measured room was built. Verification
  projects were deleted afterward and the isolated Home returned to its empty state.
- Pascal tests: 30 passed across thirteen files. Strict TypeScript and the production Next build
  passed. The remaining P2 gate includes editing an existing shell without destructive replacement,
  simpler door/window controls, retained/protected elements, and three cold mixed manual/AI runs.

## 2026-09-01 homeowner door and window controls

- Added a third homeowner Design surface named `Room`. It reports the selected room's completion
  roles, lists its walls in plain language with measured length and exterior/shared status, and lets
  a homeowner add, position, resize, or remove doors and windows without opening Advanced tools.
- Hardened the shared opening executor before exposing it. Add, move, and resize now reject wall-end
  violations, overlaps with another opening, invalid dimensions, and sill-plus-height above the wall.
  Unspecified placement selects an actual free span, and opening indices are sorted from the wall
  start so AI and manual references are deterministic.
- In a production browser, the example apartment opened on the homeowner surface, exposed its entry
  door on the 8.0 m Entry Wall, and added a default window in a clear span. The window and door both
  survived a full reload; Drawings showed both in the opening schedule with their dimensions. The
  verification project was deleted and the isolated Home returned to the empty state.
- The executor test suite now explicitly proves a colliding door, colliding move, and oversized
  resize are refused without changing the scene, and that an opening edit undoes and redoes as one
  checkpoint. The full Pascal suite passes 32 tests across thirteen files. The remaining P2 work includes safe room-boundary
  editing, retained/protected decisions, selection/frame polish, and the mixed manual/AI cold-start
  gate.

## 2026-09-01 retained furniture contract

- Added canonical `retained` state to Wright items and the Wright↔Pascal bridge. Scene summaries now
  expose it to the resolver, manual changes appear as `set_item_retained` in recent edits, and the
  furniture schedule and exported issue package carry the decision.
- Added the `set_item_retained` tool and a hard executor boundary. A retained item refuses move,
  rotate, group move, swap, scale, and delete calls. `clear_region` removes editable pieces but keeps
  protected ones and reports the retained count. Releasing protection must be an explicit tool call;
  the stable resolver prompt forbids doing that without the user's instruction.
- The homeowner Room surface now lists exact products placed in the selected room. `Keep` changes to
  `Kept`, disables removal, and explains that Wright must design around that exact piece. The action
  remains one undoable/redoable Pascal checkpoint.
- A production-browser run placed the exact ROCKSJÖN sofa, marked it Keep, reloaded the project, and
  confirmed the retained control and disabled removal survived. Drawings showed ROCKSJÖN, EGP 12,995,
  and `KEEP` on the same furniture-schedule row. The isolated project was then deleted.
- Pascal passes 33 tests across thirteen files; the backend passes all 103 tests with the resolver's
  50-tool surface. Strict TypeScript and the production Next build pass. Remaining P2 work includes
  safe room-boundary editing, selection/frame polish, and three cold mixed manual/AI runs.

## 2026-09-01 non-destructive measured-shell editing

- Existing rectangular apartments now reopen in the homeowner metric planner. The commit is
  all-or-nothing: exact furniture/product metadata, Keep decisions, floor and wall finishes, valid
  openings, annotations, lighting, slabs, and ceilings survive, or the UI says that nothing changed
  and identifies the item/opening/note that blocks the boundary edit. Freeform Pascal zones remain
  available through Advanced and are never simplified into rectangles.
- Reconciliation follows physical position as well as compiler semantics. This supports older
  Wright shells whose single exterior wall becomes multiple measured wall segments; opening IDs,
  dimensions, and world position remain stable while their wall-relative position is recomputed.
  Newly exposed segments inherit the nearest existing finish instead of reverting to compiler color.
- A product row now selects the native Pascal item and emits Pascal's camera-focus transition. In a
  production browser, clicking ROCKSJÖN opened Pascal's native item panel and Move/Duplicate/Delete
  actions while the Wright homeowner rail stayed visible.
- Browser verification placed the exact ROCKSJÖN sofa at EGP 12,995, applied Galala limestone and
  muted sage, marked the sofa Keep, and attempted an unsafe shrink. The editor correctly refused
  because the legacy example's 2.4 m window crosses the new room split. After resolving that existing
  invalid opening, growing the living room through 5.2 × 7.0 m succeeded. A full reload retained the
  sofa, EGP 12,995 price, Keep state, Galala finish, and entry door at the same physical position;
  Bill and Drawings recomputed the new room area and showed all newly exposed walls in muted sage.
- The verification skill's WebGL cautions remain useful, but its launch/state recipe is stale for
  this branch: it targets the legacy Vite/localStorage app on port 5173. This run used the production
  Next app on port 5190 and the canonical project-document recovery path. Pascal passes 39 tests
  across thirteen files; strict TypeScript and the production build pass. P2 remains open for three
  cold mixed manual/AI runs and broader novice task testing.
