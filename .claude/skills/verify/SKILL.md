---
name: verify
description: Launch and drive Wright locally to verify a change end-to-end.
---

# Verifying Wright

## Launch (two background processes)

```bash
cd backend && .venv/bin/uvicorn app:app --port 8000     # Windows: .venv\Scripts\python -m uvicorn …
npm run dev                                             # repo root → Next on http://localhost:3000
```

- `/api/*` is proxied to :8000 by Next (`WRIGHT_API_ORIGIN`). Health: `GET /api/health`.
- Without keys the designer uses its deterministic fake and renders return the 3D capture.
  With `backend/.env` keys (OpenRouter, FAL, R2) they are real — and cost money.
- Production-like: `npm run build`, copy `.next/static` + `public` into
  `app/.next/standalone/app/`, run `node app/server.js` there (see `app/Dockerfile`).

## Drive

- Headless Chromium: `executablePath` from `PLAYWRIGHT_BROWSERS_PATH` + SwiftShader args
  (see any `e2e/*.mjs`). Wait for `[data-testid=status]` to read `ready` before judging 3D.
- Suites: `npm run e2e` (configurator, flow, agent, render, save) — each runs at 1440×900
  and 390×844. Pass a base URL to test a deployed site; set `E2E_PROXY` behind a proxy.
- One-off screenshot: `node scripts/shot.mjs <url> <out.png> [w] [h]`.

## Gotchas

- `/design` boots from `?plan&look&grade` only on that exact path; otherwise from
  localStorage (`wright.design.v1`).
- The agent e2e asserts the fake designer's behaviour — run it without `OPENROUTER_API_KEY`.
- SwiftShader is slow and soft; judge performance on a real device, not in CI.
