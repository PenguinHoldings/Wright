# Handoff — Wright v2

Latest session first. Read `CLAUDE.md`, then `REWORK.md` / `GOAL.md`.

## 2026-09-26 — M1: looks, plans, catalog

- **Engine data model** (`engine/src/types.ts`): grades (Lux / Super Lux / Ultra Super Lux),
  room types, 11 finish surfaces, 21 furniture slots, catalog entries, looks, plans, `Design`.
- **Authoring → data:** `engine/src/authoring/{looks-src,plans-src}.ts` are the human-edited
  sources; `npm run data` expands them into `data/{looks,catalog,plans}.json` + `data/UNBOUND.md`.
  A test fails if the committed JSON drifts from a fresh build.
- **Real SKUs:** 514 of 768 options are bound to real products from the Jul-15 price snapshots —
  Ariika furniture banded into grades by price tercile per category (style keywords steer each
  look; other looks' signature keywords are penalised), Ceramica Cleopatra tiles for Lux
  finishes. 254 are explicit `unbound` placeholders with estimates (`data/UNBOUND.md`): all
  Super/Ultra finishes (imported porcelain, marble, Grohe/Hansgrohe, Italian kitchens), vanities.
- **Furniture geometry = Pascal procedural recipes** (`engine/src/recipes.ts`), not GLBs: sofa,
  chair, table, round table, cabinet, bed, rug, pendant, floor lamp, wall panel. Parametric
  from each product's dimensions, coloured from the look palette, instant to load on phones,
  no IKEA-licensing question. `app/viewer/recipes.test.ts` validates every catalog model against
  Pascal's real `parseRecipe`/`evaluateRecipe` (it caught rounding-radius and plinth bugs).
- **Plans:** 3BR 165 m² and 2BR 126 m² archetypes; walls derived from room rectangles
  (`geometry.ts`, shared edges → one interior wall); every room has a layout with slot
  placements, envelopes, kitchen runs and camera presets. Validators check room overlap,
  openings on walls, envelopes inside rooms, collisions, door swings, and that every look ×
  grade has an option fitting every placement.
- **Sized slots:** beds, rugs, wardrobes and vanities are sized to the placement (products sold
  in sizes/modules); price scales with size at compile. Chairs may tuck under dining tables.
  Openings ≥ 1.4 m are archways (no door leaf).
- **Network note:** R2 (`pub-…r2.dev`) and `editor.pascal.app` are blocked from the build
  sandbox; textures come from `main`'s git history instead (M3).

## 2026-09-26 — M0: clean slate

- Branch `rework` (from `main`). Removed the July app (`frontend/`, `segmentation/`, fonts,
  `mvp.tex`, `Makefile`, `AGENTS.md`, `CONTEXT.md`); inspo images moved to `docs/inspo/`.
- Ported `backend/` and `render.yaml` from `pascal-deploy-proof` by path. Dropped the on-demand
  3D asset generation route (`routes/assets.py`, `services/asset_gen.py`, batch script).
  Fixed a Python 3.11 incompatibility (`typing.TypedDict` → `typing_extensions.TypedDict` in
  `services/sourcing.py`). **143 backend tests pass.**
- New npm workspaces: `engine/` (pure TS) and `app/` (Next.js 16, React 19, Tailwind 4).
- **Decision — Pascal 1.0.3, not beta.5:** Pascal shipped stable `1.0.0`→`1.0.3` (Sep 12–24)
  after the plan was written. Pinned exactly `1.0.3` (three `0.186.1`). `@pascal-app/nodes`
  declares `@pascal-app/editor` as a peer, so it is installed but lint-forbidden.
- Old resolver (`backend/resolver/prompt.py`, `tools.py`, 50 tools) still present — replaced in M5.
