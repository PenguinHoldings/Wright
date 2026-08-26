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
- **CORS is REQUIRED** — the browser won't use a cross-origin asset as a WebGL texture/model
  without it (everything renders **black**). In R2 → bucket → Settings → CORS Policy, add:
  ```json
  [{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 3600 }]
  ```
  (Tighten `AllowedOrigins` to your Pages + localhost origins if you prefer.)
- Optional: a 30-day object lifecycle rule on `renders/` to bound storage.

## 5 · 3D asset delivery (DONE)

Assets are out of git (purged from history) and served from R2:
- `npm run optimize:assets` Draco-compresses the GLBs (222 MB → ~39 MB) into `.asset-build/`.
- `python scripts/upload_assets_r2.py` uploads the compressed GLBs + textures to R2.
- The app loads them via `VITE_ASSET_BASE_URL` (set to `R2_PUBLIC_BASE_URL`); the Draco
  decoder is enabled in the viewport (`useGLTF(url, true)`), backward-compatible with the
  uncompressed local files used in dev.
- **Remember the R2 CORS policy (§4)** or assets render black.

Bundle is code-split (`vite.config.ts`): app ≈ 280 KB, three/r3f/pathtracer as separate
cacheable chunks. (Textures are still uncompressed — KTX2 is a later win.)

## Pre-flight
- [ ] `cd backend && docker build -t wright-api .`
- [ ] `alembic upgrade head` against Supabase
- [ ] `cd frontend && npm run build && npm run test`
- [ ] `APP_ENV=production`, `ALLOWED_ORIGINS`, all keys set
- [ ] Open a `/s/<token>` link on the deployed host → renders (SPA fallback works)
