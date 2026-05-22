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
