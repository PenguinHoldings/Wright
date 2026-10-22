# CLAUDE.md

Guidance for Claude Code working in this repo.

# Wright v2

**Now (2026-10-21): the unit page** — an honest, fully priced finishing plan for a real compound
unit type, every line a real product from an Egyptian store, in English and Arabic, ending in "Get 3
quotes for my unit" (`docs/goal-unit-page.md`, HANDOFF.md ▶ Start here). Main path: `/` → `/c/**`
(`app/components/unit/`, `engine/src/compounds/`, `engine/src/unit/`). What follows describes the
earlier configurator, now off the main path:

A mobile-first web app for upper-class Egyptian buyers finishing a core-and-shell
apartment: pick the unit → pick a look → set a grade/budget → a live **3D configurator** of the
apartment where every furniture piece and surface swaps between vetted options → a shareable
**Design Book** (renders, finish schedule, priced bill, sequence of works, contractor quote sheet).

- **Product plan (authority):** `REWORK.md`. **Looks:** `LOOKS.md`.
- **Engineering log:** `HANDOFF.md` — start with its **▶ Start here** block (next task, live
  services, env not in git). `research/` and `main.tex` are historical.
- **Taste** (`engine/src/taste/`, `docs/taste-design.md`): designs may carry a profile; the style
  compiler picks from the whole tagged pool. **Drawn plans** (`engine/src/layout/`): designs may
  carry a `customPlan` draft, auto-furnished. **Package** (`engine/src/package/`): services, bill
  of quantities, drawings, buying plan, checklists — all compiled from the design.
- **Real furniture:** IKEA's own 3D models, served same-origin by `backend/routes/models.py`;
  catalog picks IKEA only where on-palette and fitting (`engine/scripts/build-data.ts`).
  Kitchens, doors/windows and gypsum ceilings are built in `app/viewer/{kitchen,openings,ceiling}.ts`.

## Architecture rules (do not break)
- **A design is a small JSON list of choices (`Design`), never a 3D scene.** Scene graph, bill,
  spec and renders are compiled from it by `engine/`.
- **Taste lives in data** (`data/looks/*.json`). The LLM only picks option ids that `list_options`
  returned — never SKUs, prices or geometry. Prices and budgets are computed in code.
- **Pascal:** `@pascal-app/{core,nodes,viewer}` pinned to `1.0.3`. Only `app/viewer/**` (and the
  bake route) may import `@pascal-app/*`; `@pascal-app/editor` is installed only as a peer of
  `nodes` and must never be imported. ESLint enforces both.
- **No editor UI** in the 3D configurator: no toolbars, gizmos, move/rotate/delete, tab bars, dev chrome in
  production. The 2D plan editor at `/start/draw` is the deliberate exception (REWORK.md §4).
- **English and Arabic** (owner, 2026-10-21; overrides the old English-only rule). Every UI string in
  both (`app/lib/i18n.ts`, tested); right to left in Arabic with logical CSS (start/end); Western
  digits, numbers isolated left to right; plan drawings never mirrored.

## Layout
```
app/      Next.js App Router (port 3000). app/viewer = Pascal adapter. app/app/bake = capture page.
engine/   pure TS (no React/three): looks, plans, catalog, compile, budget, bom, spec, taste/, layout/ (drawn plans, auto-furnish), package/ (services, BOQ, drawings, buying), decor
data/     looks/, plans/, catalog/ — the taste + product data the engine validates
backend/  FastAPI (port 8000): auth, projects, share, account, events, jobs, quota/usage,
          storage (R2), sourcing/pricebook, render (FAL), chat
```

## Commands
```bash
npm install                       # workspaces: engine, app
npm run check                     # typecheck + lint + tests (keep green on every commit)
npm run dev                       # app on :3000 (proxies /api → :8000)
npm run build                     # production build of the app
cd backend && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements-dev.txt
cd backend && python -m pytest tests -q
cd backend && uvicorn app:app --reload
```
Backend env: `OPENROUTER_API_KEY` (+ `LLM_PROVIDER=openrouter`), `FAL_KEY`, R2 + database vars
(see `backend/.env.example`). Missing keys → deterministic fakes, never crashes.

## Conventions
- Design tokens in `app/app/globals.css` `@theme`; use the semantic utilities, not raw hex.
- IBM Plex Sans (Latin) and IBM Plex Sans Arabic; `.tabular` figures for EGP / m² / dimensions.
- One screen, one decision. Copy ≤ one line per block. Images carry meaning.
- Commits: no `Co-Authored-By` trailer in this repo.
