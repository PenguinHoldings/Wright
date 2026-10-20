# Deploying the app version (branch `app`)

The code is ready: checks green, the phone walk passes on the production build, production
dependencies audit clean. What is left needs the owner's accounts or decisions.

## 1. Before the first deploy (owner)

| What | Where | Why |
|---|---|---|
| **`NEXT_PUBLIC_TEXTURE_BASE_URL`** = your `R2_PUBLIC_BASE_URL` | wright-web | **Required.** Textures, art and backplates are on R2 only (uploaded 2026-10-20 with `python -m scripts.upload_assets`); without it the 3D has no textures. Re-run the script after adding any. |
| **R2 storage** (`R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BASE_URL`) | wright-api | **Required.** A shared room's picture is stored there. Without it (and without `FAL_KEY`) sharing fails in production. |
| `OPENROUTER_API_KEY` | wright-api | The real designer (~$0.33 a room). Without it every room is the plain stand-in ("your designer couldn't be reached"). |
| `DESIGNER_BUDGET_USD_PER_DAY` | wright-api | The most the designer spends a day across everyone (blueprint: $10). Past it, visitors get the stand-in. |
| `REVIEWER_EMAILS` | wright-api | Your sign-in email: who may read leads (`GET /api/leads`). |
| `NEXT_PUBLIC_CONTACT_EMAIL` | wright-web | Shown on /privacy for removal requests. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL` | both | Sign-in (already set on the live services). |
| Read **/privacy** | — | Written from what the code stores; check it says what you want before launch. |

## 2. Deploy

1. Push `app` (nothing deploys from it until step 2).
2. Point both Render services at `app` (the blueprint in `render.yaml` says `branch: app`), or
   apply the blueprint. This replaces the live web version that follows `rework`.
3. The API migrates its database on start (`python -m scripts.migrate`): two new revisions,
   `f3b7d2c91a05` (share links carry the design) and `a8c4e6f0b2d9` (leads). Both are additive.
4. Check: open the site on a phone, swipe six rooms, wait for the reception, Share, open the link
   in another browser, send a test lead, then `python -m scripts.leads` (with the production
   `DATABASE_URL`) to see it.

## 3. Worth doing soon

- **Render's free plan sleeps** after idle: the first visitor after a quiet spell waits ~30–60 s.
  The API on a paid instance avoids that for a TikTok spike.
- **Generated furniture models** (`backend/data/generated-web`, 55 MB) are not in git, so the
  deployed API shows those products as plain shapes. Upload them to R2 to show them.
- **Give R2 a custom domain.** The `r2.dev` address is rate-limited by Cloudflare and not meant for production traffic; set the domain as both `R2_PUBLIC_BASE_URL` and `NEXT_PUBLIC_TEXTURE_BASE_URL`.
- **Payments** are not built: "unlock" and the designer pass still record intent only.
- Python dependencies: checked against OSV on 2026-10-20 (PyJWT, python-multipart and Pillow raised to fixed versions); re-check before each deploy.

## What the app version changed

- Swipe six rooms → the designer starts on the reception (no interview, rounds, brief, concepts
  or budget step). `app/lib/quick-start.ts`.
- A guest's first room (and three changes to it) need no sign-in; then sign in. `FREE_GUEST_*`.
- **Share this room**: the 3D frame as a picture plus a short link (`/s/<token>`, a year) that
  opens as the picture, "Walk around it in 3D" and "Design my apartment". `app/lib/share-room.ts`.
- **Make it real**: name, phone, area, what and when → `leads`; read with `scripts/leads.py`.
- Security: the paid `/api/render`, uploads, page fetches and shares are metered per visitor;
  uploads accept real JPEG/PNG/WebP only; share pictures must be on our storage; security headers
  on every page; Next.js 16.3.0 → 16.4.2 (critical advisories); account deletion removes leads.
- Phone walk: `node e2e/app-walk.mjs <outDir> http://localhost:3000 chromium` (API:
  `wright-api-standin`, which blanks every paid key and storage). The older e2e suites
  (`taste.mjs`, `flow.mjs`, …) follow the web flow on `rework` and are not expected to pass here.
