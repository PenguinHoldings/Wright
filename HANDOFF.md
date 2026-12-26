# Handoff — Wright

Read with `CLAUDE.md` (stack/commands/reality-check) and `CONTEXT.md` (product).
Verify recipe: `.claude/skills/verify/SKILL.md`.

> **This log was reset 2026-08-25.** The previous 30 KB of session notes (W1–W9 build
> history) is preserved in git history but was stale and misleading — several features it
> described as "shipped" are demo scaffolding. Start fresh from here.

## 2026-08-25 — Pivot to getting users; Stage A clean-slate

Direction changed: stop optimizing for YC/demo polish, start building toward real users.
Full grounded audit + sequenced plan + system design live in the **"Path to Users"
readiness dossier** (Artifact). Memory: `project-path-to-users-2026-08`.

**Codebase reality (audited against code, not docs):**
- Tests green (175 frontend + 10 backend), production build compiles.
- **Real but imperfect (needs iteration):** chat→resolver→mutator→3D edit loop;
  `nano-banana-2` viewport render (`backend/render/fal.py`); reference library/index
  (wired end-to-end but not yet meaningfully steering output); 111 GLB assets + PBR textures.
- **Staged/fake:** floor-plan import (`floorplan/extract.ts` returns the demo flat);
  "new project" always boots `DEMO_SCENE` (`scene/store.ts`); sourcing/BOM thin (3 retailers).
- **Missing:** auth, persistence beyond `localStorage`, deploy config, cost caps, asset CDN.
- **Perf:** `frontend/public` is 1.2 GB (874 MB GLBs + 242 MB textures); JS bundle 2.3 MB
  single chunk; viewport unoptimized (no Draco/KTX2/LOD/on-demand load).

**Staged execution plan (A→E, one reviewable commit each):**
- **A — Doc clean slate** ✅ this session: removed spent demo-cycle docs + `mvp.tex`;
  reset this log; corrected `CLAUDE.md` (render was wrongly documented as text-only flux/dev).
- **B — Persistence + deploy target** (infra spine foundation).
- **C — Cost caps** (per-user quotas before any public URL).
- **D — Honest room builder** (retire fake extractor + demo hardwire).
- **E — Shareable render link** (the funnel payload).

Sourcing strategy, asset-delivery plan, full system design, and cost model are in the dossier.

## 2026-12-26 — Floor plan intake for interior designers

A designer can now start from their own plan, two ways, both ending in the normal workspace.
Everything is in `frontend/src/floorplan/`.

- **Import AutoCAD** (`ImportPlan.tsx`): DWG or DXF → `cad-read.ts` (flatten blocks to lines, arcs, text) →
  `detect.ts` (pair wall faces, close door and window gaps, trace rooms, name them from the text) → review
  screen → scene. Runs in a web worker, on the device; no model and no server cost.
- **Draw a plan** (`DrawPlan.tsx`, `draw.ts`): rectangular rooms, made for a phone. Replaces `RoomBuilder`.
- **Reader:** `@node-projects/acad-ts`, MIT. ODA's free tier is non-commercial and LibreDWG is GPL. It looks
  classes up by name, so `keepNames` in `vite.config.ts` must stay: without it a minified build drops most of
  a DXF silently. `cad-read.ts` throws if the names are gone.
- `SceneCanvas` now draws floors and ceilings in the room's true shape, not its bounding box.

**Not done / known limits**
- Not tested on a floor plan DWG saved by AutoCAD itself: the public samples were DXF, and the DWGs were converted from them.
- AutoCAD Architecture walls can't be read; the screen says to run EXPORTTOAUTOCAD first.
- One floor per project. Drawn rooms are rectangles. Areas are to wall centrelines.
- Scanned or incomplete plans import badly. Services and view waypoints still use a room's bounding box.
