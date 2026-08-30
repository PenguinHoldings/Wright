# Wright × Pascal experiment

This is an isolated replacement candidate for Wright's viewport. It mounts one Pascal Editor
and wraps Wright's AI, catalog, references, bill, drawings, renders, and build-readiness surfaces
around the same Pascal scene graph. It does not import or mount the legacy R3F viewport.

## Run it

From the repository root, start the existing Wright backend:

```powershell
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

In a second terminal:

```powershell
cd pascal-experiment
npm install
npm run dev
```

Open `http://localhost:5190`. For a production check, use `npm run build` followed by
`npm start`. The Pascal route rewrites `/api/*` to the Wright backend on port 8000.

For a provider smoke test that cannot read or overwrite a saved Wright project, open
`http://localhost:5190/?fixture=1`. It uses a synthetic apartment, session-only persistence,
an isolated chat history, and explicitly requests `openai/gpt-5.6-luna` from OpenRouter.

## Phase boundaries implemented

1. **Isolated boot:** pinned Pascal beta packages, one editor, one canvas, a loading boundary,
   Wright backend proxying, and local Wright GLB serving.
2. **Scene boundary:** reversible Wright ↔ Pascal conversion for walls, zones, slabs, ceilings,
   openings, items, transforms, lighting, products, and construction annotations.
3. **Safe persistence:** imports a Wright project but saves only a separate
   `[Pascal experiment] ...` envelope. The legacy project is never overwritten.
4. **AI integration:** Wright tool calls mutate Pascal's store directly. Manual edits are read
   back from that same store before every resolver round; there is no shadow scene.
5. **Wright ecosystem:** chat, catalog, references, bill, drawing schedules, render workflow,
   viewport capture, and build-readiness panels sit over the persistent Pascal canvas.
6. **Native editing:** Pascal's parametric architecture/MEP palette, selection, camera, history,
   and inspector remain available alongside Wright's semantic tools.

## Frontend architecture

The shell follows Wright's quiet paper/ink/brass design language and keeps the Pascal canvas
mounted while artifact views cover it. Wright AI, catalog/build panels, and artifact stages are
independently lazy-loaded, then warmed during idle time after the 3D scene becomes interactive.
Failed chunks retry in place instead of taking down the editor, and the same stage navigation
works at desktop and mobile widths.

## Deliberate constraints

- The surrounding route is lazy and small, but opening the complete Pascal editor downloads a
  desktop-class payload (currently about 1.50 MiB gzip). That is an explicit acceptance gate.
- `zod` is pinned to `4.3.6`. Pascal beta.5's defaulted discriminators fail under Zod 4.5.4;
  `lib/wright-pascal.test.ts` protects this boundary.
- Pascal beta.5 references toolbar WebP files that are absent from its npm packages. The local
  `/icons/[name]` compatibility route supplies lightweight icons for the referenced controls.
- A live Wright AI request sends a scene summary and pinned remote references to the configured
  resolver provider. Use a non-sensitive experiment project when evaluating it.
- Do not delete the legacy viewport during this experiment. If Pascal wins, remove the legacy
  shipped route and runtime in a separate, reviewable cleanup; do not ship both editors mounted.

See `VERIFICATION.md` for the acceptance contract and measured results.
