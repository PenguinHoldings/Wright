# Pascal production cutover runbook

This is the reversible procedure for replacing the legacy `deepseek` deployment with
`pascal-deploy-proof`. Never delete the old deployment or branch during cutover.

## Current decision

The Pascal image, proxy, CDN routes, browser shell, tests, and asset inventory are locally proven.
Do **not** move the live hostname until the production-backed staging gates below pass. Those gates
need real Supabase, provider, browser, and customer evidence and cannot be proved from source alone.

## Target

- `wright-web`: Render Docker service from `pascal-experiment/Dockerfile`.
- `wright-api`: Render Docker service from `backend/Dockerfile`.
- Supabase: production Postgres and Auth. Cloudflare R2: catalog assets and persisted artifacts.
- DeepSeek deployment: unchanged rollback target through the observation window.

`render.yaml` is the source of truth. Both Render services use Starter so production does not
inherit backend cold starts. Syncing it has a billing impact and needs operator approval.

## 1. Create the preview deployment

1. Commit the complete candidate and push it: `git push -u origin pascal-deploy-proof`.
2. Create/update a Render Blueprint from root `render.yaml` and verify both Docker contexts.
3. Enter every `sync: false` value in Render. New `sync: false` entries do not prompt on later
   Blueprint syncs, so compare the dashboard manually against the lists below.
4. Set backend variables:

   ```text
   APP_ENV=production
   LLM_PROVIDER=openrouter
   OPENROUTER_MODEL=<approved model id>
   ALLOWED_ORIGINS=https://<preview-host>,https://<live-host>
   DATABASE_URL=<Supabase pooler URL>
   SUPABASE_URL=https://<project-ref>.supabase.co
   OPENROUTER_API_KEY=<secret>
   FAL_KEY=<secret>
   GEMINI_API_KEY=<secret, only if used>
   R2_BUCKET=<bucket>
   R2_ENDPOINT=<S3 endpoint>
   R2_ACCESS_KEY_ID=<secret>
   R2_SECRET_ACCESS_KEY=<secret>
   R2_PUBLIC_BASE_URL=https://<asset-host>
   SHARE_LINK_TTL_SECONDS=604800
   PRIVATE_OBJECT_URL_TTL_SECONDS=900
   ```

5. Set web variables:

   ```text
   WRIGHT_API_ORIGIN=https://<wright-api-host>
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable anon key>
   NEXT_PUBLIC_OPENROUTER_MODEL=<approved client label>
   NEXT_PUBLIC_ASSET_BASE_URL=https://<asset-host>
   NEXT_PUBLIC_TEXTURE_BASE_URL=https://<asset-host>
   R2_PUBLIC_BASE_URL=https://<asset-host>
   ```

   `WRIGHT_API_ORIGIN` and `NEXT_PUBLIC_*` are build inputs: rebuild the image after changing one.
   Never put a private secret in a web build argument or `NEXT_PUBLIC_*` variable.

6. In Supabase Auth, set the intended live Site URL and add preview and live redirect URLs.
7. Take a database backup, then run `alembic upgrade head` against production and confirm head
   `c7f3a6d1e20b`.
8. Run `scripts/verify_r2_assets.py` against production R2. Require all 180 models and 117 textures,
   correct MIME/cache metadata, and CORS for `GET`/`HEAD` from preview and live origins.
9. Deploy API, require `/api/health` = 200; deploy web, require `/health` = 200. Attach only a
   separate preview hostname. Do not move live traffic.

## 2. Pass staging acceptance

Store evidence tied to the exact commit and images:

- Through the web origin, `/`, `/projects/new`, `/projects/<owned-id>`, `/api/health`, and
  `/api/catalog/assets` succeed; a GLB and texture load from R2 with correct MIME/CORS.
- Two-account IDOR: Alice cannot list, read, overwrite, or delete Bob's project.
- Real apartment: create, edit, save, sign out, cold reload, and restore with IDs, geometry,
  product, finish, opening, annotation, Keep, and revisions intact.
- Exactly one canvas after boot and ten tab switches; no console errors, failed chunks, broken
  assets, duplicate WebGL contexts, or material/texture multiplication.
- Ask is read-only; Propose does not mutate; Apply is one validated/reversible transaction;
  protected direction/surface and Keep choices cannot be silently changed.
- Catalog/bill never invent SKU, price, dimensions, or availability; unknown stays unknown.
- Drawings, one issue package, quote/order, milestone evidence, issue/change order, and handover
  remain revision-linked and auditable.
- Share expiry/revocation/least-data, private uploads, signed-URL expiry, and deletion are verified.
- Provider failure, revision conflict, save failure, asset failure, and job retry are safe and do
  not duplicate charges or lose edits.
- Record median/worst of three cold and warm project loads on the target laptop: cold <= 5 s,
  warm <= 3 s, ten-tab heap growth < 25 MB, and explicitly review bundle growth over baseline.
- Record Pascal/package rights, provider terms, quotas, spend caps, alerts, logs, and redaction.
  Any paid provider smoke needs Omar's approval and an estimated cost first.

Then run two invited projects for seven days without manual database repair. Track save failures,
intervention minutes, provider spend, asset failures, and user-blocking errors.

## 3. Cut over

1. Record the exact DeepSeek commit/image, host settings, and rollback URL; take a fresh database
   backup and freeze unrelated deploys.
2. Add and verify the live custom domain on `wright-web`, including TLS and DNS. Keep the Render
   subdomain available for direct health checks.
3. Update Supabase URLs and API `ALLOWED_ORIGINS` for the final host; rebuild web if an input changed.
4. Move the live hostname/DNS to Pascal. Keep DeepSeek intact.
5. Smoke sign-in, owned-project open/save/reload, catalog asset, bill, share/revoke, and health.
6. Monitor auth, cross-account denials, save conflicts, project-open failures, WebGL/assets, jobs,
   latency, and spend through the observation window.

## 4. Roll back

Immediately roll back for data loss, cross-account exposure, repeated open/save failure, unbounded
paid usage, invented catalog facts reaching a customer, or sustained critical errors.

1. Route the live hostname back to the recorded DeepSeek deployment.
2. Revert Auth URLs/CORS only if legacy requires it; leave Pascal preview available for diagnosis.
3. Stop new Pascal writes and preserve logs, failed project IDs, image, and database state.
4. Restore the database only for a migration/data incident after the restore is rehearsed; routing
   rollback does not roll back current service configuration or data.
5. Fix forward on `pascal-deploy-proof`, repeat staging, and schedule another cutover.

After the observation window, archive legacy in a separate cleanup change. Keep `deepseek`.

## Local release checks

The single release-proof command is the E3 gate. Run it from the repository root; it writes a
timestamped, secret-free JSON result under `artifacts/release-proof/` and exits nonzero for any
failed or blocked required gate:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\release-proof.ps1 -Docker
```

`-Docker` is explicit because it builds and inspects both production images. If Docker Desktop is
not installed, the command records `docker_cli_unavailable` as a blocked state and exits `2`.
Without `-Docker`, the Docker gates are recorded as `skipped/not_requested`. Dependency
installation is also opt-in (`-InstallDependencies`) so a running local Next process cannot lock
Windows native packages while the proof is mutating `node_modules`. The R2 audit includes SHA-256
comparison by default; use `-SkipR2Sha` only for a fast local check, never as staging evidence.

The equivalent package hook is `cd pascal-experiment; npm run release:proof -- -Docker`.

```powershell
cd pascal-experiment
npm ci
npm test
npm run typecheck
npm run build

cd ..\backend
.\.venv\Scripts\python.exe -m pytest tests -q -p no:cacheprovider --basetemp .\.test-tmp\release

cd ..
.\backend\.venv\Scripts\python.exe scripts\verify_r2_assets.py
```

Docker Desktop must also pass both image builds before staging:

```powershell
docker build -f pascal-experiment/Dockerfile -t wright-web:pascal `
  --build-arg WRIGHT_API_ORIGIN=https://<wright-api-host> `
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co `
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable-key> `
  --build-arg NEXT_PUBLIC_ASSET_BASE_URL=https://<asset-host> `
  --build-arg NEXT_PUBLIC_TEXTURE_BASE_URL=https://<asset-host> pascal-experiment
docker build -f backend/Dockerfile -t wright-api:pascal backend
```
