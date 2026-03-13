# Wright

AI creative workspace for interior designers. See CONTEXT.md for full product context.

## Stack
- **Frontend**: `frontend/` — React + TypeScript + Tailwind CSS v4, Vite dev server on port 5173
- **Backend**: `backend/` — FastAPI (Python), uvicorn on port 8000

## Running locally (PowerShell)
```powershell
# Frontend
cd frontend; npm run dev

# Backend
cd backend; .venv\Scripts\Activate.ps1; uvicorn main:app --reload
```

## Conventions
- Frontend proxies `/api/*` to the backend (configured in vite.config.ts)
- All backend routes are prefixed with `/api/`
- Design tokens live in `frontend/src/index.css` under `@theme`
- Color palette: wright-black (#0D0D0D), wright-white (#F5F5F5), wright-gray (#555), wright-accent (#B5966D)
