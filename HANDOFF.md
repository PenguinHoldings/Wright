# Wright handoff — Pascal cutover

**Updated:** 2026-09-16

**Branch:** `pascal-deploy-proof`

**Review base:** `3612d82` (`deploy Pascal Next app with R2-backed asset delivery`); the current
candidate commit packages the previously uncommitted Pascal/backend work plus the fixes below.

**Remote:** this branch had no upstream at review time; push it before creating the preview deploy.
**Purpose:** continue from the verified Pascal experiment to a reversible hosted cutover.

This file replaces the old August handoff. Treat it as the current continuation authority.
`CLAUDE.md`, `CONTEXT.md`, and research plans contain useful architecture, but some UI/status
claims are stale. Verify source, tests, and `git status` before trusting them.

The exact deployment, acceptance, cutover, and rollback procedure now lives in `DEPLOY.md`.
The live execution checklist and current gate state live in `PASCAL-CUTOVER-EXECUTION.md`.

## 2026-09-16 LunaMax execution pass

- Implemented governed Ask → Propose → Apply. Mutations run against an isolated Pascal graph and
  document, appear in a review card with affected rooms/nodes, product identity, bill delta,
  uncertainty, protections, and validation failures, and save before the live graph changes.
  Stale revisions, rejection, offline saves, undo/redo, and reload are covered. Pascal now passes
  **32 files / 153 tests**, typecheck, and production build.
- Added finite share expiry and migration head `c7f3a6d1e20b`; expired, revoked, and unknown links are
  indistinguishable. Share creation verifies ownership and analytics stores a token digest, not the
  bearer token. Project/account deletion is scoped and auditable. Backend now passes **132 tests**.
- Added guarded private-R2 store/sign/delete primitives. Route-level ownership metadata and refresh
  wiring for reference uploads/render outputs remains open; do not claim private artifact deletion
  is complete until that registry exists.
- Added `scripts/release-proof.ps1` and dependency-free validators for the Render Blueprint, Next
  standalone output, asset manifest, and R2 delivery. The consolidated non-Docker proof passed and
  wrote `artifacts/release-proof/e3-passed.json`. Docker is not installed on this host, so literal
  image builds remain the first external pre-staging gate.
- Removed the production project-create route's localhost backend fallback: missing
  `WRIGHT_API_ORIGIN` now returns 503 instead of silently targeting loopback.
- Production deployment remains blocked on Render sign-in/Starter billing, Supabase credentials and
  migration/backup, private-object ownership wiring, real accounts/apartment/device gates, the
  seven-day pilot, and live DNS authority. No paid call or production mutation was made.

## 2026-09-15 deployment review and fixes

- Fixed the web image so `WRIGHT_API_ORIGIN` is an explicit Docker build argument. A proof build
  embedded a non-local API origin and contained no `127.0.0.1:8000` fallback in route manifests or
  the standalone server.
- Replaced stale global-localStorage direction protection with the active canonical project
  direction, protected surface changes too, and blocked AI attempts to release Keep and delete an
  item in one turn. Explicit customer actions remain available.
- Render now declares the backend model and uses Starter for both production services. This avoids
  knowingly launching an interactive editor behind a sleeping backend; Blueprint sync has a billing
  impact and remains an operator action.
- Pascal tests passed **31 files / 144 tests**; typecheck and production build passed. Backend passed
  **122 tests**. The standalone app returned 200 for health, home, project, proxied API health,
  catalog, and projects endpoints against a disposable local backend.
- A production-configured browser pass loaded the R2-backed editor with zero console errors, kept
  exactly one canvas through ten tab switches, and showed no missing material/texture warnings.
- The refreshed public audit passed **180 catalog models and 117 textures**, including expected MIME
  types, sizes/cache metadata, on 2026-09-15.
- Measured project-route bootstrap is **979,390 raw / 265,678 gzip bytes**, 447 gzip bytes above the
  previous 265,231-byte baseline. Home/new-project are **988,935 / 268,384**, 3,153 gzip bytes above
  that baseline. Treat these as reviewed small increases; device timing and heap gates remain open.
- Docker Desktop itself was unavailable during this review, so the exact container image boot is
  still a pre-staging gate even though the same standalone artifact was built and booted locally.

## Founder decisions that must not be reversed

1. Preserve the original `deepseek` Wright interface: one thin header, a 380 px chat rail,
   the canvas, and the original top tabs (`Viewport`, `Catalog`, `Bill`, `Drawings`, `Renders`,
   `Build`). Pascal controls belong inside that shell.
2. Do not restore the seven-stage Project Path as permanent navigation. The untracked
   `pascal-experiment/components/project-path.tsx` is rejected UI evidence, not the product shell.
3. Pascal is the production spatial runtime candidate. Do not mount the legacy R3F editor beside
   it in production. Keep the legacy app only as a visual/parity oracle until cutover is proven.
4. Preserve the dirty worktree. Never run `git reset --hard`, `git checkout --`, or bulk-delete
   untracked files. The current uncommitted domain, backend, UI, tests, and research work is real.
5. Never submit paid FAL/OpenRouter/SAM jobs without stating the expected cost and receiving
   approval. Deterministic fixtures are the default verification path.

## What is complete now

### Immediate reliability queue items 1–3

1. **R0 editor checkpoint — complete.** The branch contains Pascal-native wall CRUD,
   selection/recent-edit context, grouped turn undo/redo, the Wright mark, production builds,
   and browser-verified desktop editing. Relevant committed work begins at `681f5f4` and continues
   through the current HEAD.
2. **Room-envelope CRUD and opening safety — complete for the supported rectangular intake.**
   `pascal-experiment/lib/wright-tools.ts` implements deterministic wall/zone/slab/ceiling and
   opening operations. `lib/room-layout.ts` reconciles measured room edits without silently losing
   products, Keep decisions, finishes, openings, or annotations. Coverage lives in
   `lib/wright-tools.test.ts` and `lib/room-layout.test.ts`.
3. **Mixed edit/reload reliability fixture — complete.** New
   `pascal-experiment/lib/mixed-edit-reload.test.ts` performs a manual Pascal edit, one grouped
   AI-style tool turn, undo, redo, project serialization, and three cold reloads while checking
   stable node IDs and restored state. Three separate production-browser cold starts also reached
   the chat composer and all six workspace tabs without a project-load error.

### Current product implementation

- `pascal-experiment/` is the only candidate production editor. It is Next.js 16 with pinned
  `@pascal-app/*` `1.0.0-beta.5` packages and one Pascal scene graph/canvas.
- `wright-project/3` is the canonical project envelope. Graph and domain revisions advance
  independently; stale graph/domain writes return 409; local recovery is retained.
- Backend project routes scope every read/write/delete to the authenticated owner. The current
  test suite proves Alice cannot read, overwrite, list, or delete Bob's project.
- Home, project CRUD, Supabase client auth, room creation/editing, product placement, materials,
  openings, construction annotations, catalog projections, bills, drawings, renders, and build
  readiness are wired to the Pascal graph.
- Governed domain foundations exist for proposals/approvals, product bindings, quotes/orders,
  work packages, milestones/evidence, issues/change orders, audit events, and handover.
- Bind design → issue packages → accept milestones → accept handover is implemented and unit-tested
  through revision-aware transactions.
- The old DeepSeek shell is restored in the current uncommitted
  `components/wright-pascal-host.tsx` and `app/globals.css`. The Project dropdown was removed.

### Deployment/CDN implementation

- The assets were already uploaded to Cloudflare R2. A refreshed exhaustive public audit on
  2026-09-15 checked **180 catalog GLBs and 117 image textures** at
  `https://pub-6a5ec0626cef487fb5c92d8b78813df3.r2.dev`; every object returned HTTP 200
  with the expected `model/gltf-binary` or image MIME type.
- The deterministic audit is `scripts/verify_r2_assets.py`. It reads
  `R2_PUBLIC_BASE_URL` from the environment or `backend/.env`, derives model keys from
  `backend/data/assets.json`, derives image keys from `frontend/public/textures`, uses
  browser-like HEAD requests with conservative concurrency/retries, and exits nonzero on a
  missing object or wrong MIME type.
- `pascal-experiment/lib/wright-api.ts` now supports
  `NEXT_PUBLIC_ASSET_BASE_URL`. Relative Wright paths and stale localhost asset URLs become
  direct CDN URLs; unrelated absolute provider URLs remain unchanged.
- `pascal-experiment/lib/wright-material-library.ts` now prefers
  `NEXT_PUBLIC_TEXTURE_BASE_URL`, then `NEXT_PUBLIC_ASSET_BASE_URL`, before same-origin.
- Asset and texture catch-all routes retain filesystem serving only for requests whose hostname
  is `localhost` or `127.0.0.1`. Non-local requests redirect to the configured CDN, or return
  503 if no server-side CDN base is configured.
- `next.config.ts` now enables standalone output; `app/health/route.ts` provides `/health`;
  `pascal-experiment/.env.example` documents the contract; and `render.yaml` has a
  `wright-web` Docker service using the existing R2 base.
- Current verification results are in the 2026-09-15 review section above. Historical measurements
  below are retained only as the comparison baseline.

## Verified baseline on 2026-09-14

Run from `pascal-experiment/` unless stated otherwise:

- `npm test`: **28 files, 113 tests passed** (latest run after CDN changes).
- `npm run build`: **passed**, including strict TypeScript and all Next routes.
- Backend: **106 tests passed** using the command below.
- `git diff --check`: passed; only existing LF→CRLF warnings were printed.
- Production project HTML: HTTP 200 in 289 ms locally.
- Initial HTML-referenced JS/CSS: 12 files, 979,390 bytes raw / 265,231 bytes gzip.
- All generated `.next/static/chunks`: 211 files / 9,507,838 bytes raw. The two largest
  chunks are 1,884,497 and 1,383,531 bytes raw. Measure actual browser transfer/heap before cutover;
  the total chunk directory is not the same as route-loaded bytes.
- Local legacy asset dependency: 411 files / 963,040,664 bytes in `frontend/public/assets` plus
  118 files / 263,973,003 bytes in `frontend/public/textures` (117 are image objects; the other
  file is a README). These must not be copied into the production Next image. All 180 catalog
  models and all 117 image textures are currently verified on R2.

Backend test command on managed Windows:

```powershell
cd backend
New-Item -ItemType Directory -Force .test-tmp | Out-Null
.\.venv\Scripts\python.exe -m pytest tests -q -p no:cacheprovider --basetemp .\.test-tmp\run
```

## Cutover verdict

**Do not replace the live `deepseek` deployment yet.** The local deployment path is proven, but the
candidate has not passed production auth/database, legal/provider, real-apartment, privacy,
full-loop commerce, device-performance, staging-pilot, or rollback gates. Follow `DEPLOY.md`.

## Exact remaining implementation sequence

Complete these in order. Do not skip to DNS or delete the legacy deployment.

### 1. Finish proving the Pascal web deployment (implementation complete; Docker/staging proof open)

Files:

- `pascal-experiment/next.config.ts`
- `pascal-experiment/lib/wright-api.ts`
- `pascal-experiment/app/assets/[...path]/route.ts`
- `pascal-experiment/app/textures/[...path]/route.ts`
- new `pascal-experiment/Dockerfile`
- new `pascal-experiment/.env.example`
- `render.yaml`

Implementation:

1. **Done:** standalone Next output, public asset/texture base variables, direct CDN URL mapping,
   production route redirects, local filesystem fallback, `/health`, `.env.example`, and a
   Render `wright-web` Docker service are implemented.
2. Run `npm run build` now. Then run the standalone server and verify `/health`, Home, and the
   saved project route. Confirm browser network requests for models/textures go directly to R2
   when the public CDN variables are set.
3. Add route-level unit coverage for non-local redirect, missing-CDN 503, localhost file fallback,
   and encoded/nested paths. Do not weaken the localhost-only fallback.
4. Build a multi-stage Node Docker image from `pascal-experiment/` using `npm ci`, `npm run build`,
   and the standalone output. Run as a non-root user on `$PORT`.
5. **Done:** Render uses the Dockerfile only. `NEXT_PUBLIC_*` and `WRIGHT_API_ORIGIN` are explicit
   build inputs; R2 remains available at runtime to the server-side fallback routes.
6. Replace the stale top-of-file `render.yaml` comment that still mentions Cloudflare Pages, then
   validate the blueprint syntax before any deploy.

Exit gate:

- The Docker image builds from a clean checkout without `frontend/public` copied into it.
- Home and one saved project load through the container.
- Ten representative GLBs and all referenced PBR maps return 200 with correct content types,
  immutable cache headers, and CORS from the real CDN.
- No generated chunk, GLB, texture, or secret is committed accidentally.

Progress 2026-09-14 (`pascal-deploy-proof`, commands run from repo root unless stated):

- `npm run build` (from `pascal-experiment/`): passed twice. Final build baked
  `NEXT_PUBLIC_ASSET_BASE_URL` + `NEXT_PUBLIC_TEXTURE_BASE_URL` =
  `https://pub-6a5ec0626cef487fb5c92d8b78813df3.r2.dev`.
- `verify_r2_assets.py`: `checked 180 catalog models and 117 textures`, all present
  with expected media type.
- New `pascal-experiment/lib/asset-routes.test.ts` (14 tests): non-local 307 redirect,
  missing-CDN 503, localhost file fallback (200 + content type), 127.0.0.1 treated as
  local, missing-file 404, traversal 400, encoded/nested-path redirect, and proof
  non-local hosts never get filesystem serves. Full suite now **29 files / 127 tests**,
  `npm run typecheck` clean, `git diff --check` clean (only pre-existing LF→CRLF warnings).
- New `pascal-experiment/Dockerfile` (multi-stage node:22-alpine, `npm ci` → build →
  standalone, non-root `nextjs` user, `$PORT`, build-context `pascal-experiment/` so
  `../frontend/public` can never be copied in) plus `.dockerignore`. Render decision:
  `render.yaml` `wright-web` switched from native Node to `runtime: docker`
  (`dockerfilePath: ./pascal-experiment/Dockerfile`, `dockerContext: ./pascal-experiment`);
  Render translates Docker env vars to build args, so `NEXT_PUBLIC_*` embed at build time.
  Stale Cloudflare-Pages comment replaced. Blueprint parses (`wright-web`, `wright-api`).
- Standalone boot proof (same `server.js` + static + public the image runs, PORT 3100):
  `/health` 200 `{"status":"ok","service":"wright-web"}`; `/`, `/projects/new`,
  `/projects/test123` all 200; cold restart re-verified `/health` + `/` 200.
  Note: localhost `/assets|/textures` return 404 under standalone because `server.js`
  chdirs to `.next/standalone`, so the dev-only filesystem fallback root does not resolve
  there — expected in-container behavior (tree must not ship); unit tests prove the
  fallback logic with `next start` cwd.
- R2 spot checks: 10 catalog GLBs from `backend/data/assets.json` + 5 laminate PBR maps
  = 15/15 HTTP 200; `model/gltf-binary` / `image/jpeg`; `public, max-age=31536000,
  immutable`; CORS `*`. (Guessed non-catalog local extras like
  `assets/aldea_3_seater_sofa.glb` 404 on R2 as expected — not in the catalog manifest.)
- NOT done: full `docker build` — deps stage (`npm ci`, 275 packages) succeeded, then the
  Docker Desktop daemon on this Windows box became unresponsive (500 on `_ping`, `docker
  ps` hangs) and C: filled to 0.13 GB free; `npm cache verify` reclaimed ~1.8 GB.
  Retry `docker build -f Dockerfile -t wright-web:verify .` from `pascal-experiment/`
  once the daemon is healthy, then run the container and repeat the boot checks against it.
- NOT done: production-browser pass (zero console errors, direct-R2 network sweep, heap) —
  no browser automation in this session.

Progress 2026-09-14, session 2 (`pascal-deploy-proof`, UNCOMMITTED — commit before step 2):

- Step 2 (code only): new `backend/tests/test_auth_production.py` (8 tests, local RSA
  keypair + stub JWKS, no secrets): missing/malformed/expired/wrong-audience/
  wrong-key/no-email tokens → 401, X-Dev-User alone → 401 in production, valid token →
  200 with one `supabase`-bound user row. Backend suite: **122 passed**.
  Still needs Omar: staging Supabase project, `DATABASE_URL`/pooler, `alembic upgrade
  head`, two real browser accounts for IDOR, magic-link/Google callbacks, DB backup/restore.
- Step 3 (technical core): new `scripts/build_asset_manifest.py` → checked-in
  `backend/data/asset-manifest.json` (180 models + 117 textures: URL, bytes, SHA-256,
  MIME, immutable cache, image dimensions, catalog source passthrough; 305.5 MB streamed,
  0 errors). `verify_r2_assets.py` now also checks size/nonzero/immutable-cache against
  the manifest by default and `--sha` re-hashes all 297 objects — full `--sha` run passes.
  Still needs Omar: legal/provenance sign-off per shipped product/material +
  placement-readiness tiers (texture provenance is null in the manifest until then).
- Step 5 (slice): `assessProtectedChange` is now enforced pre-dispatch in
  `dispatchTools` (AI path, reused by manual sidebar path) via `protectionRefusal` +
  `collectProtections` in `wright-tools.ts`; refusals name the exact node/decision and
  mutate nothing; an AI cannot release Keep and delete the item in the same turn. Explicit
  customer release remains allowed. `apply_style_profile` and surface changes are refused once an
  approved direction exists. Direction check lives in tiny
  `lib/direction-status.ts` so the 10 KB editorial tables stay out of the client bundle.
  New `lib/tool-protection.test.ts` (7 tests). Frontend suite: **31 files / 142 tests**,
  typecheck clean. Still open: isolated-graph dispatch refactor, proposal review UI
  (schema `ProjectProposal` exists), manual `setScene`/`saveProject` bypasses, three
  apartment fixtures + scoring.
- Step 6: new `lib/commerce-operations.ts` + 8 tests — substitution request/decide/apply,
  quote request/receive/accept/reject/expire, order place + `draft→…→delivered` transitions,
  contractor assignment, issue raise/review/resolve/accept-as-is, change-order
  create/decide, milestone evidence + pass/fail/waive, handover-for-review with
  exceptions. Every op names actor + base revisions through `ProjectTransaction`; illegal
  flows throw; approval-required paths fail preview with `DECISION_EVIDENCE_MISSING`.
- Step 7: SSRF `safe_get` had the guards but lacked tests for the rest — added oversized
  body, MIME/final-URL, too-many-redirects, IP-pinning-with-Host-preserved, and
  redirect-rebinding refusal (backend suite covers all). Share links: added token
  uniqueness/unguessability, revoked≡unknown indistinguishability, project-leak test.
  Missing by design (needs a migration + product call, not snuck in): **share-link expiry
  does not exist** — decide retention/TTL with Omar before staging.
- Step 8: new `pascal-experiment/scripts/perf-budget.mjs` (transfer budgets, no browser)
  + `perf-smoke.playwright.mjs` (browser gates, needs Playwright + real browser — NOT run
  here). First measured run on the standalone server: project route 12 code files,
  979,390 B raw (== baseline) / 265,675 B gzip = **+444 B (+0.17%) over the 265,231
  baseline — reviewed, attributed to the protection-gate wiring, accepted**. Home route
  +3.1 KB gzip (~1%, chunk reshuffle, accepted). Baseline number unchanged; this paragraph
  is the explicit review. Also found: standalone serves `/_next/static` only after copying
  `.next/static` into `.next/standalone/.next/` (Dockerfile already does this; local boots
  must repeat it).
- Step 1 leftover still blocked on infra: Docker Desktop daemon unresponsive again
  (`docker ps` hangs); deps stage already proven. C: disk was 0.13 GB free, `npm cache
  verify` reclaimed ~1.8 GB — watch disk before the next build.
- Blocked on Omar (no code can proceed): consented Cairo apartment + measurements (step 4),
  staging secrets + accounts (step 2), legal/provenance + share TTL (steps 3/7), browser
  runs (steps 1/8), paid smoke approvals + pilot + DNS (step 9).

### 2. Prove production auth and database isolation

Files:

- `pascal-experiment/components/auth-provider.tsx`
- `pascal-experiment/components/auth-gate.tsx`
- `pascal-experiment/lib/supabase.ts`
- `backend/auth.py`
- `backend/routes/projects.py`
- `backend/tests/test_projects.py`
- new production-auth integration test under `backend/tests/`

Implementation:

1. Provision the staging Supabase project. Set `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, backend `SUPABASE_URL`, and the pooled `DATABASE_URL`.
2. From `backend/`, run `alembic upgrade head` against staging. Confirm the head includes initial
   schema, jobs, share links, and analytics migrations.
3. Add a JWT integration test using a local test JWKS or injected verifier. Test missing token,
   expired token, wrong audience, malformed token, and valid token. Never weaken
   `APP_ENV=production` to accept `X-Dev-User`.
4. In two real staging browser accounts, create one project each. Prove list/get/update/delete of
   the other account returns 404 and does not alter either revision.
5. Verify magic-link and Google callbacks for the staging origin, sign-out, expired-session
   recovery, and direct navigation to `/projects/<id>`.

Exit gate:

- Production mode rejects anonymous project API calls with 401.
- Cross-account access is impossible through UI and direct HTTP calls.
- A project survives close/reopen in a second browser with graph/domain revisions unchanged.
- Backup and restore of the staging Postgres database has been performed once.

### 3. Complete the production asset manifest and browser proof

Files:

- `backend/data/assets.json`
- `backend/data/asset-credits.md`
- `pascal-experiment/lib/wright-api.ts`
- `pascal-experiment/lib/wright-material-library.ts`
- asset validation script under `frontend/scripts/` or a new `pascal-experiment/scripts/`

Implementation:

1. Inventory every catalog GLB and texture referenced by the current JSON and Wright material
   registry. Produce a deterministic manifest containing URL, byte size, SHA-256, MIME type,
   dimensions, rights/provenance, and placement-readiness tier.
2. **Current public coverage is done:** `scripts/verify_r2_assets.py` verifies existence and MIME
   for all 180 catalog GLBs and 117 image textures. Extend it (or add a manifest builder) to verify
   byte size, nonzero length, immutable cache headers, and SHA-256 against a checked-in manifest.
3. **Runtime URL routing is implemented.** Run a production-browser sweep with local proxy routes
   disabled. Zero broken images/models is the gate.
4. Set long immutable caching on content-addressed files. Keep mutable catalog JSON short-lived and
   versioned.

Exit gate:

- The deployed web image does not contain the 1.23 GB local asset/texture tree.
- Every asset required by the supported apartment fixture loads directly from R2/CDN.
- The legal/provenance manifest is complete for every shipped product and material.

### 4. Finish Phase 1 with one real apartment intake

Current support is honest but narrow: manual rectangular rooms plus door/window correction. It is
not a calibrated floor-plan import or production Capture flow.

Implementation:

1. Select one real Cairo apartment and store a consented, non-sensitive measured fixture outside
   public assets.
2. Import or enter its rooms/openings, correct one measurement, preserve stable IDs, close/reopen,
   export, migrate from v2, and rollback one saved revision.
3. Record uncertainty on measurements Wright cannot safely infer; require explicit confirmation or
   expert routing before downstream approval.
4. Add this as a fixture-driven integration test, plus an authenticated staging browser run.

Exit gate: the same apartment survives intake → correction → mixed edits → reload → export → restore
with no ID churn or silent geometry/product loss.

### 5. Finish Phase 2/3: Ask → Propose → Apply on governed transactions

Files:

- `pascal-experiment/components/chat-panel.tsx`
- `pascal-experiment/lib/wright-tools.ts`
- `pascal-experiment/lib/project-transaction.ts`
- `pascal-experiment/lib/protected-decisions.ts`
- `pascal-experiment/lib/wright-api.ts`
- proposal UI component under `pascal-experiment/components/`

Implementation:

1. **Ask** may inspect the scene and ask questions but cannot mutate.
2. **Propose** executes tools against an isolated graph copy, creates a
   `ProjectProposal`, and displays affected rooms/nodes, exact product identities, bill delta,
   uncertainty, and protected-decision conflicts. Do not mutate the live Pascal store.
3. **Apply** calls `previewProjectTransaction`, then `saveProjectTransaction` with the proposed graph.
   Apply the new graph to Pascal only after validation succeeds. The whole proposal is one undoable
   checkpoint with a stored inverse.
4. Enforce `protected-decisions.ts` and Keep constraints before graph mutation in both manual and AI
   paths. A blocked proposal must explain the exact decision/node.
5. Add reject, edit-before-apply, undo, redo, concurrent-revision conflict, and reload tests.
6. Create three fixed apartment fixtures and score catalog truth, geometry validity, reversibility,
   protected decisions, and expert preference. Zero invented SKU/price facts is non-negotiable.

Exit gate: three fixtures reach coherent reviewable proposals with one atomic Apply, valid geometry,
no protected-choice violations, and no invented catalog facts.

### 6. Complete commerce and build-domain writes

Existing modules provide the schema and first happy path. Add live operations for:

- substitution request/approval/rejection;
- supplier quote creation, expiry, and acceptance;
- order state transitions;
- contractor assignment;
- issue and change-order creation/approval;
- milestone evidence rejection/rework;
- punch-list and handover exceptions.

Every operation must use `ProjectTransaction`, name the actor and base revisions, append an audit
event, expose validation errors, and invalidate dependent records after graph changes. Add direct
tests beside each builder and one full integration flow from binding through accepted handover.

Exit gate: one staging project reaches issue-for-quote with at least 85% of spend exact/current or
quoted, then completes one traced work package without a silent revision mismatch.

### 7. Close security, privacy, and operations gates

1. Test SSRF protections for reference fetches against loopback, private IP ranges, redirects,
   DNS rebinding, oversized bodies, and invalid MIME types.
2. Make customer uploads and generated artifacts private by default; serve time-limited signed URLs.
3. Add deletion that removes database records and owned objects, with an auditable completion state.
4. Verify share-token entropy, revocation, expiry, least-data rendering, and enumeration resistance.
5. Add structured logs/metrics for auth failures, revision conflicts, save failures, provider
   latency/cost, asset failures, job failures, and manual interventions. Do not log private prompts,
   tokens, room images, or project documents by default.
6. Complete the exact Pascal source/package/license/copied-code/provider-rights audit. Production is
   blocked until the reviewed commit and redistribution/hosted-provider terms are recorded.

### 8. Establish and enforce performance budgets

Add `pascal-experiment/scripts/perf-budget.mjs` and a browser smoke using Playwright. Measure the
project route on production builds, not the dev server.

Required checks:

- exactly one `<canvas>` after boot and after ten tab switches;
- no new WebGL context or material/texture duplication across those switches;
- initial HTML-referenced JS/CSS gzip does not regress above the current 265,231-byte baseline
  without an explicit review;
- Pascal/editor loaded gzip is measured and kept below an explicit 1.6 MiB temporary ceiling;
- desktop cold first-interactive ≤ 5 s and warm first-interactive ≤ 3 s on the agreed target laptop;
- ten tab switches grow JS heap by < 25 MB after forced GC in the test environment;
- input/camera interaction remains responsive during autosave and lazy stage loading;
- zero console errors, failed chunks, or broken assets.

Record median and worst of three cold and three warm runs. Do not optimize from `.next` directory
totals alone; use browser transfer and heap measurements.

### 9. Staging, pilot, and reversible cutover

1. Deploy backend and Pascal web app to staging with production auth, database, R2, quotas, and
   provider keys. Keep paid smoke runs to the approved minimum.
2. Run the full acceptance matrix: two-account IDOR, real apartment restore, mixed edit fixture,
   Ask/Propose/Apply, catalog/bill/drawings, one render with explicit approval, share link, backup,
   provider failure, and rollback.
3. Put the Pascal app on a separate preview hostname. Do not point the live hostname at it yet.
4. Run at least two invited projects for seven days without developer database repair. Record
   save failures, intervention minutes, provider cost, and asset failures.
5. Take a database backup and record the currently deployed DeepSeek commit/image.
6. Switch traffic using a reversible host/DNS setting. Keep the old deployment intact and private.
7. Monitor errors, auth, save conflicts, provider spend, and WebGL failures. Roll back immediately
   on data loss, cross-account exposure, repeated project-open failure, or unbounded paid usage.
8. Only after the observation window passes, archive the legacy editor in a separate cleanup commit.
   Do not delete the `deepseek` branch.

## Environment contract

Backend production variables:

```text
APP_ENV=production
LLM_PROVIDER=openrouter
ALLOWED_ORIGINS=https://<pascal-web-host>
DATABASE_URL=<supabase-pooler-url>
SUPABASE_URL=<supabase-project-url>
OPENROUTER_API_KEY=<secret>
FAL_KEY=<secret>
GEMINI_API_KEY=<secret>
R2_BUCKET=<name>
R2_ENDPOINT=<url>
R2_ACCESS_KEY_ID=<secret>
R2_SECRET_ACCESS_KEY=<secret>
R2_PUBLIC_BASE_URL=<public-or-signed-delivery-base>
```

Pascal web variables:

```text
WRIGHT_API_ORIGIN=https://<wright-api-host>
NEXT_PUBLIC_SUPABASE_URL=<supabase-project-url>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable-key>
NEXT_PUBLIC_OPENROUTER_MODEL=openai/gpt-5.6-luna
NEXT_PUBLIC_ASSET_BASE_URL=https://<asset-cdn>
NEXT_PUBLIC_TEXTURE_BASE_URL=https://<texture-cdn>
```

## Local verification commands

```powershell
# Backend
cd C:\Users\omarl\OneDrive\Desktop\wright\backend
$env:DATABASE_URL='sqlite:///C:/Users/omarl/OneDrive/Desktop/wright/backend/wright-pascal-verify.db'
$env:APP_ENV='development'
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000

# Pascal production candidate
cd C:\Users\omarl\OneDrive\Desktop\wright\pascal-experiment
npm test
npm run build
npm start
```

Open `http://127.0.0.1:5190`. Use a hard reload before judging WebGL changes. Do not click
Print/PDF during automated browser verification because the native dialog blocks the session.

## First action for the next model

Use `DEPLOY.md` as the single cutover checklist. First make the candidate commit self-contained and
push it, then repair/restart Docker Desktop and run both exact image builds. The next meaningful
gate is a Pascal preview deployment wired to production Supabase/R2 and two real test accounts—not
more localhost feature work. Do not move the live hostname until the staging matrix and pilot pass.

Do not deploy, purchase, call paid providers, rewrite the old DeepSeek shell, restore Project Path,
or discard unrelated dirty files without Omar's explicit approval.
