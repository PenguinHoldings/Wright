# Wright

Live design session workspace for spatial design. See `CONTEXT.md` for product context
and `CLAUDE.md` for architecture.

**Everything at once**
```
make dev
```

**Frontend** (Vite, :5173)
```
cd frontend
npm run dev
```

**Backend** (FastAPI, :8000)
```
cd backend
.venv\Scripts\Activate.ps1
uvicorn app:app --reload
```
