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
