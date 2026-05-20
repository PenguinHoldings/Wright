# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Wright

AI creative workspace for interior designers. See `CONTEXT.md` for full product context, phase plan, and design language.

## Stack
- **Frontend**: `frontend/` — React 19 + TypeScript + Tailwind CSS v4 + Vite (port 5173)
- **Backend**: `backend/` — FastAPI + uvicorn (port 8000)
- **3D viewer**: `@pascal-app/core` + `@pascal-app/viewer` (requires **WebGPU** — Chrome/Edge 113+)
- **Generation**: FAL.ai (FLUX, Nano Banana 2, ControlNet variants) — provider-switchable, also supports Hugging Face and Google GenAI
- **State**: browser `localStorage` only — no database

## Running locally (PowerShell)
```powershell
# Frontend
cd frontend; npm run dev

# Backend
cd backend; .venv\Scripts\Activate.ps1; uvicorn main:app --reload
```

Backend `.env` keys (see `backend/.env.example`): `FAL_KEY`, `GEMINI_API_KEY`. `HF_TOKEN` is read from env by `huggingface_hub.InferenceClient` when the HF provider is used.

## Build / lint / test
```bash
# Frontend type-check + production build
cd frontend && npm run build       # runs `tsc -b && vite build`

# Frontend lint
cd frontend && npm run lint        # eslint .

# Backend has no test suite or linter configured yet.
```

`npm install` in `frontend/` runs `patch-package` via `postinstall` to apply `frontend/patches/@pascal-app+viewer+0.3.0.patch` — do not skip postinstall, and if you upgrade `@pascal-app/viewer` re-generate the patch.

## Architecture

### Request flow
- Vite dev server proxies `/api/*` → `http://localhost:8000` (`frontend/vite.config.ts`).
- All backend routes are prefixed `/api/` and CORS is locked to `http://localhost:5173`.
- Backend is a single-file FastAPI app: `backend/main.py`. There is no router/service layer — keep new endpoints there for now.

### Floor-plan pipeline (Phase 1, current)
Two parallel paths run from an uploaded floor plan:

1. **Photoreal render** — `POST /api/generate-floorplan`
   - Top-down "dollhouse" via either `fal-ai/flux-pro/v1/canny` (`flux-canny`) or `fal-ai/nano-banana-2/edit` (`nano-banana`, default).
   - Room view conditions on a previously generated dollhouse image (`previous_generation_url`).
   - The long, opinionated prompts in `_generate_floorplan_topdown*` are intentional — they encode the dollhouse aesthetic. Edit them, don't replace them.

2. **3D scene graph** — `POST /api/interpret-floorplan`
   - Step 1: vision model (`google/gemini-2.5-flash` via `fal-ai/any-llm/vision`) returns rooms/doors/windows as JSON in meters.
   - Step 2: Python builds a Pascal SceneGraph (`site → building → level → walls / zones / slab / doors / windows`), deduplicating shared wall edges.
   - Result is shaped to match `PascalScene` in `frontend/src/lib/pascal-scene.ts` and loaded via `loadSceneIntoViewer` into Pascal's Zustand stores (`useScene`, `useViewer`).

### Frontend layout
- `src/App.tsx` is the entire UI shell — left panel (floor plan + controls), right canvas (2D image OR 3D Pascal viewer based on `viewMode`).
- `src/components/PascalViewer.tsx` lazy-loads the 3D viewer and gates on WebGPU support; falls back to a "requires WebGPU" message otherwise.
- Pascal store mutation is **imperative** (`useScene.getState().setScene(...)`) — not a React prop. New 3D state must go through the same pattern.

### Other endpoints
- `POST /api/upload` — proxies an uploaded file to `fal_client.upload`, returns the FAL URL used as input to all generation calls.
- `POST /api/generate` — generic text-to-image; selects between `fal`, `huggingface`, `google` providers.
- `POST /api/analyse` + `POST /api/disambiguate` — Phase 2 style-extraction scaffolding (not yet wired into the UI).

## Conventions
- Design tokens live in `frontend/src/index.css` under `@theme`. Use the `wright-*` Tailwind utilities (`bg-wright-black`, `text-wright-accent`, etc.) — don't hardcode hex.
- Palette: `wright-black #0D0D0D`, `wright-white #F5F5F5`, `wright-gray #555`, `wright-accent #B5966D`, `wright-surface #1A1A1A`, `wright-border #2A2A2A`.
- Aesthetic target is Apple/Anthropic minimal — refer to `CONTEXT.md` "Design Language" before adding UI.
- No persistence layer — anything that should survive a refresh goes in `localStorage`.
