# Handoff — Wright v2

Latest session first. Read `CLAUDE.md`, then `REWORK.md`.

## ▶ Start here (next session)

- **Branch `app-clean`** (tracks `origin/app`; Render deploys `app` on push — **ask the owner before
  any push**). No paid spend. Goal file: `docs/goal-unit-page.md`; evidence in `docs/verification/unit-page/`.
- **The product is now the unit page** (owner, 2026-10-21, entry below): pick your compound and unit
  type → an honest, fully priced finishing plan for that exact apartment, room by room, every line a
  real product from an Egyptian store → "Get 3 quotes for my unit" (the lead). English and Arabic.
  The thesis: own the unit type (compounds repeat them), trust is the product, money from contractor
  leads, store referrals and workshop margin — no subscription.
- **Main path:** `/` → `/c` (picker) → `/c/<compound>` → `/c/<compound>/<unit>` → `/c/…/<room>` and
  `/c/…/list`. Code: `app/app/c/**`, `app/components/unit/**`, `app/lib/{i18n,units,lang-server}.ts`,
  `app/proxy.ts`; engine `engine/src/compounds/` (real units) and `engine/src/unit/` (the book).
- **Checks:** `npm run check` (stop the dev server first), `cd backend && python -m pytest tests -q
  --basetemp=<writable dir>`, the walk `node e2e/app-walk.mjs <dir> <url> chromium --phone` and
  `… webkit` against the production build, screenshots `node e2e/unit-shots.mjs <url> 390`.
- **Prices:** `backend/scripts/link_audit.py` re-reads every product link the unit pages show
  (`--new`; `--apply` writes IKEA's live prices into its snapshot); `npm run data` rebuilds. After a rebuild,
  `cd backend && python -m scripts.product_photos` puts WebP copies of new Shabana/Cleopatra photos on R2
  (those stores don't resize) and updates `app/lib/product-photos.json`. The full
  store refresh (`sourcing.refresh`) is not to be run without asking the owner. Hand-read rows live in
  `backend/data/prices/manual.json`.
- **Next:** put the unit pages in front of owners in one compound's residents' group (the owner's
  job); read `scripts/funnel.py --units --by unit`; add Sheikh Zayed units (Ivoire West, Terrace —
  `docs/verification/unit-page/compounds.md`); kitchens and baths are still out of the book.

## Start block from the `rework` branch (2026-10-03, superseded)

- **Branch:** `rework` — **local commits not pushed** (a push auto-deploys the live services; ask
  the owner first). **Plan:** `REWORK.md` v3.1 — **every step in §2 is built** (see §7 there).
- **Where it stands (2026-10-03):** the product is now **designer-led, room by room** — the owner
  decided the style compiler no longer makes the design (entry below). Slices 1–3 are built and
  checked in the browser: "Design this room" on an empty room, swapping a piece from a photo
  shortlist, and changing a room in words. Slices 1–2 are committed locally (`218bb67`, `b7b2160`);
  **slice 3 and the pricing work (entry below) are in the working tree, not committed** (checks
  green — the owner hadn't asked for a commit).
- **What is sold was decided (2026-10-03, REWORK.md §0):** free design up to an allowance → unlock the
  package once per apartment → an optional monthly designer pass → commission later. Payments are not
  built; the buttons record intent.
- **Owner's three pushes (2026-10-03):** (1) product vision — settled as above; (2) performance, towards
  deployment; (3) data gaps — kitchens and bathrooms are still hard-coded, no TVs. 2 and 3 are under way
  (entry "Performance and data" below): measure with `node e2e/perf.mjs --gpu --net 10`, fix the biggest
  number, measure again. **Next there:** the data bundled into the app's script (catalogue + open pool +
  tags: 314 kB of the 1.6 MB); KTX2 textures; hosting the web copies of the generated meshes
  (`backend/data/generated-web`, 55 MB, R2) before any deploy that shows them; a television and kitchen
  appliances as priced products (needs a price source); a bathtub point in the plumbing drawings.
- **Next, in this order** (the owner has seen this list and not reordered it):
  1. ~~Change a room in words~~ — built (entry below). Left over: a piece the designer adds or changes
     in a revision is the solver's nearest match for its words (no choose step, no photographs); and
     outside a designed room the composer is still the old look-based agent (`/api/designer`).
  2. **The 3D going blank for 20–30 s after a design or swap — not reproduced (2026-10-03).** With the
     page visible the scene stays `ready` through a design, a swap, a revision and an undo; new models
     appear in place. Pascal only reports not-ready on a full load (`sceneReadyKey`, i.e. a new plan).
     What does blank it: the tab or browser pane being hidden (no animation frames, so the first load
     never finishes — that is what the earlier session most likely saw), and the first load itself
     (~12 s in dev). Ask the owner whether he sees it on his screen before spending time here.
  3. **Look language is still on screen:** the header and bottom bar say "Sand & Linen · Super Lux ·
     Change"; the desktop aside says "alternatives in Sand & Linen". Replace with the designer's terms.
  4. **Bedrooms:** `designable` covers master and bedroom, and `fakeSpec` lays them, but the real
     designer has only been run on receptions.
  5. **The budget step** (`components/flow/BudgetPicker.tsx`) still prices the compiler's home.
  6. Package: shop pieces and made-to-measure pieces as separate lists (owner agreed).
- **Open with the owner:** kitchens and bathrooms through the designer or not (default: not yet);
  undesigned rooms shown empty (default: yes); a classic furniture source (he said "maybe, that's
  more data work"); Ariika rug prices are the smallest size's and must be fixed before a bill shows one.
- **To run the real designer locally, no spend:** start the API with `DEV_LLM=claude`
  (`CLAUDE_MODEL=sonnet`), i.e. the same command as `wright-api` in `.claude/launch.json` plus those two
  env vars — the local entry is `wright-api-designer`, but launch.json is not in git, so recreate it if
  missing. The plain `wright-api` (blank keys) gives the stand-in room in ~1 s, which is what to use
  for UI work. A real room takes about 3 minutes.
- **To try it:** a design needs `designer: true`. The real route is /start → taste → budget (sets it and
  opens on the empty reception). Shortcut in the browser console on any saved design:
  `d=JSON.parse(localStorage['wright.design.v1']); d.designer=true; d.rooms={}; localStorage['wright.design.v1']=JSON.stringify(d)`
  then load `/design` and open Reception.
- **Owner constraints:** no paid spend for now; English only (superseded 2026-10-21: English and Arabic);
  IKEA is the one added retailer; business model TBD (likely subscription + commission). Don't push
  or redeploy without asking. Stay out of the workshop-orders work (`/api/orders`, `app/app/buy`,
  `engine/src/buy.ts`). Ask before multi-GB downloads; check C: free space first.
- **Generated meshes** live outside the repo and OneDrive in `C:\Users\omarl\wright-3d` (venv, Hunyuan
  code, weights) and in `backend/data/generated` (git-ignored: 323 models incl. 47 photo rugs). Nothing
  is running on the GPU. They must be hosted (R2) before any deploy that uses them.
- **Live:** web https://wright-web.onrender.com (service `srv-das22f60tbcc73dh28v0`), API
  https://wright-api.onrender.com (`srv-da73tdvavr4c73armnn0`), both free plan, both
  auto-deploy on push to `rework`. The Render blueprint still tracks `deepseek` — point it at
  `rework` or detach it. Supabase redirect for `/design` is set.
- **Not in git:** `backend/.env` (owner's keys) and `app/.env.local`. Ask the owner.
  `.claude/launch.json` `wright-api` runs the API with SQLite and **blank paid keys** (the
  designer stand-in and capture fallbacks) — keep it that way for tests so nothing ever spends.
- **Checks:** `npm run check` and `cd backend && python -m pytest tests -q` before every commit
  (on Windows add `--basetemp=<writable dir>`). E2E: `npm run e2e` (10 suites) against the
  **production build** (`npm run build`, copy `.next/static` + `public` into
  `.next/standalone/app`, run `wright-app-prod`) with the API on :8000; on Windows set
  `CHROMIUM_PATH` to Playwright's `chromium-1234/chrome-win64/chrome.exe`.
- **Data / assets:** `npm run data`; `python -m sourcing.ikea_models`; `node scripts/posters.mjs`;
  `node scripts/seeds.mjs [id…] [--force]` (S3 images with GPT Image via the owner's Codex login,
  references in `docs/inspo/seeds`); `node scripts/shots.mjs <plan> <look> <rooms>` for visual
  checks of realism changes.
- **Tuning gates:** `engine/scripts/tune-looks.ts` (looks compile back to themselves, mean ≥ 0.72)
  and `engine/scripts/eval-learning.ts` (held-out prediction ≥ 75%, now 90%).
- **Windows gotchas:** files are CRLF in the working tree — string patches must normalise line
  endings (the Edit tool, or `patch.cjs`-style scripts); shell heredocs mangle `\n`/`\b` inside
  code. The Next dev server once crashed on memory; prefer the production build for e2e.

## 2026-10-21 — The unit page: the honest plan for finishing your exact apartment

- **Why (owner):** the A3 app "still feels like nothing someone would actually pay for": AI-looking
  images, inspiration → design felt like a gimmick, the drawing tool was the wrong way in. Owners'
  real pains are not knowing what to decide, fear of being cheated on price and time, and running
  between stores. Decided with the owner: real compounds and unit types, every decision priced with
  real products, Arabic, and a lead ("Get 3 quotes") as the test of demand.
- **What changed**
  - Real compounds: 7 compounds, 13 unit types (`engine/src/compounds/source.ts`), redrawn by hand
    from the plans on Nawy listings and developer sheets; research list and method in
    `docs/verification/unit-page/compounds.md`.
  - The unit book (`engine/src/unit/book.ts`): unit type × tier (Essential / Comfort / Premium) →
    every room's decisions — floor, skirting cut from the tile, paint, Jotun colour, feature wall,
    ceiling, lights, switches, AC, curtains, door, every piece of furniture, rug, art, plants — each
    a real product (store, link, price, date checked) with at least three alternatives. Only labour
    and installed gypsum are ranges, labelled with their basis. Kitchens and baths are left out and
    the page says so.
  - Pages (`app/app/c/**`): landing (real product photos with prices), picker, compound, unit (plan,
    tiers, total, per m², split by trade, room cards, sticky quotes bar), room (board, to-scale plan
    with fit notes, decisions, swap sheet), shopping list by store with the contractor scope, lead
    with a plan snapshot, share links (read-only, sender's language, OG image), sitemap.
  - Arabic: `app/lib/i18n.ts`, right to left, IBM Plex Sans Arabic (`next/font/local`), numbers
    isolated left to right. Glossary: `docs/verification/unit-page/arabic-glossary.md`.
  - Furnishing: pieces used from the front (bed, wardrobe, dresser, desk, sideboard) keep 60 cm clear
    (`engine/src/layout/auto.ts`); a bedroom that loses its wardrobe that way is laid out again
    wardrobe-first; desks under 1.1 m and dressers under 1.2 m are left out (no real product fits).
    Fit notes measure that clearance. Tested over every real unit and tier.
  - Prices: the link audit found IKEA up 10–250% on dozens of items since July and 16 no longer sold;
    IKEA rows now carry their own `checked` date and a page shows the oldest date of what it prices.
  - Measuring: events `landing_view`, `picker_view`, `compound_view`, `unit_view`, `tier_change`,
    `room_open`, `swap`, `list_open`, `share`, `share_open`, `lead_submit`, tagged with compound, unit
    and language; `scripts/funnel.py --units --by all|compound|unit|lang --since --until`; leads with
    `scripts/leads.py` (its plan link reopens the exact plan).
- **Moved off the main path:** the swipe deck, the AI designer rooms, the 3D viewers, `/start/draw`,
  the A3 screens (`components/app/**`) and the mock plans. They still build and open by URL; nothing
  on the unit pages links to them, and no AI image appears on the main path.
- **Adding a compound or unit type (data only, no code):**
  1. Find a listing with a readable floor plan (Nawy's search filtered to core and shell). Read it in
     a browser; don't save the image into git.
  2. In `engine/src/compounds/source.ts`, add the compound (names in English and Arabic, Western
     digits, developer, area, handover, sources) and the unit: rooms as rectangles in metres as they
     read on the drawing, y running down. Printed sizes go in `printed` (held within 10 cm); without
     them, scale from the drawing's proportions (bedrooms ≈ 3.5–3.8 m) and say so in a comment.
  3. Doors and windows come from `suggestOpenings`; use `drop` / `add` where the drawing differs.
  4. In `engine/`: `npx vitest run test/compounds.test.ts test/unit-book.test.ts` — it validates,
     holds printed sizes, net area 55–90% of BUA, compiles all tiers, checks prices and fit.
     `npx tsx scripts/unit-book.ts <compound> <unit>` prints the book. The pages and sitemap pick it up.
  5. Add it to `docs/verification/unit-page/compounds.md` with its source and method.
- **Adding or fixing an Arabic string:** add the key to both `UI.en` and `UI.ar` in `app/lib/i18n.ts`
  (same `{placeholders}`); an engine phrase (a line label, note or range basis) goes in `PHRASES`, a
  decision kind in `KINDS`, a room in `roomName`. `app/lib/i18n.test.ts` fails on a key in one language
  only, on Arabic-Indic digits, and on any phrase a real unit's book writes without Arabic. Use the
  glossary's words.
- **Price format (decided):** English `EGP 2,440,000`; Arabic `2,440,000 ج.م` — Western digits in both,
  as Egyptian stores, contracts and phones write them; the number is wrapped left to right inside
  Arabic text (`money()` and `t()` in `app/lib/i18n.ts`).

## 2026-10-20 (late) — Light 3D and the A3 design, live on `app`

- **Local branch is `app-clean`** (tracks `origin/app`; same files as the old local `app`, without
  textures, art or backplates in history). Render follows `app`: a push deploys. Textures, art and
  backplates live on R2 only (`backend/scripts/upload_assets.py`; `NEXT_PUBLIC_TEXTURE_BASE_URL`).
- **Light 3D** (`app/viewer/lite/`): plain three.js, one room, drawn on demand, brass-dot callouts that
  follow the camera. Phone profile (`node e2e/app-walk.mjs <dir> http://localhost:3000 chromium --phone`):
  tap to room 27 s → 5 s. The Pascal studio (`viewer/Stage.tsx`) remains for bake and the review desk.
- **A3 design** (owner's pick): full-bleed photo/3D over a paper panel, IBM Plex Mono plan labels, brass.
  Screens: `components/app/SwipeScreen.tsx`, `components/app/RoomScreen.tsx` (/design), share view,
  landing, apartment picker, lead sheet. The old configurator and folio sheets are unused on this path.
- **Designer photos:** a choose step refused by OpenRouter (400) is retried without photographs.
- **Gotchas:** stop the dev server before `npm run check` (engine timing tests); if a style is missing
  from a production build, `rm -rf app/.next` (Turbopack served a stale stylesheet once).

## 2026-10-20 — Branch `app`: Wright as a phone app that stops at the shared design

- **Why:** the owner's test of distribution before the full vision — a free app people share through
  TikTok and Instagram, paid for by an upgrade and by "make this real" leads. `rework` keeps the web
  version (all its work was committed there as `e0926e4`, local only). Nothing pushed.
- **Measured** (`node e2e/app-walk.mjs <dir> http://localhost:3000 chromium`, API `wright-api-standin`):
  a stranger takes **23 taps over 13 screens** before seeing a designed room (stand-in designer; the
  real one adds about 3 minutes, and production asks for sign-in on the first "Design this room").
- **Fixed:** share links dropped `designer`, so the friend saw the compiler's furnished home at a
  different total (EGP 2.67M against 2.27M). Test in `app/lib/share.test.ts`.
- **Then built (same day), all in `DEPLOY.md`:** swipe six rooms → the designer starts on the
  reception (9 taps from the landing page); a guest's first room before sign-in; Share this room
  (picture + 40-character link, a year); Make it real (leads, `scripts/leads.py`); the security pass
  (metering, upload checks, share pictures pinned to our storage, headers, Next 16.4.2); /privacy.
  Checks: engine 189, app 57, backend 180; the phone walk passes on the production build.
  **Engine timing tests fail when a dev server is running beside them** — stop it before `npm run check`.
- **Left:** the owner's keys and the branch switch (DEPLOY.md §1–2); WebKit (Safari) not yet run —
  Playwright needs its WebKit build downloaded; payments.

## 2026-10-05 (late) — One path: designer-led in every label (review step 1)

After a review of product, readiness and UI (the gaps are in this session's notes to the owner: two
products in one app, nothing deployed, no payments, no legal or error pages, thin package data):
- **Landing** (`app/page.tsx`): "Your own designer for the apartment you're finishing", three steps
  (apartment, taste, room by room); the pictures are examples and lead to `/start`, not to a look.
- **Unit step:** the "Pick a ready-made look" link is gone. `/start/look` still answers (old links;
  `e2e/flow.mjs` goes to it by URL) but nothing in the app leads there. **Still offered and not the
  designer's path:** "Start from a room you love" (`/start/reference`, part of the buy work) — owner to decide.
- **Budget step, for a taste design:** says the total includes an allowance for furniture the designer
  will choose, and no longer names a sofa. The figures themselves are still the compiler's home.
- **Configurator, in a designer-led home:** the side panel is "Your designer" with what to do; the
  composer opens with the total so far and only bill questions, and its placeholder follows the room
  ("Say what to change in this room…"); the bottom bar's "Change" is "Your taste"; an undesigned home
  says "furniture to come, room by room" instead of "2% priced from real products".
- "Redesign this room" asks once before replacing the room. The stand-in room's note is in the client's
  words. The kitchen chooser reads "L-shaped · U-shaped · One wall".
- **Not done from the review's UI list:** the taste flow's separate visual language, the crowded phone
  header and bottom bars, the bill-first desktop side panel, the designed-room camera, a tap-to-swap hint on phones.

## 2026-10-05 (night) — Performance as a descent: measure the loss, measure each term, step on the largest

**The loop.** Loss = seconds from pressing Build to the apartment shown, and to it whole
(`FLOW_WAIT=12000 node e2e/perf.mjs --gpu --net 10 --flow`, three runs). Each term's share is measured by
switching it off (`--knobs nofx,noshadow,notex,nodecor,noitems`, a test-only `?e2e=1&knobs=` switch in
`Stage`) and reading how far the number moves; the largest term that can be moved gets the next step; the
step is kept only if the loss falls. Numbers are on this machine's integrated GPU; runs vary by ±0.3 s.

**Shares of the 4.4 s to show the shell** (return visit, nothing to download):
| switched off | shown | share |
|---|---|---|
| nothing | 4.4 s | — |
| post-processing | 4.3–4.6 s | none |
| textures | 4.4–4.5 s | none |
| shadows | 4.1–4.2 s | 0.3 s |
| styling (decor) | 3.9–4.0 s | 0.45 s |
| furniture | 3.6–4.0 s | 0.5 s |
| furniture and styling | 3.55 s | 0.85 s |
| all of the above | 3.05 s | 1.35 s |

So 3 s is a floor that even an empty shell pays. Its timeline: canvas at 1.0 s, first GPU frame at 1.24 s,
shown at 3.9 s, with 52 render pipelines created on the way; the main thread is in script for 1.6 s of an
empty shell's 2.9 s. The first `requestAdapter()` in a tab takes 677 ms, later ones 5–8 ms.

**Steps taken**
| step | measured | kept |
|---|---|---|
| Fetch the 3D scripts on the look and budget steps | canvas 1.6 → 0.7 s after Build | yes |
| Fetch the chosen design's models and textures on the budget step | whole 7.5–7.9 → 4.5 s | yes |
| Lift the 45 fps cap while building | no change | no |
| Ask for the GPU adapter on the step before | saves the 677 ms first request on a first visit | yes |
| Styling waits for the shell, then arrives with the furniture | shown 4.2 → 3.7 s, whole unchanged (4.3–4.6 s) | yes |
| Shadows wait for the shell too | shown −0.3 s, whole +1 to 2 s (every material rebuilt) | no |

**Where the next step is.** The floor: 52 pipelines for an empty shell is one per distinct material and
pass — merging materials that differ only in colour, or a first frame with flat materials, is the
steepest direction left. After that the furniture's own 0.5 s (recipes built, then replaced by models
already in the cache: on a return visit the recipes could be skipped).

**The same loop on data.** Loss = the share of a designed room's products drawn as a plain made-up shape
(`npx tsx engine/scripts/solver-bench.ts --shapes`: 24–40% on the specs never used for tuning), split by
slot; and how many real products each slot has to choose from (`npx tsx engine/scripts/pool-gaps.ts`).
- Largest term: **dining tables** (35 plain across the five unseen blocks; sideboards 32, consoles 18,
  pendants 17, coffee tables 16). Thinnest slots in the pool: wall art, vanity, bath mirror 0 real products;
  lounge chair 1; dresser 4; console 6.
- Step: a table is now chosen by how many it really seats (`seatsAt`, with a seat at each end) instead of
  a length that put nobody at the ends until ten. **Real tables that seat eight: 1 → 16 of 53; ten: 1 → 4;
  twelve: still 0.** Kept — but the bench's plain dining tables did not move (12 · 8 · 9 · 3 · 3): in those
  specs the designer wrote a made-to-measure table, so they are its choice, not a failed lookup. The step
  helps where the table is found by words (the stand-in room, a revision); the corpus number needs either
  tables the designer would choose (a classic source: the owner's decision) or specs redone with the choose step.
- Next by this measure: consoles and dressers (6 and 4 products — IKEA sells both; the snapshot's searches
  don't ask for them), then a real source for wall art and mirrors.

## 2026-10-05 (later) — The waits: warm-up from the step before, a real loading screen, skeletons

- **Arriving from the budget step is now the measured case** (`node e2e/perf.mjs --gpu --net 10 --flow`:
  sits on the budget step, presses Build, times from the press; `FLOW_WAIT=12000` for how long it sits,
  `--nowarm` to compare). At 10 Mbit/s: every model in at **about 4.5 s** after Build (7.5–7.9 s without
  the warm-up, about 9 s from a direct link); the canvas starts at 0.7 s instead of 1.6 s.
  - `components/Warm3D.tsx` (on the look and budget steps): in an idle moment, fetches the 3D studio's
    scripts and the model decoder. `BudgetPicker` also fetches the textures and models of the design the
    chosen grade builds (`viewer/warm.ts` `warmScene`, 1.5 s after a choice). Both skip browsers asking to
    save data. The models go through the stage's own queue, so they count as arrived when it mounts.
  - `<link rel="preconnect">` to the two hosts the decoders come from (`app/layout.tsx`).
- **What is left is not download:** about 3.4 s between the canvas and the first frame, with everything
  cached — building the scene and the GPU compiling its shaders. Lifting the 45 fps cap during the build
  changed nothing (tried, reverted). Fewer distinct materials or KTX2 textures are the ways in.
- **Loading screen** (`configurator/StageLoading.tsx`): the apartment's own plan draws itself room by room
  over "Opening the studio…" then "Building your apartment…", and fades out over the 3D. While models
  arrive, a pill above the room chips counts them ("Bringing in the furniture · 5 of 22"; `Stage`
  `onStart`, `onArriving`). `data-testid=stage-loading` now stays mounted with `data-hidden`.
- **No blank screens between pages:** `components/PageSkeleton.tsx` as the route fallback
  (`app/loading.tsx`) and on the book, buy and package pages before they mount; `/design` has its own
  quiet fallback. "Build my design" shows "Opening your design…" once pressed.
- **The designing card** shows which of the four steps the designer is on, and says you can keep looking
  around while it works.
- `node e2e/tour.mjs <dir>` photographs every page at phone and desktop size with what each downloads
  (a landing-page visit is about 180 kB of script; the engine's data is prefetched after, not before).

## 2026-10-05 — Performance and data: measured, then the biggest loss first

**How it is measured** (production build: `bash scripts/build-prod.sh`, then `wright-app-prod` + `wright-api`):
- `node e2e/perf.mjs --gpu --net 10` — a first visit and a return visit at 10 Mbit/s: what is downloaded by
  kind, when the apartment is **shown** (the loading cover lifts) and when it is **whole** (every real model
  in), frame rate, heap. `--gpu` opens a window on the machine's GPU; without it Chromium renders in software.
- `node e2e/profile.mjs` — where the main thread's time goes on a return visit.
- `node e2e/look.mjs out.png <room> <eye x,y,z> <target x,y,z>` — stand anywhere and photograph (uses the
  `?e2e=1` probe's new `lookAt`). `python scripts/glb-info.py a.glb` — what a model is made of.

**The configurator's load, 3-bedroom look design, 10 Mbit/s** (Intel integrated GPU; before → after):
| | before | after |
|---|---|---|
| downloaded | 10.6 MB, 251 requests | 7.4 MB, 228 requests |
| script | 2.56 MB | 1.64 MB |
| models | 5.3 MB | 3.7 MB |
| images | 2.6 MB | 1.8 MB |
| first visit: apartment on screen | 10.5 s (blank until then) | about 6 s |
| first visit: every model in | 10.5 s | about 9.4 s |
| return visit: apartment on screen | 8.6 s | about 4 s |

**What changed**
- **Only the Pascal node kinds Wright emits are registered** (`app/viewer/bootstrap.ts`: 13 of ~55) and
  `next.config.ts` `optimizePackageImports` drops the rest (roofs, stairs, ducts and their editor tools):
  script 2.56 → 1.64 MB. A new kind in `to-pascal.ts` must be added to `bootstrap.ts`.
- **The apartment is shown before its models arrive** (`app/viewer/assets.ts`, `Stage.tsx`): Pascal draws
  nothing until every model is in, so each piece now stands as its procedural recipe until its real model has
  been fetched, then swaps. Models download two at a time until the shell stands (its scripts and textures
  come first), then six; models already in the browser's cache go into the first build. `Stage` has `onShell`
  (something to look at) beside `onReady` (whole); the configurator lifts its cover on the first and shows
  "Bringing in the furniture…" until the second. `data-testid=status` still says `ready` only when whole.
  The Draco decoder is fetched while the shell builds instead of when the first model lands.
- **Model textures are slimmed on the server** (`backend/services/glb_slim.py`, `routes/models.py`): the
  shapes arrive Draco-compressed, so the weight is textures; furniture is capped at 1024 px, decoration
  (plants, vases, bowls) at 512 px, re-encoded in their own format, cached in `.cache/models/slim`. Needs
  Pillow (now in `requirements.txt`); without it models are served as they came.
- **Textures, backplates and wall art as WebP** (`scripts/webp.py` writes `.webp` beside each `.jpg`;
  `viewer/materials.ts` loads them): roughness maps at 512 px, backplates at 1280 px. Re-run after adding one.
- `/textures`, `/backplates`, `/art`, `/posters`, `/taste` are cached for 30 days (they were revalidated on
  every visit); the configurator's links no longer prefetch four other pages.
- **Generated meshes: web copies** (`node scripts/mesh/web.mjs` → `backend/data/generated-web/`, git-ignored,
  served first by the model route): Draco + WebP. All 388 made: 298 MB → 55 MB. The originals are
  untouched. These are the files to host. A designer-made home (five rooms by the stand-in,
  `npx tsx engine/scripts/designed-home.ts out.json`, opened with `perf.mjs --design out.json`): models
  5.6 → 2.7 MB, the whole download 9.3 → 6.5 MB, every model in at about 10 s instead of 11–14 s.

**Where the time now goes** (return visit, nothing to download): about 3 s of main thread between the canvas
and the shell — WebGPU start-up, shader building (three's node materials), texture uploads. Not ours to cut
cheaply; KTX2 textures (Pascal's loader supports them) are the next step there.

**Data**
- **Televisions** (`engine/src/decor.ts`, `decor-recipes.ts` `tv`): every media unit gets a wall-mounted set
  above it, as wide as the unit carries (43, 55, 65 or 75 inches), on the face of the wall; when a window is
  behind the unit the set stands on the unit instead. Styling, so not priced and not in the buying plan — a
  television line needs a real price source. The designer is told to specify the unit, never the set.
  *Seen while checking:* the authored 3-bedroom living room has its media unit under the window.
- **Kitchens are a choice of shape** (`engine/src/layout/auto.ts` `kitchenShape`, `kitchenVariants`,
  `withKitchenChoices`; applied to the shipped plans in `data.ts` and to drawn plans in `draft.ts`): L-shaped,
  U-shaped, galley, one wall — whichever the room takes (doors, standing room), the plan's own layout first
  so saved designs don't move. `RoomLayouts.tsx` shows the choice in the room view (any room with more than
  one layout); the bill and package follow (3-bedroom: one wall EGP 2.26M, L 2.32M, U 2.38M).
  Fixed on the way: an L's leg now starts at the main run (it could leave a gap on a long wall), and a short
  run fills its width (`viewer/kitchen.ts` — two runs on one wall left a gap).
- **Bathrooms: walk-in shower or bathtub** (`withBathChoices`, `decor.ts`, recipe `bathtub`): a bathroom
  at least 2.4 m long offers both in the same chooser; the tub (1.7 m, hollow, with a mixer) goes along a
  wall into a corner, clear of the door and vanity, and falls back to the shower if no wall takes it. The
  plumbing drawings still show a shower point for it.
- **Not done:** appliances and the television as priced products; more than one vanity position.

**Checks:** `npm run check` green (engine 189, app 55), backend 168. The engine suite no longer dies on a
slow machine: the three long arranger tests give the runner the thread between specs (it took a worker
silent for a minute for dead — the "Timeout calling onTaskUpdate" error).
**e2e on the final build:** configurator, flow, save, household and package pass. What doesn't, and why —
each was also run on a build of the last commit (`b7b2160`) with the same result, so none is from this work:
- **A page error on the taste page:** "Cannot read properties of null (reading 'addEventListener')", thrown
  inside react-three-fiber's `Canvas` (`onCreated` → `events.connect(divRef.current)`) when a 3D canvas is
  taken down while it is still starting — the concepts sheet opened and left at once. It fails `draw.mjs`
  ("no page errors", both sizes) and shows in `taste.mjs`; with a slow taste backend it sometimes doesn't
  fire. Nothing is visibly wrong on screen (the canvas is already gone). `draw.mjs` and `package.mjs` now
  print where a page error was thrown.
- **`taste.mjs`: "a slider in the configurator changes the home" and "tapping the sofa opens options"** fail
  since `5420b61`: a taste design now opens on an empty reception for the designer, and the suite still
  expects the compiler's furnished room. It needs rewriting for the designer-led flow, and the slider check
  needs a decision on what taste sliders do in a designer-led home.
- **Run the taste-dependent suites against an API without `TASTE_LLM`.** The local `wright-api` launch config
  sets `TASTE_LLM=opencode` (a live model): with it `package.mjs` fails "the Design Book is titled with the
  style" (the model names the style differently each run) and `taste.mjs` and `draw.mjs` can time out
  waiting for the interview or the concepts. With the variable unset, `package.mjs` passes.
- The built script shipped, all pages together: 3.82 MB gzipped at `b7b2160`, 2.29 MB now.
- `progressive` (show the shell first) is on for the configurator only; the taste rounds, the concepts
  sheet, the review desk and the bake page build with their models as before. Turning it on for the taste
  rounds made their "building" cover return every round.

## 2026-10-03 (evening) — Pricing: the allowance, the day's budget, unlock and pass as intent tests

- **Measured cost** (token counts of real calls, at Sonnet list price $3 / $15 per million): a room
  designed ≈ $0.33 (65k in, 9k out; the product photos sent on OpenRouter are extra and unmeasured),
  a change in words ≈ $0.05. Swaps, the bill and the package cost nothing.
- **Backend** (`services/allowance.py`, `routes/designer.py`, `config.py`): `/api/designer/spec` takes
  `purpose` (plan | choose | revise | retry) and records `room_design` / `room_step` / `room_change`
  with `cost_usd` (the provider's figure, else list price × tokens). Before a call: a guest gets 401
  `signin` (`DESIGNER_REQUIRES_SIGNIN`); past `FREE_ROOM_DESIGNS` (2) or `FREE_ROOM_CHANGES` (15), counted
  for the life of the account, 402 `rooms` / `changes`; past `DESIGNER_BUDGET_USD_PER_DAY` (20) across
  all users, 503 → the app's stand-in room. `GET /api/designer/allowance` reads the counts.
  `QUOTAS_ENABLED=0` turns all of it off. **There is no paid entitlement yet** — for buyer tests raise
  the two FREE_ limits in the environment. In development the dev user is never a guest, so the
  sign-in gate is covered by a test only.
- **App:** `lib/pricing.ts` (placeholder prices: unlock EGP 7,500, pass EGP 750 a month; `unlockPackage`,
  `wantPass`, `useUnlocked`). `DesignerGateSheet` answers a gate: sign in, "Unlock the package", or
  "Designer pass" — a press is recorded and answered with "payments aren't open yet". `/package` shows
  a **sample** until unlocked (all totals, the first trade's lines, the first drawing, first buying
  stage, first checklist; the rest counted), and unlocking opens it free for now (a localStorage flag).
  `e2e/package.mjs` sets the flag to see the whole package.
- **Funnel events added:** `room_designed`, `room_revise`, `designer_gate`, `package_opened`,
  `unlock_clicked`, `pass_clicked` (beside `plan_drawn`, `taste_done`, `design_built`, `buy_link`).
- **Checked:** the bill and the package already price the designer's rooms (a designed reception: 9 of
  9 placed products in the bill, furniture buying lines 4 → 13). Only the budget step, before any room
  is designed, still shows the compiler's home.
- **Verified in the browser** (a temporary API config with the allowance at zero): the rooms gate, the
  changes gate, the package sample and unlock, and the events landing in `analytics_events`.
- **Not done:** the Design Book (`/book`) still shows the priced bill to everyone; `scripts/funnel.py`
  doesn't report the new events; no read of the allowance in the UI ("1 of 2 free rooms left").

## 2026-10-03 (later) — Change a room in words (slice 3)

- **Engine** (`engine/src/agent/designer.ts`): `reviseRoom(design, roomId, request, ask)` — one model
  call with `revisePrompt` (the designer's prompt, the room's spec as built, the client's words), then
  `layOut`. A product id the spec didn't already hold is dropped (the designer can't see the shops in
  this call). `specChanges` writes what changed ("Took out the rug. Dining chairs: 6 → 8.") — that line
  is the reply, computed in code. With no model, `plainRevise` still does "no <piece>" and "seat N";
  anything else says the designer can't be reached.
- **Seats now live in the spec:** `layOut` takes the dining group's `seats` (else the brief's), and
  `designRoom` writes the brief's seats into the spec — so "seat eight" survives a later swap, and
  `reviseRoom` tells the designer the room's current seats (the first real run put the brief's six back).
- **App:** store `reviseRoom` (shows the busy card, then a **preview** — Before / After / Undo / Keep,
  not a direct commit); `Composer` sends the words to the designer when the room in view has a spec,
  with its own opening line and chips ("No rug", "Seat eight at the table", "Fewer pieces, more air").
  No backend change: it is the same `/api/designer/spec` call. `PreviewBar` now centres over the stage
  on desktop (it overlapped the bill column on a narrow window).
- **Verified in the browser:** stand-in API — "No rug", "seat eight", keep, and the plain refusal; real
  designer (`DEV_LLM=claude`, Sonnet) — "make it warmer, swap the two armchairs for one big reading
  chair, and add a bookcase" in 10–25 s: one chair, a bookcase in a new storage group, warmer floor,
  walls and curtains, eight seats kept. Tests: engine 186, app 53.
- **Not done:** no e2e suite covers the room designer (design, swap or revise) — `e2e/designer.mjs` is
  the old composer; the stand-in API makes one cheap to write.

## 2026-10-03 — The designer in the app, room by room (journey decided with the owner)

- **The journey (owner's decisions):** plan → taste → budget → the designer designs each room on
  request → change it by swapping from a photo shortlist or in words → next room → package (shop and
  made-to-measure lists apart). **No style compiler in the design step**; living rooms and bedrooms the
  designer hasn't done stand empty, as bought, with "Design this room". Kitchens and bathrooms stay as
  built for now (my default — the owner wasn't sure; revisit).
- **Built (slice 1):** `engine/src/agent/designer.ts` — `clientFor` (the brief from the taste profile),
  `designerPrompt` / `choosePrompt` (also used by `dsc.ts` now, so evals and app can't drift),
  `designRoom` (plan → search → choose → solve → into the design), `fakeSpec` (a plain room when there
  is no model). `Design.designer` makes undesigned rooms empty (`resolve.ts`, `DESIGNED_ROOMS` in
  `types.ts`). Backend `POST /api/designer/spec` (`backend/designer/spec.py`): OpenRouter with a key
  (`DESIGNER_SPEC_MODEL`, default Sonnet 4.5), the owner's `claude -p` with `DEV_LLM=claude`, else 503 →
  the browser lays out the stand-in. App: `lib/room-designer.ts`, store `designRoom`/`designing`,
  `components/configurator/RoomDesigner.tsx`; a taste-built design opens on the empty reception.
- **Run it with the real designer locally:** start the API with `DEV_LLM=claude` (the local launch
  config `wright-api-designer`; `.claude/launch.json` is not in git). A room takes 2–3 minutes. The
  candidates' photos are sent as URLs (OpenRouter sees them; the `claude -p` dev path is text only).
- **Built (slice 2), swap from the photo shortlist:** the room keeps the designer's spec
  (`arrangement.spec`, `roomSpec`). Tapping a piece of a designed room opens `DesignedOptions` in
  `OptionSheet.tsx`: `shortlistFor` (twelve real products for the designer's own words for that piece,
  the one standing in the room first) and "Have it made to measure". `swapPiece` pins the product in the
  spec and `layOut` solves the room again, so a bigger piece never overlaps its neighbours. A room
  designed before this (no spec) falls back to the old look options.
- **Verified in the browser:** stand-in path and the real path (Sonnet through `claude -p`): empty
  reception → designed in ~3 min → concept card → swap a sofa → room re-laid, total updated, undo works.
  Tests: engine 185, app 53, backend designer 17, all passing; taste gates unchanged (mean 0.757).
- **Known rough edges:** see "Next" in Start here. Also: `/api/designer/spec` retries once on unreadable
  JSON and forgives trailing commas (the first real call failed on one); a 404 from an older backend is
  treated as "no model"; the dev `claude -p` path gets no product photos.

## 2026-10-02 (later) — Rendered rooms looked at; real sizes; the designer chooses from photographs

Detail in docs/designer-agent.md §Real sizes, and choosing from photographs.

- **Looked at rendered rooms** (`dsc.ts --spec-only --spec …` then `photo-shots.ts --photo`): the
  numbers had hidden an L-sofa standing in its neighbour (wrong sizes), a camera pointed at an empty
  wall, a recliner where the designer had asked for a low oak chair, and a throw drawn as a small table.
- **Sizes:** `backend/sourcing/ikea_bounds.py` (run with the wright-3d venv and `PYTHONPATH=backend`)
  → `data/ikea-sizes.json`; `sized()` wherever the designer places a piece.
- **Search:** product colours measured from their photos (`npx tsx engine/scripts/photo-colours.ts` →
  `data/photo-colours.json`; rerun when the pool grows), shortlist of eight ranked by the colours the
  designer named, one line per product. The designer is shown the candidates' photographs (contact
  sheets, `.eval/thumbs` cache). A piece it passes on is made by the workshop (`SpecPiece.workshop`).
- **Camera:** aims at where the groups stand, from the seats' front quarter (`agent/camera.ts`).
- **Mesh batch 2** (154 more Ariika products, `.eval/mesh-jobs-pool.json`): shapes then textures, logs
  in `C:\Users\omarl\wright-3d\batch-2.log` / `texture-2.log`. When done: `scripts/mesh/colours.py`,
  `preview.py` contact sheets, extend `scripts/mesh/review.json`, `mesh-jobs.ts manifest`,
  `npm run data`, `photo-colours.ts`, bench. **Disk:** Hunyuan's mesh clean-up leaked 13 GB of
  `tmp*.ply` into `%TEMP%` in one batch; `generate.py` now clears its own after each product.
- **Bench after this:** older blocks unchanged (all rooms valid; fresh specs 94–99% placed). New fresh
  block `v4-*` (6 specs, photo shortlist): 99–100% placed, 6/6 valid, 6/6 seats, whose-room 6/6.
  Real models are 54% of distinct products — lower than v3's 75% because a passed-on piece is no longer
  swapped for a shop product. The designer never chose a real sideboard (0/8) and rarely a sofa (2/6)
  or rug (2/8): those are the pool's gaps; batch 2 targets them.
- **Assets pushed further (same day, evening):**
  - *Rugs from photographs:* `npx tsx engine/scripts/rug-models.ts [--force] [--sheet out.jpg]` cuts each
    Ariika rug from its top-down photo onto a thin slab (`backend/data/generated/gen_ariika_<sku>.glb` +
    record) — 47 real rugs (Tabriz, Kerman, kilims, stripes, plain wools), no GPU. **Their prices are the
    feed's first variant (the smallest size), so they are too low for a 3 m rug — fix before a client
    sees a bill with one.**
  - *Real rugs were never visible:* the floor finish stands 2 cm proud and a rug model is 5–18 mm, so
    every real rug (IKEA's too) lay under it. `assetItemNode` now lays rugs on the finish.
  - *Bookcases and shelving* (IKEA's, 33) are in the pool under `sideboard`, offered when the words say
    bookcase / shelving / records / tall (`realMatches`).
  - *Search:* the first colour named is the piece's own; `npx tsx engine/scripts/search-probe.ts
    --client nour "sofa: oatmeal linen sofa, black steel legs"` shows a shortlist with photos, no model call.
  - *Sofa cushions and throws* are no longer drawn on real-model sofas (slabs on a real sofa looked wrong).
  - *Batch 3* queued behind batch 2: 37 corner / L-shaped sofas and 12 shelving units
    (`.eval/mesh-jobs-pool3.json`, logs `batch-3.log` / `texture-3.log`).
  - *Batch 2 is in:* 151 of 154 generated and textured, 24 turned down on the contact sheets (ten
    recliners photographed with the footrest out, pendants whose shades came out solid, three crumpled
    TV units; reasons in `scripts/mesh/review.json`). Batch 3 too: 47 of 49 made, 18 turned down (more open recliners,
    children's wall shelves); 25 corner / L-shaped sofas and 4 shelving units in. **Open pool 802**, from 773 (was 551 this morning): sofas 78,
    coffee tables 55, sideboards 58, media units 41, dining tables 43, dining chairs 40, rugs 76.
  - `mesh-jobs.ts manifest` now waits for a texture, so a batch in progress doesn't leak half-made models.
- **Measured (the six v4 plans, choose step re-run twice: `.eval/spec-v4b`, `.eval/spec-v4c`):** real
  sideboards chosen 0/8 → 4/8 and 3/8 (one of them a bookcase); real pieces overall 39 → 40 → 34 of 83.
  The designer's take-rate moves by five or six pieces between identical runs, so six rooms cannot show
  a gain smaller than that — only the per-role changes that repeat (sideboards) are real.
- **What the pool still cannot do:** classic and collector rooms. Re-running the six fresh plans with a
  shortlist that answers the words: Nour 5 → 10 of 12 real, Hassan 7 → 10 of 14, Mostafa 5 → 0 of 14
  (mahogany, brass, an emerald chesterfield: nothing at IKEA or Ariika is that). Needs a classic source —
  an owner decision (IKEA is the one agreed added retailer).
- **Open:** rooms too full; a dining table in front of the entry door passes the checker; the 19
  rejected generated models; hosting the meshes (R2) before any deploy.

## 2026-10-02 — Spec-level eval, the solver as a framework, the open pool

- **Why the first looks eval said nothing:** draft and DSC both started from the same reference and
  the same eight hero pieces. With no reference and no named heroes (`eval-spec.ts`): the designer
  answers one-line brief edits 8/8 (Sonnet; Haiku 8/8 asked, 6/8 built) and a blind judge matches
  room to client 6/6. So the model follows the brief; the loss was spec → solver → assets.
  The tests are easy (they clear the model of ignoring the brief, they don't rank strong models).
- **Solver framework** (docs/designer-agent.md §The solver as a framework): relations + patterns as
  data (`data/patterns/index.json`, 11 patterns) + a searching arranger (`agent/arrange.ts`).
  `npx tsx engine/scripts/solver-bench.ts [--why --warnings --shapes --plans dir]` replays the 34
  specs in `data/eval/specs/`: placed 85% → 99%, complete 3 → 33 of 34, valid 28 → 34.
  Look at the plans (`--plans`), not only the numbers: two faults were only visible there.
- **Open pool** (`data/open.json`, `OPEN` in `engine/src/data.ts`): 372 more IKEA products with their
  own models, for the designer only (the looks' catalogue is byte-for-byte unchanged). Placed pieces
  across the corpus: 47% a real model, 8% a hero model, 44% a plain shape — the plain ones are the
  designer's made-to-measure pieces, rugs and art.
- **Not yet:** IKEA bookcases (75 with models), mirrors and table lamps have no slot; ~80 models
  still have no size (empty measurements — read the GLB's bounds); generated meshes (next).
- **Generated meshes** (a real product's shape and colours from its retailer photo, on the owner's
  RTX 4060): Hunyuan3D-2mini, shape only — 40–60 s a product, 4.3 GB of GPU memory. TRELLIS.2
  officially needs 24 GB and Linux; Hunyuan3D-2.1 needs 10 GB for shape and 21 GB for texture.
  Licence: Tencent Hunyuan 3D 2.0 Community (not EU/UK/South Korea; commercial use under 1M MAU;
  outputs are ours).
  - **Environment (not in the repo, not in OneDrive):** `C:\Users\omarl\wright-3d` — `.venv`
    (Python 3.10, torch 2.5.1+cu124, **transformers pinned to 4.46.3**: 5.x renames the image
    encoder's layers and the weights won't load), `Hunyuan3D-2/` (the code), `keep/` (every cut-out
    photo and raw mesh, to refit without the GPU). Weights: `~/.cache/hy3dgen/tencent/Hunyuan3D-2mini/
    hunyuan3d-dit-v2-mini/model.fp16.safetensors` (3.6 GB; the VAE is inside it).
  - **Run:** `npx tsx engine/scripts/mesh-jobs.ts jobs` (139 catalogue products drawn as plain
    shapes), then with `PYTHONPATH=C:\Users\omarl\wright-3d\Hunyuan3D-2;<repo>\scripts\mesh`:
    `<venv>\python scripts/mesh/generate.py .eval/mesh-jobs.json --out backend/data/generated --keep
    C:\Users\omarl\wright-3d\keep` (`--refit` re-fits and re-paints kept meshes in ~1 s each);
    `scripts/mesh/preview.py` makes a contact sheet (photo beside mesh) — look at it before
    `mesh-jobs.ts manifest` writes `data/generated.json`.
  - **What the script does after the model:** keeps one product when the photo shows two; squares
    it to the axes, upright, on the floor; stands it at the slot's typical height in its own
    proportions with depth pressed in (one photo can't show depth); paints it from the photo
    (`paint.py`: camera by silhouette match, projection, parts by colour, boundaries snapped to a
    level) — one primitive per part, each in its own colour.
  - **In the app:** `generatedAsset` (engine/src/library.ts) gives a catalogue entry its product's
    mesh; real products always show their own colours; `backend/routes/models.py` serves
    `library/gen_<retailer>_<sku>[_<rrggbb><f|w|m|s|l>].glb` (the suffix recolours the main part,
    for pieces that aren't products). Meshes live in `backend/data/generated/` (git-ignored: ~0.5 MB
    each, they need a host before deploy — R2). `data/generated.json` is committed empty; a missing
    mesh falls back to the plain shape.
  - **Texture (2026-10-03):** `scripts/mesh/texture.py` runs the model's own paint stage
    (Hunyuan3D-Paint 2.0: light removal, six generated views, baked to one texture) on the kept raw
    meshes — ~85 s a product, 4.5 GB peak with `enable_model_cpu_offload`. Real grain and weave, parts
    where they really are; it supersedes `paint.py`'s flat colours (still used by `generate.py` as
    the untextured fallback). Weights: `~/.cache/hy3dgen/tencent/Hunyuan3D-2/hunyuan3d-{delight,paint}-v2-0`
    (8.9 GB; the paint unet loads the `.bin`). Three local changes made it run here, none in the repo:
    (1) `C:\Users\omarl\wright-3d\raster_cpu` — a CPU-only build of `custom_rasterizer` (the stock
    build refuses: CUDA toolkit 13 vs torch cu124), built with `vcvars64` + `python setup.py install`;
    (2) `differentiable_renderer`: `python setup.py build_ext --inplace`; (3) one patched line in
    `hy3dgen/texgen/hunyuanpaint/pipeline.py` (`learned_text_clip_gen…​.to(self._execution_device)`:
    upstream leaves it on the CPU under offload). Pins: `diffusers==0.32.2`, `transformers==4.46.3`.
    A photo showing two products is cropped to the one kept (`paint.only_this`) before painting.
  - **State (2026-10-03): 139 textured, 120 accepted, ON for the designer only.** `review.json`
    lists the 19 held back and why. The 120 are entries in the designer's open pool
    (`ariika.<slot>.<sku>` in `data/open.json`, built from `data/generated.json`): the model as the
    entry's asset, colours and taste tags measured from its texture (`scripts/mesh/colours.py`), its
    measured size. The looks' catalogue entries for the same products are untouched — still procedural
    and recoloured to the buyer's palette — because making THEM real drops three taste gates (looks
    compile back 0.68 vs 0.72; synthetic buyers 2 vs 3; held-out prediction 61% vs 70%): pieces that
    matched any palette by construction would each have one colour. Revisit when the pool of real
    products is a few hundred in varied colours. Open pool now 516 (372 IKEA + 144 Ariika entries).
  - **Evals reviewed (docs/designer-agent.md §The evals as they stand).** The solver's 99% was
    in-sample: on 15 specs written afterwards it places 96% (10/15 rooms complete), in an unseen
    smaller room 87% (3/15) — all valid. The bench now reports those blocks separately, a quality
    signal (first-choice position, groups too close) and "shown as" per distinct product. On the fresh
    specs: 45% IKEA models, 14% generated, 41% plain shapes. The designer writes search words without
    seeing the catalogue — showing it what exists is the next lever.  - **Plan → search → choose (2026-10-03).** The designer still plans blind (no catalogue in the
    prompt: a shortlist anchors, as the shared reference did). Then `choose` in `dsc.ts`: code searches
    real products per piece (`realMatches` in tools.ts: best match to the designer's own words, with
    which words each answers), and one more designer call sets `product` (a catalogue id) where one is
    right, or keeps made-to-measure. Two calls a room, any catalogue size; `--no-search` skips it.
    On 15 fresh specs each: real models 59% → 75% (IKEA 60%, generated 15%), plain shapes 41% → 25%;
    change-one-line 8/8 answered, 8/8 built, 8/8 valid; whose-room 6/6; rooms of different clients
    share 26% of their words (22% before) — little anchoring. For Dina (oxblood velvet, carved wood)
    it chose a real product for 1 of 15 pieces: it declines what isn't right. What's left as plain
    shapes: dining tables, sideboards, consoles, coffee tables. Search is word overlap + taste score —
    crude; candidates' photos to the designer is the next thing to try.  - **Known limits:** one photo → the back and the depth are guesses; glass, cane and thin wire come
    out solid or ragged; props in a styled photo become part of the model (use a cleaner photo).
  - **Next:** refit the whole batch with painting and review the sheet; Ariika's other ~160
    furniture products as an open pool; rugs and paintings as images; a text-to-image step so the
    designer's made-to-measure pieces can be generated too.

## 2026-10-01 (later) — Run viewer, evaluation, designer → solver → critic

Method in `docs/designer-agent.md` §Designer → solver → critic and §Evaluation.

- **Run viewer:** every agent/DSC run writes `trace.jsonl`; `npx tsx engine/scripts/run-report.ts
  <runDir> [<runDir2>]` → one self-contained page (each turn's prompt, images, thought, actions,
  checker; DSC: spec → solve → critique per round). It found most of what's below.
- **DSC:** `npx tsx engine/scripts/dsc.ts --client laila [--plan --room --reference auto --rounds 3]`
  (`DEV_LLM=claude`, Sonnet). The spec is in design words; `solveSpec` lays it; the critic reviews photos.
  Fixed from traces: chairs with their backs to the focal wall (now flank the table, `toward` verb);
  the critic asking for pieces the solver had dropped for a veto (repairs now reach both); the
  designer upsizing everything on a "scale" note until groups collided (now: latest valid round kept,
  broken revisions set aside, clashes explained per group).
- **Eval:** `eval-run.ts --system draft|agent|dsc` then `eval-compare.ts draft dsc --judges
  claude:opus,claude:sonnet`. First result (3 tuning cases): **validity draft 0/3 → DSC 3/3**
  (draft has no dining and drops Laila's sideboard). **Looks: inconclusive** (win rates 50–67%, CIs
  13–94%): Opus prefers DSC for the Mostafas, the draft for Nour (a floor lamp in the shot), and on
  Laila had 0% swap-consistency (pure position bias, cancelled by the swap as designed).
  Owner calibration page: `.eval/compare-draft-vs-dsc/calibration.html` (not done yet).
- **Playwright:** the `chromium_headless_shell-1243` browser went missing mid-session; headless
  shell 1234 renders the lighting blotchy (judges misread it as grey walls). Use
  `CHROMIUM_PATH=<ms-playwright>/chromium-1234/chrome-win64/chrome.exe` or reinstall browsers.
- **Next:** owner calibration picks; held-out apartment (`--heldout`); more samples once the
  criteria are trusted; `agent` system in the comparison if usage allows.

## 2026-10-01 — "Design and buy your home inside Wright"

The six improvements from the "why isn't it great" review, built:
1. **Photo test.** A path tracer (three-gpu-pathtracer, WebGL) was tried and dropped: it can't trace
   Pascal's scene with three r186 (its lights do nothing and interior frames trace black even with
   every learned workaround). Instead a **photo preset** for stills: `Stage photo` / `/bake?photo=1`
   (stronger SSGI, 8K soft shadows, a photographer's sun) and `photo=evening` (the lamps carry the
   room); `photo-shots.ts --photo [--evening]` supersamples 2400→1800 px. Verdict: clean archviz,
   not a photograph — an AI "photograph" layer locked to our geometry remains the owner's call.
2. **Buyable catalogue.** `engine/src/buy.ts`: every piece is buy-now (IKEA / Ariika page),
   made to order (`data/workshop.json` rate card: hero pieces, made-to-size rugs and canvases; lead
   time, 50% deposit) or a quote. Bill lines carry `buy/leadDays/deposit`; search prefers buyable.
   The rate card is a draft to confirm with partner workshops.
3. **Instant result.** `/start/reference` (linked from `/start`): pick a reference, it's laid into
   the apartment client-side (`app/lib/reference.ts`), the 3D opens on that room.
4. **Tap to swap.** Swapping works in arranged rooms (the designer's piece is the current option; a
   swap changes every placement of the slot); the option sheet shows each option's buy status.
5. **Buy this home.** `/buy` (from the configurator and the Design Book): orders per seller with
   retailer links, due today, ready date, the workshop order requested via `POST /api/orders`
   (`OrderRequest`, migration `e6a1c9b3f412`; no charge — the workshop confirms first), quotes left.
6. **Styling and light in the recipe.** Styling kinds `table_lamp` (becomes a light point), `throw`,
   `flowers`; in references, the agent and decomposition; designer lamps replace automatic ones. The
   photographer's camera now walks along the wall until no tall piece blocks the lens.
- **Verified:** `node e2e/buy.mjs` (desktop + phone): reference → 3D → buy → workshop request.

## 2026-09-30 (later) — Assets to reference quality; the reference pipeline end to end

**Goal states (owner's /goal):** (A) assets — a reference room rebuilt in our 3D reads as the same
room as its photo: shapes, materials, tonal art, a tree, curtains, cushions on palette, no veto
breaks. (B) pipeline — references decomposed from photos by a vision model → matched to a client →
translated with no model → adapted by the Claude agent → submitted to review → presented through the
photographer's cameras.

- **Assets (A, met for the cream salon):** `scripts/hero.mjs` models our own made-to-measure heroes
  with textures baked in and `stretch` to any order: curved bouclé sofa, tub chair, travertine plinth
  table / drum / octagon table, floating oak sideboard, walnut-and-cane lounge chair, olive tree.
  `custom.ts heroFor` draws a custom piece with one when its slot and words match. Textures
  (`scripts/textures-polyhaven.mjs`): CC0 oak, linen, walnut, jacquard; procedural travertine
  (slab joints), Persian rug, cane. `app/viewer/materials.ts materialLook` gives parts the material
  they're named in. `scripts/art-tonal.mjs`: tonal abstract prints for custom art. Arrangements
  carry `soft` (cushion colours, curtain); vetoed colours never reach cushions. Photographer's
  camera is a three-quarter view. Breadth still thin for non-cream styles: no lantern, screen or
  panelled walls yet (walnut/sage references show it).
- **Pipeline (B):** `engine/scripts/decompose-reference.ts` (DEV_LLM=claude; validates, translates
  into every room it claims, feeds failures back, up to 4 tries) → 5 references in
  `data/references/`. `matchReferences` (taste score, veto clashes named for the agent) —
  `engine/scripts/match-references.ts`: Laila → cream travertine, the Mostafas → sage mouldings.
  `designer-agent.ts --reference auto` runs the agent from the match. `laySteps` also tries the
  group pulled in (×0.85, ×0.7) before giving up. Styling keeps floor plants out of the way in
  and out of the entrance-view corner.
- **End-to-end runs (DEV_LLM=claude):** Nour & Karim (→ cream travertine) and the Mostafas
  (→ sage mouldings) each matched, translated, adapted by Claude and submitted to `/studio/reviews`;
  the Mostafas' v1 went through a real desk review (sage walls, oak herringbone, seat twelve) and
  the agent revised from it (`--review`).
- **Fixed on the way:** walls — Pascal's front face is the plan's RIGHT room (y flipped), so each
  side of a shared wall now shows its own room and exterior walls no longer show facade colour
  inside; custom pieces keep their colours (no taste recolour); velvet/leather as relief (the scans
  are dyed); moulding finishes drawn as frames (`moulding` decor recipe); arrangement `paint`;
  agent tools `paint` and `revert`; reachability accepts a clear side (was a false alarm that ate
  most agent turns) and names the pinch; styling never on a pendant; review notes every turn;
  resume keeps styling/soft/paint. Oak herringbone floors added to neo-classic and quiet luxury
  only — adding them to sand-linen (or first in a list) moves the learning gate below 0.7.
- **Review loop closed:** the Mostafas' v1 → desk notes → the agent's v2 (sage walls, oak
  herringbone, a longer table) submitted as review `68b86348…`. What made it converge: the `seat`
  tool (chairs round a table at once), overlap errors with exact target positions, pinch hints that
  skip a dining set's own gaps and name what stands inside the door, and a fresh revision from v1
  rather than resuming a tangled run. 12 at dining plus a full salon in the 8×6 reception is still
  tight (v2 seats fewer than 12; the checker says so).
- **Presentation:** photographer's camera stands 1.2 m+ off side walls and, in a long room, away
  from the other zone; automatic vases only on table-height surfaces.
- **Gotcha:** one `photo-shots.ts` frame rendered every GLB as stripes (capture glitch); re-shoot.
  After engine data changes, restart the dev server and any running agent (they load at start).

## 2026-09-30 — References and the ceiling test

- **Direction (owner):** results come from real curated references, the way a designer works.
  Pipeline: library → match → translate (no model) → adapt (agent) → review → present in our 3D.
- **Built:** `data/references/` + `engine/src/agent/reference.ts` (schema, `referencesFor`,
  `draftFromReference`, `referenceBrief`); `laySteps` shared with kits; `designer-agent.ts
  --reference <id>`; `engine/scripts/reference-build.ts`; the photographer's cameras
  (`photoCameras`, `photo` / `photo-dining`) and `photo-shots.ts`; `engine/test/reference.test.ts`
  (translates into every reception it fits with no errors).
- **Ceiling test result:** a hand-faithful recreation still looks cheap beside the photo — the
  ceiling is **assets and materials**, not the agent (details in `docs/designer-agent.md`
  §References). Next: material/texture library, hero models, real art, colour-filtered search;
  then decompose more references (needs a vision model: OpenCode quota low, Claude CLI needs the
  owner's `/login`).
- **Materials by name (done):** a piece's parts take the material it's specified in
  (`materialLook` in `app/viewer/materials.ts`; `SceneItem.material`): bouclé/linen as relief on
  the colour, pale oak and travertine as toned photos. New sets via
  `node scripts/textures-polyhaven.mjs` (CC0 oak, linen; procedural travertine). Hung pieces now
  stand 4 cm off the plan line — agent-placed art was inside the wall plaster.
- **Still the gap:** shapes. Custom pieces use boxy generic templates (a "tub chair" is a box
  armchair, a plinth table is a disc on a column). Next: hero models (curved sofa, tub chair,
  plinth table, drum) and tonal abstract prints.
- **Known bug:** decor cushions ignore vetoes (grey despite a grey veto).

## 2026-09-30 — Signature kits, senior designer review, styling

The plan agreed with the owner: the agent designs INSIDE a real designer's **signature kit**
(palette lock, compositions in spatial words, rules — `data/kits/`, `engine/src/agent/kit.ts`),
every room goes to a **senior designer's review desk** (`/studio/reviews`, `design_reviews`,
`REVIEWER_EMAILS`) and the agent revises from the markup; **precedent library** later; the
presentation stays our own 3D (no AI image generation as the deliverable — owner's call).
See `docs/designer-agent.md` §Kits/§Review/§Styling.

- Harness: `npx tsx engine/scripts/designer-agent.ts --client laila --kit zamalek-light --submit`;
  revise: `--review <id>`. `engine/scripts/kit-draft.ts` draws a kit's draft with no model;
  `submit-draft.ts` queues one. `DEV_LLM=claude` runs on the owner's Claude subscription through
  `claude -p` (Sonnet 5) — **the CLI's own login had expired; run `claude` then `/login`**.
  OpenCode Go (Qwen 3.8 Flash, ~5–7 US cents a room) is the fallback; its monthly quota is low.
- Placements carry `id` (review pins survive a save); `CustomPiece.owned` (client's own, free);
  `PROGRAM_SLOTS` extra slots; migration `d4b8e1f27a90` (`scripts/migrate.py` CHAIN updated).

## 2026-09-29 — Folio intake, concepts, and the designer agent

**Intake as a designer's folio** (`app/components/folio/`, `app/components/taste/Intake.tsx`): drafting-paper
sheets with a title block, each on its own coloured desk with studio objects (paint chips in the
client's learned colours, swatch, tile, stamps), Libre Caslon for the designer, the designer's
sepia pen (underlines the client's own words, circles loved details, strikes vetoes). The
interview uses the client's name, must build on their exact words, and can show 2–3 deck photos
mid-conversation (a pick is evidence). The deck is a reference table with a cork board and the
designer's margin notes. The brief is a letter with "Not me" corrections.

**Concepts** (`engine/src/taste/concept.ts`, `backend/taste/concepts.py`, `app/components/taste/Concepts.tsx`):
three directions after the brief, each BUILT into the apartment — room programmes (formal salon,
dining size, TV or not, reading corners) drive generated layouts (`layout/auto.ts` now takes a
`Program`), concept moves drive the picks. The model writes them (constrained to what the engine
can build; scale moves always +1); a template without a model. The chosen concept rides on
`profile.concept`.

**The designer agent** (`docs/designer-agent.md` — read it): the model designs a room through
tools — search the real catalogue, specify made-to-measure pieces (`engine/src/custom.ts`,
priced estimates, unbound), place by spatial verbs, set finishes — and a checker reports every
problem with its number (overlaps, door swings, windows, walkways by grid search, clearances).
Each turn it sees a dimensioned plan (SVG) and a free viewport screenshot from the room's fixed
camera (`/bake?…&cam=fixed`). Results are design choices: `rooms[id].arrangement` (placements
with their own `entry`), `design.custom`, room finishes — so 3D, bill, spec and share links work.
Harness: `npx tsx engine/scripts/designer-agent.ts --client laila|nour|mostafa` (app on :3000,
`DEV_LLM=opencode` default — **the owner's Codex plan was cancelled on 2026-09-29**; OpenCode Go
(Kimi K3 for vision) is the only free dev model now, production will use API keys). Entry point `@wright/engine/agent` (kept out of the main index: its
names clash). `PROGRAM_SLOTS` in types: extra slots a programme or the agent may add.

## 2026-09-28 — Taste intake: a designer interview, a swipe deck, a brief

The "tap starting points" quiz is replaced by a real intake (`docs/taste-intake.md` — read it):
**Talk** (designer interview, `/api/taste/interview`) → **Swipe** (45 generated, vision-annotated
Cairo rooms, chosen adaptively, details tappable) → ≤ 4 pairs in their own home → never →
**Brief** (`/api/taste/brief`: letter, room intents, tensions, "what I heard" with "Not me").

- **One model for all evidence** (`engine/src/taste/evidence.ts`): said / swipe / pair are kept on
  `profile.evidence`; the profile is re-fitted (logistic, Newton, < 1 ms) after every answer.
  `intake.ts`: `profileFromEvidence`, `traits`, `whyToken`, `briefInput`, `templateBrief`.
- **The brief is the designer's memory:** `profile.brief` → `describeDesign` "Brief:" line → the
  agent prompt.
- **Deck pipeline (free, offline):** `scripts/taste/deck-images.mjs` (GPT Image via `codex exec` —
  no longer available: the Codex plan is cancelled; new deck images need another image source),
  `engine/scripts/deck-annotate.ts` (vision → `data/taste/deck.json`; `DEV_LLM=opencode` uses
  Kimi K3 on OpenCode Go). 3 of 48 cards still missing (Codex cap) — rerun both scripts.
- **Dev models:** `TASTE_LLM=opencode` (or `codex`) in the local API env runs the real interview
  and brief on the owner's subscriptions (10–25 s a turn); production uses OpenRouter
  (`TASTE_MODEL`, default DeepSeek V4 Flash). No provider → scripted interview + template brief.
  Both CLIs retry silently when a plan is capped — scripts kill a call after 180 s.
- **Evaluation:** `engine/scripts/taste-sim.ts` (interview + 8 cards ≈ 24 random cards on
  held-out ranking); `engine/scripts/persona-sim.ts` (model-played buyers through the real
  intake, held-out ratings, brief judged "feels like me") — **not yet run to completion**: both
  dev plans hit their caps mid-run. Run it next: `DEV_LLM=opencode npx tsx engine/scripts/persona-sim.ts`.
- `taste_vocab.json` (backend) is generated by `engine/scripts/taste-vocab.ts`; a test checks it.
- E2E updated: taste (interview → deck → brief), household (partners swipe differently), draw
  and package (skip the interview, 8 swipes).

## 2026-09-28 — Real models, soft goods, taste UX, real doors/paint/devices

Owner: "find 3D models online (no prices, use them for now); push hard on data, realism, UX and
the product to get close to users." No spend.
- **Model library** (`engine/src/library.ts`, `scripts/library.mjs`): CC0 Poly Haven scans served
  as `/api/models/library/{id}.glb` — `backend/routes/models.py` packs the 1k glTF into one GLB
  once and caches it (whitelist in `backend/data/library_models.json`). Styling uses real plants,
  vases, a bowl, books; per-look **stand-ins** (Neo-Classic armchair/console/nightstand/chandelier;
  Quiet Luxury lounge chair, marble coffee table, walnut cabinet; globe pendants) replace recipe
  geometry for pieces with no retailer model — price and spec unchanged, scaled uniformly, and
  never on taste-recoloured pieces. `SceneItem.illustrative` marks them.
- **Realism**: planar mirror reflections in the room in view (`app/viewer/Mirrors.tsx`); made
  beds (duvet drape, turn-down, leaning pillows, shams); plump leaning cushions; draped throws;
  a wall-hung WC in every wet room and a glass walk-in shower in bathrooms (decor recipes); wall
  art prints per look (`scripts/art.mjs`, GPT Image via Codex).
- **UX** (from a phone walkthrough, home → package): taste S4 says what differs ("Look at the
  sofa, the walls and the floor") and its small portrait frame steps into the room
  (`Stage compare`); room views clip within 0.45 m of the lens; the Design Book cover is a still
  of the buyer's own design captured from the configurator (`app/lib/cover.ts`); posters
  re-captured at full quality (`GPU=1 node scripts/posters.mjs`).
- **Data**: Shabana Stores (WooCommerce, by category) — lux doors bind to real Barry Wood doors,
  lux emulsions to Jotun Fenomastic priced per m² (10 m²/L/coat, two coats); the bill splits
  sockets/switches/data/TV into rough-in (estimate) + a real Schneider New Unica device line with
  a frame per grade (`data/devices.json`). 529/768 options bound. Still estimates: Super Lux/Ultra
  floors and bathrooms (no open-catalogue store found; Ahmed El Sallab blocks pagination and has
  no sitemap), kitchens, gypsum, premium doors.
- E2E suites take `E2E_OUT=<dir>/` for screenshots (OneDrive locks `docs/verification` files).
- **Beds, lamps, bathrooms** (owner: "figure them out"): no free modern CC0 bed/WC/basin exists
  (Poly Haven none; FurniMesh is AI-made frames behind an account). So: **IKEA bed frames** are
  on (they list no height — the recipe's is used) and the scene makes the bed on them (decor
  `bedding`: mattress, draped duvet, turn-down, pillows, cushions; dropped if the frame's model
  fails); **IKEA table lamps** per look as styling (`LAMPS` in `engine/src/library.ts`; the model
  lookup now covers "table lamp"); **sanitaryware modelled in three.js** (`scripts/sanitary.mjs`:
  wall-hung WC, vessel basin + mixer, Draco, 39/19 KB) served as baked library models — part
  transforms are baked into the vertices (the loader dropped node offsets). Learning retuned for
  the new pool (`LEARN_TUNING` 0.8/0.12: prediction 90%, gain 0.78). Quiet Luxury keeps Ariika
  beds (too few on-palette IKEA frames).

## 2026-09-27 — Render quality: from toy to architectural visualisation

Owner: "the 3D still looks toyish — push it as hard as you can." No spend.
- **Post FX on by device** (`app/viewer/quality.tsx`): `detectQuality()` → high (desktop GPU:
  SSGI AO 2 slices × 8 steps + light colour bleed), medium (phones: AO only), low (no WebGPU or a
  software adapter — SwiftShader e2e/bake stay on the plain path). Post FX was off everywhere
  before. Khronos PBR Neutral tone mapping (ACES pushed warm finishes orange); sun shadow map
  4096 (2048 on phones). Cost on an Intel Xe iGPU at 1600×1000: GPU 17 ms/frame vs 6.5 without;
  1 slice saves only ~2 ms and turns grainy.
- **Light rig** (`app/viewer/Atmosphere.tsx`, Pascal's `SceneAtmosphere` hook): procedural
  interior IBL (floor bounce, pale walls, two daylight softboxes, a ceiling panel) so glossy
  floors, metals and mirrors reflect; a warm sun low enough to enter the windows; paper backdrop
  (`SceneGroundReplacement` removes Pascal's grey vignetted horizon disc). Tune `ROOM_RIG` /
  `OVERVIEW_RIG`.
- **Materials per part** (`materials.ts` `slotRef`): procedural pieces used flat 0.75-rough
  plastic for every slot; now fabric weave, wood grain, metal, a reflective mirror, glowing
  lampshades, ceramic, glass. `textures/wood-grain` and `textures/fabric-weave` are neutral
  versions of the Poly Haven dark-wood/velvet sets so any colour takes the grain. Paint normal
  maps toned down (the diagonal streaks).
- **Window backplates** (`scripts/backplates.mjs`, GPT Image via Codex — free): two compound
  views on 30×20 m self-lit panels 20 m out, horizon at eye height; replace the cut-out blocks
  and palms. The jpgs are rolled by half (procedural UVs are centred).
- **Plants**: a fiddle-leaf fig of 54 angled leaves (golden angle) instead of stacked blobs.
- **Camera / overview**: rooms hold a ~68° horizontal lens (≤ 55° vertical) so wide screens don't
  stretch the edges; the dollhouse gets fine architectural linework (Pascal ink edges, 35%).
- Still toy-ish: real mirror reflections (planar reflector), IKEA-less pieces (throws, pillows)
  are simple boxes; wall art panels are blank.

## 2026-09-27 — The rest of the plan: your plan, the package, realism, the designer

- **Your plan (§4):** `engine/src/layout/` — `PlanDraft` (designs carry `customPlan`, registered
  at runtime by `ensurePlan`), `suggestOpenings`, `validateDraft`, `autoLayout` (reproduces every
  authored slot; validates on 12 random apartments). App `/start/draw` (phone editor). Fixed: the
  taste pages read `?plan=` from the router — client navigation used to start the 3-bedroom flow
  for the 2-bedroom card.
- **Package (§5):** `engine/src/package/` — `servicePoints` (Egyptian practice), `computeBoq`
  (12 trades, coded, specs, blank labour), `drawings` (plan, electrical, plumbing, ceiling,
  tiling per wet room, kitchen elevation), `buyingPlan`, `checklists`. App `/package` (A3 sheets,
  prints whole to PDF). The Design Book of a taste design uses its own style name and story.
- **Realism (§6):** `engine/src/decor.ts` + `decor-recipes.ts` — curtains (pleated), cushions,
  throws, lamps, vases, plants, and the view out (ground three floors down, palms, blocks); the
  Stage lights the room in view from the services layer's light points (≤ 6 point lights).
- **Designer (§2.5):** `read_bill` tool (answers from the compiled bill), composer opening line
  and suggestion chips (`engine/src/package/ask.ts`).
- Tests: engine 132, app 48, backend 141; 10 e2e suites pass at desktop and phone.

## 2026-09-27 — Taste built (T1–T4, T6)

- **T1 tagging:** `engine/src/taste/{vocabulary,tagger}.ts`; every catalog entry + the IKEA
  products no look uses (`ikea.<slot>.<sku>`, now in `catalog.json`) tagged with a source per tag
  → `data/tags.json`. IKEA form hand-tagged per family (`authoring/ikea-families.ts`).
- **T2 style compiler** (`taste/compiler.ts`): profile scores options; two-stage beam search
  (finishes, then each room) with coherence rules; `Design.taste` makes `resolve` default to the
  compiler's picks and accept any fitting pool option, so grades/budget/swaps just work. Looks
  are profiles (`taste/looks.ts`, sharpened). Procedural pieces take the profile's palette
  (`taste/palette.ts`); real products keep theirs.
- **T3 flow** `/start/taste` (S1–S6) with A/B rounds on the live 3D (`taste/learn.ts`), style card
  + three sliders, taste-aware configurator ("Your style" sheet, "Why this?" on options).
- **T4 households** (`taste/household.ts`): partner link → `/start/taste/partner` → S7 "Where you
  agree" → blend / by room / tie-break; recorded on the design.
- **T6** agent tools `adjust_taste`, `never`, `pin` (browser executor + backend schemas + stand-in).
- **Seeds:** GPT Image via Codex, rewritten prompts for contrast, 27 Unsplash references.
- **Windows fixes:** drift test spawns tsx via node; e2e scripts find Playwright's Chromium; the
  Next dev server crashed once on a memory allocation (prefer the production build for e2e).

## 2026-09-26 — Plan v3 Phase 1: looks real (no spend)

Owner decisions: order realism → taste → plan; **no paid spend for now** (so no image-to-3D);
IKEA as the one retailer to add; draw floor plans before upload.

- **Real furniture = IKEA's own 3D models (free).** `backend/sourcing/ikea_models.py` enriches
  the IKEA Egypt snapshot with real measurements + model availability via IKEA's `rotera` API
  (public client id from their product page; 999 of 1,325 products have models) →
  `backend/data/prices/ikea_eg_models.json`. IKEA serves GLBs without CORS, so
  `routes/models.py` proxies `/api/models/ikea/{id}.glb` with a disk cache (known ids only,
  glTF bytes checked, id list follows the data file's mtime). ⚠ These are IKEA's assets:
  fine for a prototype that sells IKEA products; get permission before scaling.
- **Catalog** (`engine/scripts/build-data.ts`): a slot uses IKEA when IKEA has ≥ 6 products of
  the right type (`IKEA_TYPE`), that fit every placement they may go in (`TIGHTEST`), within
  height/width limits, and **on the look's palette** (colour words from IKEA's colourway
  URL; off-palette is excluded — a wrong colour in 3D is worse than a recipe). Otherwise
  Ariika/recipe as before. Beds and bath mirrors stay off IKEA (frames ship without mattresses;
  mirror glass renders black without reflections). Real-model options: Boho 66, Sand & Linen
  60, Neo-Classic 48, Quiet Luxury 24 — IKEA barely covers walnut/bouclé/chocolate.
- **Viewer:** `item` nodes with the GLB at true size (`assetItemNode`); a probe with backoff
  falls back to the recipe if a model can't load (no red placeholders; free-tier wake-up 429s).
  Kitchens are native Pascal cabinet runs (`viewer/kitchen.ts`): sink + dishwasher, gas hob,
  fridge column, drawers, wall units, per-look fronts/handles, panel-ready appliances.
  Doors take the design's door finish + per-look hardware; windows per-look frames and sills
  (`viewer/openings.ts`; Pascal ignores panel segments / glazing bars for these types).
  Gypsum perimeter drop ceilings in dry rooms (`viewer/ceiling.ts`).
- **Camera/materials:** room cameras aim nearly level (1.15 m, 55° lens) so rooms read at
  2.9 m; dollhouse walls 1.9 m. Real scanned marble (ambientCG CC0: Carrara, Nero Marquina;
  `scripts/marble.mjs`) replaces the procedural stripes, untinted.
- Posters regenerated from the new 3D. Tests: engine 55, app 33, backend 137; e2e
  configurator + flow pass at both sizes. Render e2e not run (it would spend FAL credit).
- **Next:** bedding layer for IKEA beds; reflective mirrors; cove light/downlights; lighting on
  a real device; then Track B (taste) and C (draw a plan).

## 2026-09-26 — Plan v3 + image-to-3D spike

- `REWORK.md` rewritten as **Plan v3** (looks real → your taste → your plan); the v2 plan is
  built and lives in git history. The floor-plan import design is folded into Track C.
- **Spike:** product photo → GLB on FAL for two Ariika SKUs (TRELLIS ~40 s / ~$0.02;
  Hunyuan 3D 2.1 ~65 s, `input_image_url`, returns `model_glb` + `model_glb_pbr`). Faithful
  to the photos, plausible backs. Comparison: `docs/verification/spike-image-to-3d.png`.
- Pascal 1.0.3 already has `item` (GLB `asset.src`), `cabinet` (drawers/doors/sink/countertop;
  slab/shaker/raised-arch fronts) and rich `window` params — none used yet.
- Docs cleanup: removed GOAL.md and the pre-rework research plans; `verify` skill rewritten.

## 2026-09-26 — Deployed to Render (free plan)

- **Live:** web https://wright-web.onrender.com (new service `srv-das22f60tbcc73dh28v0`,
  `app/Dockerfile`, repo-root context, branch `rework`); API https://wright-api.onrender.com
  (existing service switched from `deepseek` to `rework`; `DESIGNER_MODEL=qwen/qwen3.7-flash`,
  ALLOWED_ORIGINS adds the web origin). Both auto-deploy on push to `rework`.
- **Supabase schema adoption:** the production DB had Wright's tables but no `alembic_version`,
  so `alembic upgrade head` failed ("relation users already exists"). `scripts/migrate.py` now
  stamps the newest revision the schema reflects, then upgrades — live it stamped
  `a1c2e3f40db7` and added `share_links.expires_at`. Tested on fresh/untracked/partial DBs.
- **Verified live (both sizes):** configurator, flow (share page SSR + OG tags checked by curl),
  real FAL render into the Design Book, real designer proposals (~12–16 s), Save → sign-in sheet.
  Not verified: completing a magic-link sign-in (needs the owner's inbox).
- Supabase redirect URL `https://wright-web.onrender.com/design` added by the owner (magic link
  returns to the app).
- The Render **blueprint** (`exs-da73ruad0e5s73d70k20`) still tracks `deepseek` with auto-sync;
  point it at `rework` or detach it so a push there can't reconfigure these services.
- `E2E_PROXY=<proxy>` lets the e2e scripts reach a deployed site from a proxied sandbox.

## 2026-09-26 — First run against real services

With the owner's keys (OpenRouter `qwen/qwen3.7-flash`, FAL, R2; Postgres unreachable from the
sandbox, so a local SQLite stood in):
- **Designer, real model:** floor warmer / taste question / fit 2M / master to Ultra Super Lux /
  cheaper bedrooms all correct in 10–23 s. Fixed what it exposed: it swapped a sofa for "something
  green" when no green sofa exists (prompt now: be honest, colours come from the look — palettes
  listed per look); ids and markdown leaked into replies (speak in names; `plain()` strips
  markdown); fit_budget result now states before → after totals (the model had said "already
  fits" after cutting 400k); running out of rounds no longer claims "Here's what I changed".
- **Render, real FAL:** capture → nano-banana edit (`mode: viewport`) → copied to R2 → shown in
  the book. Faithful to the capture; niches/beams come from the spec text. (The e2e's image-size
  check reads 0×0 in the sandbox only because headless Chromium bypasses the egress proxy.)
- **Deploy bug fixed:** SQLAlchemy 2.1 maps a bare `postgresql://` to psycopg v3, but we ship
  psycopg2 — the API would have failed on its first query. `db._normalize` pins
  `postgresql+psycopg2://` (tested).
- **Tests are hermetic:** `tests/conftest.py` overrides DATABASE_URL/keys before import — the
  suite had been reading a real `backend/.env` (it would have written test rows to Supabase).

## 2026-09-26 — M7: deploy readiness (stopped at "ready to deploy")

- **Save + Your designs:** a Save button in the configurator top bar is the only place sign-in
  is asked for. With `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY` set it opens an email magic-link
  sheet; without them (dev) the backend's dev user applies. Projects store a tiny versioned doc
  (`format: 'wright-design/1'`, `graphRevision`, Design, render URLs) via the existing
  `/api/projects` (ownership-scoped, 409 on stale revision). `/designs` lists and reopens them;
  a new Build starts a new project. Store gained `open(design)` (fresh history — Build no longer
  leaves a phantom Undo).
- **Guests in production:** the designer, uploads and renders now depend on `get_actor`: the
  signed-in user when a bearer token is sent, else a guest keyed by the browser's
  `X-Wright-Anon` UUID (`lib/auth.ts guestId`). A bad token is still a 401 (never downgraded);
  projects still require sign-in. Risk accepted: a client can rotate its guest id to dodge the
  per-visitor quota — the **global daily caps** are the real spend ceiling.
- **Analytics funnel** (v2 events): home_viewed → unit_chosen → look_chosen → design_built →
  option_swapped → book_opened → share_created → share_opened (+ agent_turn, render_done,
  design_saved). Batched `sendBeacon` to `/api/events`.
- **Deploy config:** `app/Dockerfile` (Next standalone built from the repo root;
  `outputFileTracingRoot` = root; `/health`), `.dockerignore`, `render.yaml` rewritten for
  wright-web + wright-api, `app/.env.example`, `backend/.env.example` trimmed to v2.
  **Fixed:** the API image never ran migrations and production never auto-creates tables — a
  fresh deploy 500'd on first request. CMD now runs `alembic upgrade head` first (`alembic
  check`: no drift).
- Production with neither R2 nor FAL_KEY: render upload returns 503 "Renders aren't set up yet."
  (dev still uses the local store and returns the capture).
- **Verification:** `npm run check` (55 engine + 32 app tests), backend 123 passed (incl. guest
  tests in `test_auth_production.py`); `next build` standalone served with `node app/server.js`;
  **all five E2E suites pass against the production build at 1440×900 and 390×844**
  (`configurator`, `flow`, `agent`, `render`, `save`). Backend smoke-tested with
  `APP_ENV=production` on a fresh migrated SQLite: guest designer 200, no guest id 401, guest
  projects 401. Docker images were NOT built here (no Docker in the sandbox).

### What an operator needs to go live
1. Supabase project: Postgres (`DATABASE_URL`, session pooler) + Auth with email magic links
   (`SUPABASE_URL` on the API; `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` on
   web; add `<site>/design` to the allowed redirect URLs).
2. `OPENROUTER_API_KEY` (+ `DESIGNER_MODEL`) for the real designer; `FAL_KEY` for photoreal
   renders; R2 (`R2_*`) so renders/uploads live on our storage rather than FAL's.
3. Render: apply `render.yaml`; set `WRIGHT_API_ORIGIN` (the API URL) and `NEXT_PUBLIC_SITE_URL`
   on web **before its first build** (both are baked in); tune the GLOBAL_/QUOTA_ caps.
4. Open items: real-device perf (only SwiftShader measured), a real FAL and LLM run, unbound SKUs
   (`data/UNBOUND.md`), "enter room sizes" not built.

## 2026-09-26 — M6: renders

- **Capture → render → book:** a camera button in Room view captures the exact frame with
  Pascal's snapshot pipeline (fixed 1600×1000 landscape from the same camera, whatever the
  screen shape), uploads it (`/api/refs/upload`), and enqueues `/api/jobs/render` with the
  engine's `renderBrief` (room, finishes, products, palette) and the **look's own render style**.
  The result appears in the room's renders sheet and in the Design Book (`/book`).
- **FAL path unchanged in spirit** (`render/fal.py`): the capture is load-bearing structure,
  nano-banana-2/edit only relights and adds material realism; outputs are copied to our storage.
- **No FAL_KEY → honest fallback:** the job returns the capture itself (`mode: "capture"`), shown
  as “3D capture (photoreal rendering not configured)”. Same code path, so it is tested.
- **Local dev store:** with neither R2 nor FAL, uploads land in `backend/.uploads/` and are served
  at `/api/uploads/…` (disabled in production).
- **Cost caps:** per-user daily render quota (existing, 50) + new **global daily caps**
  (`GLOBAL_RENDER_PER_DAY` 400, `GLOBAL_RESOLVER_PER_DAY` 20000) → 429 with a friendly message.
- **`/bake`** (noindex): one design at an authored camera, no chrome — used by
  `npm run posters`. A server-side capture *worker* (headless Chromium next to the API) is NOT
  built: phones capture their own frame, which needs no extra infrastructure. Revisit if
  low-end devices can't run the viewer.
- Fixed: "veined-stone feature wall" descriptions turned whole walls into marble.
- **Verification:** `node e2e/render.mjs` at both sizes (capture → job → 1600×1000 image →
  in the Design Book). A real FAL render was NOT run (no key here).

## 2026-09-26 — M5: the design agent

- **Old resolver deleted** (50 scene-mutation tools, 700-line prompt, chat route, providers).
  `resolver/errors.py` stays (safe failure classification).
- **New surface** (`backend/designer/`): exactly 8 tools — `recommend_look`, `set_look`,
  `set_grade`, `list_options`, `swap`, `set_layout`, `fit_budget`, `ask_user` — over Design
  choices only. System prompt ≈ 500 tokens (cached stable prefix; volatile tail = the engine's
  `describeDesign` + total + focus). `POST /api/designer` is one stateless round (quota +
  usage metering when a real model is used).
- **The loop runs in the browser** (`app/lib/agent.ts`): up to 4 rounds; each tool executes
  against the engine on a working copy; errors return `ERROR: …` with the valid choices so the
  model self-corrects. The result becomes a **preview** (Before/After, Keep/Undo) — the agent
  never edits the saved design directly.
- **No key → deterministic stand-in** (`designer/fake.py`): handles look switches, grades, budgets,
  "warmer/cheaper" swaps via list_options → swap, and taste questions; says plainly when it
  can't do something. Set `OPENROUTER_API_KEY` (+ optional `DESIGNER_MODEL`) for the real one;
  photos need a vision-capable model.
- **UI:** composer on the configurator (bar on phone, conversation panel on desktop); "Not
  sure? Tell us what you like" on the look step (text or up to 3 downscaled photos).
- **Eval:** `app/lib/agent.test.ts` replays recorded model outputs through the real executor and
  engine: invented ids and other looks' ids are rejected, recovery after an error, budgets hold,
  looks never mix, ask_user ends the turn, round limit. Live eval against a real model is not run
  (no key in this environment).
- **Verification:** `node e2e/agent.mjs` (app :3000 + backend :8000) at both sizes: preview →
  Before/After → Keep; budget request lands under the figure → Undo; taste question → Boho.

## 2026-09-26 — M4: product flow + Design Book

- **Flow:** `/` home (gallery of real posters) → `/start` unit (drawn floor plans from engine
  geometry) → `/start/look` (each look in *your* unit; swipe on phone, grid on desktop) →
  `/start/budget` (grade cards with live totals, or a budget slider running `fitBudget`) →
  `/design` configurator → `/book` Design Book → share.
- **Design Book** (`components/book/DesignBook.tsx`, server-renderable): cover with total, grade,
  area, share priced from real products and snapshot date; plan drawing; money by trade; room by
  room finishes + furniture (links to real products, “estimate” tags); full bill of materials;
  sequence of works with checks; contractor quote sheet with blank rates; notes. Print CSS →
  **PDF** via the browser (verified with Playwright `page.pdf`, ~735 KB A4).
- **Share links encode the Design** (`lib/share.ts`, ~100 chars) → `/s/[token]` compiles on the
  server and renders the book with OpenGraph/Twitter tags (absolute poster image) for WhatsApp
  previews. No account or database needed; short tokens arrive with persistence (M7).
- **Budget fitting** is now level-by-level (all affordable Super Lux upgrades — most important
  rooms first — before any Ultra), which reads like a designer's advice.
- **Bug fixed:** client navigation to `/design` read the previous page's query string and
  restarted a default design over the budget-fitted one. Query params are now honoured only on
  `/design` itself; E2E asserts the book shows the fitted mix.
- IBM Plex Sans self-hosted via `@fontsource` (no Google Fonts request); favicon added.
- **Verification:** `node e2e/flow.mjs` — full flow at 1440×900 and 390×844, SSR share page with
  OG tags, PDF, zero page errors. Screenshots in `docs/verification/`.
- Not built (deliberately): "enter room sizes" for arbitrary plans — it needs rule-based
  furnishing for unknown rooms, which would produce worse designs than the curated units.
  The unit step says "pick the closest" instead of faking it.

## 2026-09-26 — M3: the 3D configurator

- **Pascal 1.0.3 viewer, no editor.** `app/viewer/` is the only Pascal importer (lint-enforced).
  `to-pascal.ts` turns the engine SceneModel into a validated Pascal graph; `Stage.tsx` applies
  node-level diffs (create/update/delete) so swaps and look changes don't reload the scene.
- **Dollhouse overview:** walls cut to 1.1 m, door leaves/windows/pendants hidden; camera fitted
  to the plan with room for the controls and turned so the plan's long side follows the screen's
  long side (portrait vs landscape). Pascal's own `down`/`cutaway` modes render hidden walls as
  dotted ghosts — rejected for homeowners.
- **Room view:** authored eye; in portrait the camera aims at the room's hero piece (sofa / bed /
  vanity / kitchen run) so it is always in frame; wider lens indoors.
- **Tap-to-choose:** Pascal `node:click` → Wright target (item, floor, ceiling, wall side,
  kitchen run, door). R3F delivers events to every object on the ray — only the nearest hit per
  native event is used. Camera "dragging" is flagged only on real movement (otherwise Pascal
  swallows taps).
- **Materials:** 1K CC0 PBR library (`npm run textures`), remapped by what each photo actually
  is (the `marble_01` set is limestone blocks, etc.); paint finishes use relief maps only with
  the finish colour; procedural veined marble (light + dark) for all marble/sintered finishes.
- **Configurator UI (desktop + phone):** room chips, look & grade sheet with live totals per
  option, option sheet with exact price deltas (engine-computed) and room/home scope, undo,
  preview bar (Before/After, Keep/Undo — used by the agent in M5), desktop bill column.
- **Posters** (`npm run posters`): stills of every look × plan (overview + reception) captured
  from the real stage — used for poster-first loading and the M4 gallery/look picker.
- **Verification:** `npm run e2e` (dev server on :3000) drives open → room → tap the sofa on the
  canvas → swap (exact total changes) → switch look → switch grade, at 1440×900 and 390×844,
  zero page errors. Screenshots in `docs/verification/`.
- **Performance — honest status:** measured only on SwiftShader (software GL in the sandbox):
  first interactive 3D ≈ 11–20 s, which says nothing about phones. Procedural furniture means no
  model downloads; textures total 6 MB (1K). Device tiers and a real-device measurement (≥ 30 fps
  Room state, < 4 s interactive on a mid-range phone) are still OPEN — needs a physical device.

## 2026-09-26 — M2: the engine

- `compile(design) → { resolved, scene, bom, spec }` (`engine/src/compile.ts`), ~5 ms per design.
- **Resolve** (`resolve.ts`): room override → whole-home override → look default at the room's
  effective grade. Overrides that aren't vetted options for that look/grade, or don't fit the
  room, are ignored and reported as warnings — never kept silently.
- **Scene model** (`scene.ts`): framework-free walls (finish per side), zones (floor/ceiling),
  openings, items (procedural model + sized dims + placement), kitchen runs + backsplash, cameras.
  `app/viewer` converts it to a Pascal graph (M3). Pendants hang from the ceiling; sized slots
  (bed/rug/wardrobe/vanity) are fitted to the placement and priced to size.
- **Bill** (`bom.ts`): quantities from geometry (floor/ceiling m², wall m² net of openings,
  kitchen lm, splash m², baths, door leaves), tile waste allowance, furniture per placement,
  plus labour/MEP estimated per m² and grade. Every line flags real SKU vs estimate.
- **Calibration:** unbound Super/Ultra finish estimates are scaled (×0.75 / ×0.6) so fit-out per
  m² lands in published 2026 turnkey ranges. Current 3BR fit-out (ex-furniture): Lux ≈ 5.5–6.3k,
  Super Lux ≈ 9–11k, Ultra ≈ 15–20k EGP/m². A test pins these bands.
- **Spec** (`spec.ts`): per-room schedules, an 11-stage sequence of works with checks (the seed
  for the later verification layer), and a contractor quote sheet.
- **Design ops** (`design.ts`): `defaultDesign`, `setLook`, `setGrade` (home or room),
  `setLayout`, `listOptions`, `swap` (room or home scope), `describeDesign`. Errors list the
  valid choices so the agent can self-correct.
- **Budget** (`budget.ts`): priority-first greedy over per-room grades (reception, kitchen,
  master weighted by default; user priorities ×4). Deterministic, no LLM arithmetic.

## 2026-09-26 — M1: looks, plans, catalog

- **Engine data model** (`engine/src/types.ts`): grades (Lux / Super Lux / Ultra Super Lux),
  room types, 11 finish surfaces, 21 furniture slots, catalog entries, looks, plans, `Design`.
- **Authoring → data:** `engine/src/authoring/{looks-src,plans-src}.ts` are the human-edited
  sources; `npm run data` expands them into `data/{looks,catalog,plans}.json` + `data/UNBOUND.md`.
  A test fails if the committed JSON drifts from a fresh build.
- **Real SKUs:** 514 of 768 options are bound to real products from the Jul-15 price snapshots —
  Ariika furniture banded into grades by price tercile per category (style keywords steer each
  look; other looks' signature keywords are penalised), Ceramica Cleopatra tiles for Lux
  finishes. 254 are explicit `unbound` placeholders with estimates (`data/UNBOUND.md`): all
  Super/Ultra finishes (imported porcelain, marble, Grohe/Hansgrohe, Italian kitchens), vanities.
- **Furniture geometry = Pascal procedural recipes** (`engine/src/recipes.ts`), not GLBs: sofa,
  chair, table, round table, cabinet, bed, rug, pendant, floor lamp, wall panel. Parametric
  from each product's dimensions, coloured from the look palette, instant to load on phones,
  no IKEA-licensing question. `app/viewer/recipes.test.ts` validates every catalog model against
  Pascal's real `parseRecipe`/`evaluateRecipe` (it caught rounding-radius and plinth bugs).
- **Plans:** 3BR 165 m² and 2BR 126 m² archetypes; walls derived from room rectangles
  (`geometry.ts`, shared edges → one interior wall); every room has a layout with slot
  placements, envelopes, kitchen runs and camera presets. Validators check room overlap,
  openings on walls, envelopes inside rooms, collisions, door swings, and that every look ×
  grade has an option fitting every placement.
- **Sized slots:** beds, rugs, wardrobes and vanities are sized to the placement (products sold
  in sizes/modules); price scales with size at compile. Chairs may tuck under dining tables.
  Openings ≥ 1.4 m are archways (no door leaf).
- **Network note:** R2 (`pub-…r2.dev`) and `editor.pascal.app` are blocked from the build
  sandbox; textures come from `main`'s git history instead (M3).

## 2026-09-26 — M0: clean slate

- Branch `rework` (from `main`). Removed the July app (`frontend/`, `segmentation/`, fonts,
  `mvp.tex`, `Makefile`, `AGENTS.md`, `CONTEXT.md`); inspo images moved to `docs/inspo/`.
- Ported `backend/` and `render.yaml` from `pascal-deploy-proof` by path. Dropped the on-demand
  3D asset generation route (`routes/assets.py`, `services/asset_gen.py`, batch script).
  Fixed a Python 3.11 incompatibility (`typing.TypedDict` → `typing_extensions.TypedDict` in
  `services/sourcing.py`). **143 backend tests pass.**
- New npm workspaces: `engine/` (pure TS) and `app/` (Next.js 16, React 19, Tailwind 4).
- **Decision — Pascal 1.0.3, not beta.5:** Pascal shipped stable `1.0.0`→`1.0.3` (Sep 12–24)
  after the plan was written. Pinned exactly `1.0.3` (three `0.186.1`). `@pascal-app/nodes`
  declares `@pascal-app/editor` as a peer, so it is installed but lint-forbidden.
- Old resolver (`backend/resolver/prompt.py`, `tools.py`, 50 tools) still present — replaced in M5.
