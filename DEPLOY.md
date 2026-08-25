# Deploying Wright

Stack (first cut): **backend** container on Render/Railway · **frontend** static on
Cloudflare Pages · **data + auth** on Supabase · **assets** on Cloudflare R2. All secrets
live in host env, never in git.

## 1 · Backend (Render / Railway)

- Build from `backend/Dockerfile` (blueprint: `render.yaml`).
- Env (see `backend/.env.example`): `OPENROUTER_API_KEY`, `FAL_KEY`, `GEMINI_API_KEY`,
  `LLM_PROVIDER=openrouter`, `APP_ENV=production`, `ALLOWED_ORIGINS=<frontend origin(s)>`,
  `DATABASE_URL` (Supabase **session/pooler** URL), `SUPABASE_URL`, and the `R2_*` keys.
- **Migrate the schema** (prod does NOT auto-create — that's dev only):
  ```bash
  alembic upgrade head
  ```
- Health check: `GET /api/health`.

## 2 · Frontend (Cloudflare Pages)

- Build: `npm run build` in `frontend/`, output dir `dist/`.
- `public/_redirects` ships the SPA fallback so `/s/<token>` share links resolve.
- Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (turns sign-in on).
- **API routing** — set **`VITE_API_BASE_URL`** to the backend origin (e.g.
  `https://wright-api.onrender.com`). All calls go through `apiUrl()` and target it. Also set
  the backend's `ALLOWED_ORIGINS` to the frontend origin for CORS. (Leave `VITE_API_BASE_URL`
  unset only for a single-origin deploy where the backend serves the frontend.)

## 3 · Supabase (Postgres + Auth)

- `DATABASE_URL` → Connect dialog → transaction pooler (app) / session pooler (migrations).
- Auth → URL config: **Site URL** + **Redirect URLs** must include the deployed frontend
  origin. Enable Email (magic link); Google needs a Google OAuth client.
- Backend verifies tokens via JWKS at `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`.

## 4 · Cloudflare R2 (assets + renders)

- `R2_*` env in the backend → renders copy off FAL's ephemeral URLs into the bucket.
- Enable the bucket's public dev URL (or a custom domain) → `R2_PUBLIC_BASE_URL`.
- Optional: a 30-day object lifecycle rule on `renders/` to bound storage.

## 5 · 3D asset delivery (perf — separate track, needs a live pass)

The 111 GLBs + textures are ~1.2 GB. Do NOT ship them from the app origin. Plan:
- Run `frontend/scripts/optimize-assets.mjs` (Draco + meshopt) → compressed GLBs.
- Upload the optimized set to R2; set `VITE_ASSET_BASE_URL` to the CDN base.
- Wire the DRACO/KTX2 loaders into the viewport and confirm the 3D still renders.

The bundle is already code-split (`vite.config.ts`): app ≈ 280 KB, three/r3f/pathtracer in
separate cacheable chunks.

## Pre-flight
- [ ] `cd backend && docker build -t wright-api .`
- [ ] `alembic upgrade head` against Supabase
- [ ] `cd frontend && npm run build && npm run test`
- [ ] `APP_ENV=production`, `ALLOWED_ORIGINS`, all keys set
- [ ] Open a `/s/<token>` link on the deployed host → renders (SPA fallback works)
