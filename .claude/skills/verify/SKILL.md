---
name: verify
description: Launch and drive Wright locally to verify a change end-to-end.
---

# Verifying Wright

## Launch (two background processes)

```bash
# backend (no activation needed — call the venv python directly)
cd backend && ./.venv/Scripts/python.exe -m uvicorn app:app --port 8000
# frontend
cd frontend && npm run dev        # Vite on http://localhost:5173, proxies /api → :8000
```

Backend is healthy when `/api/catalog/finishes|assets|profiles` return 200 in its log.
Chat edits work if `OPENROUTER_API_KEY` is set in `backend/.env` (it usually is).

## Drive (Claude-in-Chrome)

- Open `http://localhost:5173`. The workspace loads the persisted scene from localStorage.
- **Hard-reload (Ctrl+Shift+R) before judging any viewport/render change** — Vite HMR
  breaks the r3f canvas (standing policy, see CLAUDE.md).
- Chat composer is bottom-left ("Describe a change..."); a cheap deterministic scene
  mutation for testing reactivity: "remove the coffee table".
- Shop button (top-right) → bill drawer; grade switch at its top re-prices live.
- Do NOT click "Print / Save PDF" in the spec sheet — the print dialog is a blocking
  browser modal that kills the extension session. Verify the sheet visually instead.

## Gotchas

- Sourcing results are memoized hard in localStorage under `wright.sourcing.*` — after
  editing `backend/data/sources.json`, clear those keys or curated SKUs won't appear.
- `finishes.json` / `sources.json` load lazily per request server-side (no restart needed),
  but always with `encoding="utf-8"`.
- The whole scene lives in localStorage; `?dev` shows dev chrome incl. a Reset button.
