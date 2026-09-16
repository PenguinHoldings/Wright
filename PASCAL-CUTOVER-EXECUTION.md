# Pascal cutover execution plan

**Branch:** `pascal-deploy-proof`
**Starting commit:** `5dbc675`
**Goal:** make Pascal the production Wright client, prove it against production-like services, then
move the live hostname off the DeepSeek deployment without losing the rollback path.

This file is the active execution ledger. `DEPLOY.md` remains the operator runbook. A step is not
done because code exists; it is done only when its command/evidence and expected result pass.

## Required final behaviour

After cutover, a customer must be able to sign in, open an owned apartment, edit one canonical
Pascal graph manually or through governed Wright proposals, save and cold-reload it, inspect exact
catalog/bill/drawing/build records tied to the same revision, share only intended data, and recover
from provider or save failures without duplicate spend or lost work. The public asset path must use
R2. The legacy DeepSeek deployment must stay available for immediate routing rollback.

## Execution order

### E0 — preserve and reproduce the candidate

- [x] Package deployment-critical Pascal/backend work in commit `5dbc675`.
- [x] Preserve unrelated dirty research, rejected Project Path, artifacts, and scratch scripts.
- [ ] Push with `git push -u origin pascal-deploy-proof`. The prepared push to
  `https://github.com/PenguinHoldings/Wright.git` is blocked pending explicit approval to export
  this committed repository content to that GitHub destination.
- [ ] From a clean checkout, run Pascal tests/typecheck/build and backend tests.
- [ ] Build both Docker images. The web image must contain standalone Next output and must not contain
  `frontend/public/assets` or a baked localhost API origin.

Expected: another machine can build exactly the committed candidate without untracked files.

### E1 — finish governed Ask → Propose → Apply

- [x] Ask can inspect but cannot dispatch mutations.
- [x] Propose executes the complete tool batch against an isolated graph/document copy.
- [x] Proposal UI shows affected rooms/nodes, exact product identities, bill delta, uncertainty,
  protected-decision conflicts, and validation failures.
- [x] Reject changes nothing. Apply previews and saves one `ProjectTransaction`; only a successful
  save updates the live Pascal graph. The transaction has one inverse for Undo.
- [x] Concurrent graph/domain revision changes refuse Apply and retain the proposal for re-review.
- [x] AI cannot silently release Keep, direction, or surface protections. Explicit customer approval
  remains possible and auditable.
- [x] Add fixed tests for ask/read-only, propose/non-mutation, reject, apply, conflict, undo/redo,
  protected choices, and reload.

Expected: every AI change is inspectable before it changes the apartment and is atomic afterward.

### E2 — close privacy and sharing gaps

- [x] Add share-link expiry with a migration, explicit TTL, backend enforcement, and indistinguishable
  expired/revoked/unknown responses.
- [x] Verify share output is least-data and cannot expose another project through token substitution.
- [ ] Store customer uploads and generated private artifacts outside the public catalog prefix and
  return expiring signed URLs.
- [x] Implement application project/account deletion across owned database rows with an auditable
  result. Supabase Auth identity deletion and registered private-object deletion remain operator/API work.
- [x] Test loopback/private-IP redirects, rebinding, MIME/size limits, token entropy, expiry,
  revocation, signed-URL expiry, cross-account access, and deletion.

Expected: possession of a stale or unrelated URL/token cannot expose private project data.

### E3 — automate release proof

- [x] Provide one command that runs Pascal tests, typecheck, production build, backend tests, Render
  Blueprint validation, R2 manifest audit, and optional Docker builds.
- [x] Fail on a baked localhost origin, missing standalone files, public asset-tree inclusion,
  missing/wrong-MIME R2 objects, test failure, or invalid Blueprint contract.
- [x] Produce a timestamped machine-readable summary without secrets.
- [x] Run it from the current branch and attach the output to this ledger.

Expected: local release readiness is one reproducible command with a nonzero failure exit.

### E4 — production-backed preview

- [ ] Push the branch and create/update the Render Blueprint from `render.yaml`.
- [ ] Confirm paid Starter billing before syncing the two services.
- [ ] Enter every `sync: false` value listed in `DEPLOY.md`; rebuild web after any build-input change.
- [ ] Take a Supabase backup, run `alembic upgrade head`, confirm `c7f3a6d1e20b`, and configure preview
  plus live Auth redirects.
- [ ] Deploy API and require `/api/health=200`; deploy web and require `/health=200`.
- [ ] Attach a preview hostname only. Through it, prove home, new project, owned project, API proxy,
  catalog, representative GLB/texture, MIME, cache, and CORS.

Expected: the exact candidate runs behind HTTPS against production services without live traffic.

### E5 — acceptance and pilot

- [ ] Two-account IDOR matrix passes with real accounts.
- [ ] A real apartment survives manual + AI edits, save, sign-out, three cold reloads, and restore
  with stable IDs, geometry, products, materials, openings, annotations, Keep, and revisions.
- [ ] One governed design-to-delivery flow reaches binding, issue, quote/order, milestone evidence,
  issue/change order, and handover with one revision chain and no invented catalog facts.
- [ ] Provider timeout/failure, save conflict, database failure, asset failure, and job retry remain
  safe and idempotent. Paid provider smoke requires an estimated cost and Omar's explicit approval.
- [ ] On the target laptop: one canvas after ten switches, zero console errors, cold interactive
  <=5 s, warm <=3 s, ten-switch heap growth <25 MB, and reviewed bundle deltas.
- [ ] Complete license/provider-rights review, production quotas/spend caps, alerting, log redaction,
  backup restore drill, and rollback rehearsal.
- [ ] Run two invited projects for seven days without manual database repair; record interventions,
  failures, latency, assets, and provider spend.

Expected: the preview proves customer safety and operational recoverability, not merely UI parity.

### E6 — reversible traffic cutover

- [ ] Record the DeepSeek commit/image, environment, hostname settings, and direct rollback URL.
- [ ] Take a fresh database backup and freeze unrelated deploys.
- [ ] Add/verify the live domain and TLS on Pascal; update Auth/CORS and rebuild if required.
- [ ] Move routing/DNS to Pascal while keeping DeepSeek intact.
- [ ] Smoke sign-in, project open/save/reload, asset, bill, share/revoke, and both health endpoints.
- [ ] Monitor auth, IDOR denials, saves/conflicts, project opens, WebGL/assets, jobs, latency, and spend.

Expected: users reach Pascal; the operator can route them back to the recorded DeepSeek deployment
without rebuilding either system.

## Immediate rollback triggers

Route back to DeepSeek for data loss, cross-account exposure, repeated project-open/save failure,
unbounded paid usage, customer-visible invented catalog facts, broken core assets, or sustained
critical errors. Stop Pascal writes, preserve logs/image/database state, and restore the database
only for a confirmed migration/data incident after the restore procedure is verified.

## Execution record

| Gate | State | Evidence |
| --- | --- | --- |
| E0 committed candidate | passed | `5dbc675` |
| E0 execution implementation | passed locally | committed on `pascal-deploy-proof`; GitHub push awaits explicit destination approval |
| Pascal tests/typecheck/build | passed locally | 32 files / 153 tests; typecheck; production build |
| Governed Ask/Propose/Apply | passed locally | isolated proposal, save-before-live-apply, stale/reject/undo/redo/reload tests |
| Backend tests | passed locally | 132 tests |
| Share/account privacy | partial pass | expiry, least-data, audit deletion, private R2 seam; ownership registry wiring remains |
| Standalone HTTP/proxy | passed locally | home/project/health/catalog/projects returned 200 |
| Browser shell | passed locally | zero console errors; one canvas after ten switches |
| R2 public inventory | passed | 180 models + 117 textures, MIME/manifest/cache checks |
| Literal Docker builds | blocked | Docker CLI is unavailable on this host |
| E1 governed proposal | passed locally | 7 proposal-flow tests plus full Pascal suite |
| E2 privacy/sharing | partial pass | migration `c7f3a6d1e20b`; full backend suite; private-object route wiring remains |
| E3 release automation | passed without Docker | `artifacts/release-proof/e3-passed.json`; Docker gates intentionally skipped |
| E4 production preview | pending operator inputs | credentials, billing confirmation, Supabase/Render access |
| E5 staging/pilot | pending E1–E4 | real accounts, apartment, device, rights, observation window |
| E6 live cutover | pending E5 | live domain/DNS and rollback window |
