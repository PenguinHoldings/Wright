# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Wright

Wright is the **operating system for apartment fit-out**: core-and-shell/semi-finished
units (dominant in MENA/Asia/Eastern Europe) go floor plan in → professional 3D design
from the buyer's references, including construction-intent annotations → real regional
materials/furniture → grade-tiered, budget-fit bill of materials → purchase through
Wright → vetted execution with Wright verifying milestones against the spec.

- **Vision document**: `main.tex` (the compiler-for-design-intent thesis: Resolver → Mutator → Scene → Render). Note: its Style Profile sections predate the July 2026 decision to kill the taste object.
- **Product context + design language**: `CONTEXT.md`.
- **Current direction (2026-08-25)**: pivot from YC/demo focus to getting users. Deploy a lightweight consumer demo on a real infra spine; sequenced plan + system design in the "Path to Users" readiness dossier (Artifact). Older `research/*` docs (incl. `fitout-plan.md`, `final-mvp-plan.md`) predate this pivot — treat as reference, verify against code before trusting.
- **Engineering log + gotchas**: `HANDOFF.md` (latest session first).

> **Reality check (2026-08-25):** some features the older docs call "shipped" are demo scaffolding. Floor-plan intake is **real since 2026-12-26**: `frontend/src/floorplan/` reads AutoCAD DWG/DXF in the browser and has a phone-first drawing screen (see `HANDOFF.md`). Importing a photo or PDF of a plan does not exist. Every user boots the same `DEMO_SCENE` (`scene/store.ts`). Reference library/index and the render/edit loop are wired but **imperfect and need iteration**. No auth, no persistence beyond `localStorage`, no deploy config, no cost caps yet.

## Stack
- **Frontend**: `frontend/` — React 19 + TypeScript + Tailwind CSS v4 + Vite (port 5173)
- **3D viewport**: `@react-three/fiber` + drei + postprocessing — a **deterministic PBR viewport** (real scanned texture sets, HDRI IBL, ACES, N8AO). No diffusion in the core edit loop; WebGL2, no WebGPU requirement.
- **Backend**: `backend/` — FastAPI + uvicorn (port 8000), stateless (the scene lives in the frontend)
- **Resolver LLM**: OpenRouter only in practice (`backend/resolver/providers/openrouter.py`); default model set via `OPENROUTER_MODEL`. Ignore the Anthropic provider file. Note: `config.DEFAULT_PROVIDER` still defaults to `anthropic` — set `LLM_PROVIDER=openrouter` in env (a deploy-time fix candidate).
- **Photoreal render**: FAL.ai (`backend/render/fal.py`). The viewport-capture path IS wired: `render_from_viewport` uses `nano-banana-2/edit` (image-to-image, capture as load-bearing structure, references as look guidance); `render_scene` (`flux/dev`, text-only) is the fallback when there's no capture. Quality is real but imperfect — needs iteration.
- **State**: browser `localStorage` only — no database

## Running locally (PowerShell)
```powershell
make dev            # backend + frontend together
# or separately:
cd frontend; npm run dev
cd backend; .venv\Scripts\Activate.ps1; uvicorn app:app --reload
```

Backend `.env` keys: `OPENROUTER_API_KEY` (+ optional `OPENROUTER_MODEL`, `LLM_PROVIDER=openrouter`), `FAL_KEY` (render), `GEMINI_API_KEY` (vision indexing).

## Build / lint / test
```bash
cd frontend && npm run build       # tsc -b && vite build
cd frontend && npm run lint        # eslint .
cd frontend && npm run test        # vitest run (keep the suite green on every commit)

cd backend && python -m pytest tests -q   # sourcing adapters/pricebook (offline, fixture-based)
                                          # deps: pip install -r requirements-dev.txt
# Backend has no linter configured yet.
```

## Architecture

### Request flow
- Vite dev server proxies `/api/*` → `http://localhost:8000` (`frontend/vite.config.ts`).
- All backend routes are prefixed `/api/` and CORS is locked to `http://localhost:5173`.
- Backend entrypoint is `backend/app.py`. Routes live under `backend/routes/` (`chat.py`, `catalog.py`, `sourcing.py`, `render.py`), the agentic resolver under `backend/resolver/`, business logic under `backend/services/`. Add new endpoints as a router in `backend/routes/` and register it in `app.py`.
- Price scraping is offline-only (`backend/sourcing/`, run `python -m sourcing.refresh` / `make prices`); the API just reads `backend/data/prices/*.json` snapshots via `sourcing/pricebook.py`. Retailer config: `backend/data/retailers.json`; recon + design: `research/sourcing-scrape.md`.

### The edit loop (core architecture)
- Chat is a **client-driven agentic loop** in `frontend/src/workspace/ChatPanel.tsx` (`MAX_ITERS`-bounded rounds). The backend `/api/chat/stream` is stateless and single-round; tool calls **execute on the frontend** in `frontend/src/scene/mutators.ts`.
- The scene IR is the source of truth (`scene/types.ts`, zustand store in `scene/store.ts`). Waypoints — the spatial vocabulary the model targets — derive in `frontend/src/scene/waypoints.ts`. Placement/collision/undo/edit-memory all live under `frontend/src/scene/`.
- Prompt is split into a cached stable prefix + volatile tail (`backend/resolver/prompt.py`); tool schemas in `backend/resolver/tools.py`.
- The viewport (`frontend/src/render3d/SceneCanvas.tsx`) renders the scene IR: camera rig (orbit/walk) in `camera-rig.ts`, direct-manipulation gizmo in `ItemGizmo.tsx`, dual-source textures (real PBR sets + procedural fallback) in `textures.ts`, walls segmented around openings in `wall-segments.ts`.
- **Render-gating rule**: a tool ships only when the viewport can visibly show its effect.
- Dev-only chrome is gated behind `?dev` (`frontend/src/dev.ts`).

### ⚠️ Viewport protocol (HMR gotcha — this has repeatedly caused false "it broke!" reports)
Vite HMR breaks the r3f canvas (module-level texture cache, WebGL context, scene graph don't survive hot-reload). **One visual change at a time → hard reload (Ctrl+Shift+R) → judge.** Never batch viewport edits. Never `.dispose()` geometry in a render-tied `useEffect` (StrictMode cleanup disposes live geometry).

## Conventions
- Design tokens live in `frontend/src/index.css` under `@theme`. Use the semantic Tailwind utilities (`bg-ground`, `bg-panel`, `border-hairline`, `text-ink`, `text-mute`, `text-brass`, etc.) — don't hardcode hex.
- Palette (light instrument shell, July 2026 redo): `ground #FAFAF8`, `panel #FFF`, `inset #F1F0EC`, `hairline #E8E6E1`, `line #DAD7D0`, `ink #1B1A17`, `ink-soft #4E4B45`, `mute #8A867E`, `brass #8C6F4A` (accent), `gold #B5966D` (highlight fills/rings only, never text).
- Aesthetic target is Cursor/Claude quiet-tool minimal — refer to `CONTEXT.md` "Design Language" before adding UI. Type: IBM Plex Sans everywhere; IBM Plex Mono (`font-data`) strictly for measured values (m², EGP, dimensions).
- No persistence layer — anything that should survive a refresh goes in `localStorage`.
- Commits: no `Co-Authored-By: Claude` trailer in this repo.
