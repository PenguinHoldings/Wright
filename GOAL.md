# Goal: build Wright v2 — the fit-out configurator

You are building Wright v2 from a clean slate on branch **`rework`** of `PenguinHoldings/Wright`. Work autonomously through the milestones below, committing and pushing to `rework` after each one. Do not ask questions unless you are truly blocked; make the reasonable call, record it in `HANDOFF.md`, and keep going.

## Read first (in this order)

1. `REWORK.md` — the product plan and architecture. It is the authority; this prompt operationalizes it.
2. `LOOKS.md` — the four looks (Sand & Linen, Quiet Luxury, Neo-Classic, Boho) × three grades (Lux, Super Lux, Ultra Super Lux).
3. Ignore every other doc in the repo for direction (`CLAUDE.md`, `CONTEXT.md`, `HANDOFF.md`, `research/*`, `main.tex` are stale). You will rewrite `CLAUDE.md` and `HANDOFF.md`.

## What Wright v2 is

An English-only, mobile-first web app for **upper-class, Westernized Egyptian buyers** finishing a core-and-shell compound apartment. The user picks their unit, picks a look, sets a grade/budget, and lands in a **3D configurator** of their own apartment (Pascal's viewer, zero editor chrome) where they tap any furniture piece or surface to swap between vetted options, live, with a running total. The output is a shareable **Design Book**: photoreal renders, finish schedule, priced bill of materials, sequence of works, and a contractor quote sheet.

Core architectural rule: **a design is a small JSON list of choices (`Design`), never a 3D scene.** The scene, bill, spec and renders are compiled from it. Taste lives in human-authored look data; the LLM only chooses among vetted options.

## Hard constraints

- **Branch:** all work on `rework`. Never merge other branches in. Port code **by path**: `git show origin/pascal-deploy-proof:<path>` or `git checkout origin/pascal-deploy-proof -- <path>`, then adapt. Every ported file should be something `REWORK.md` §4 lists as "Keep".
- **Pascal:** use `@pascal-app/viewer`, `@pascal-app/core`, `@pascal-app/nodes` pinned to exactly `1.0.0-beta.5`. **Do not use `@pascal-app/editor`.** Only `app/viewer/**` may import `@pascal-app/*`; everything else talks to the adapter. The reference integration is `pascal-experiment/` on `pascal-deploy-proof` (bridge `lib/wright-pascal.ts`, `lib/wright-material-library.ts`, `lib/viewer-quality.ts`, `components/wright-pascal-host.tsx`) — read it, port the bridge/material pieces, discard the UI.
- **Post-processing:** keep Pascal's TSL post-FX disabled by default (`disablePostFx`) — it caused an invalid WebGPU draw on Chrome in beta.5.
- **English only.** No Arabic, no RTL.
- **No editor UI, ever:** no toolbars, gizmos, move/rotate/delete, wall tools, layer panels, tab bars with many items, dev chrome in production.
- **Model never invents:** the agent can only pick option IDs returned by `list_options`; never SKUs, prices, or geometry. Prices and budgets are computed in code.
- **Secrets:** read keys from env (`OPENROUTER_API_KEY`, `FAL_KEY`, R2/Supabase vars). Never commit secrets. If a paid API isn't configured, build behind the interface with a deterministic fake and keep going.
- **Commits:** one logical change per commit, clear messages, no `Co-Authored-By` trailer. Push after each milestone (`git push -u origin rework`, retry with backoff on network errors).
- **Keep the suite green on every commit:** typecheck, lint, unit tests, build.

## Target repo layout

```
app/        Next.js (App Router), TypeScript, Tailwind v4, mobile-first
  viewer/   the ONLY importer of @pascal-app/* — configurator stage + camera states
  bake/     headless capture route (same viewer, preset cameras), used by render jobs
engine/     pure TS package (no React): plans, looks, compile, layout, budget, bom, spec
backend/    FastAPI (ported): auth, projects, share, account, events, jobs, quota/usage,
            storage (R2), safe_fetch, sourcing, render (FAL), chat (new 8-tool surface)
data/       looks/*.json, plans/*.json, catalog/*.json, prices/* (ported snapshots)
```

Use npm workspaces for `app` + `engine`. Remove the old July app (`frontend/`, `mvp.tex`, `segmentation/`, `JetBrainsMono-1.0.3/`, `Ui inspo/` → move inspo images to `docs/inspo/`), keeping `REWORK.md`, `LOOKS.md`, `GOAL.md`, `main.tex` (vision, historical), `research/` (reference).

## Milestones

Each milestone ends with: all checks green, a short `HANDOFF.md` entry (what shipped, decisions, what's faked/placeholder, next), commit, push.

### M0 — Clean slate + skeleton
- Remove the old app as above. Scaffold `app/` (Next.js) and `engine/` (TS package with vitest). Root scripts: `npm run typecheck | lint | test | build` across workspaces.
- Port `backend/` infra from `pascal-deploy-proof` (auth, db + alembic migrations, projects, share, account, events, jobs, quota, usage, storage, safe_fetch, sourcing, render, resolver providers/openrouter + errors) with its tests. Drop routes/features REWORK §4 drops. `python -m pytest backend/tests -q` green.
- Rewrite `CLAUDE.md` for v2 (stack, commands, architecture rules above). Start a fresh `HANDOFF.md`.
- **Accept:** fresh clone → install → all checks pass; app boots to a blank home page; backend `/api/health` returns 200.

### M1 — Data: looks, plans, catalog
- `engine/looks`: zod schema for a Look exactly as `REWORK.md` §2.2 + `LOOKS.md` describe (palette roles, `finishes[surface][grade]`, `furniture[room][slot][grade]`, rules, references, render_style). Encode all four looks from `LOOKS.md` as `data/looks/*.json`.
- Options must reference catalog entries. Bind to real SKUs where the ported price snapshots or catalog allow; otherwise create catalog entries marked `"unbound": true` with a realistic placeholder name, dimensions, and a price estimate derived from the grade bounds in `LOOKS.md`. Emit `data/catalog/UNBOUND.md` listing every placeholder so a human can source them.
- Furniture 3D: reuse the optimized GLBs from the ported asset manifest as geometry **stand-ins** by category and size (the IKEA products don't fit this segment as products, but their meshes can stand in until real models exist). Record the stand-in mapping explicitly.
- `engine/plans`: plan schema (rooms, walls, openings, room types incl. `reception`) + two archetype units: **2BR ~120 m²** and **3BR ~165 m²** typical of new Cairo compounds, each with reception, family living, kitchen, bedrooms, baths. Author per-room **layout variants with named slots** and **camera presets** (port and generalize `frontend/src/scene/curated-layout.ts`, `schemes.ts`, `kitchen-layout.ts`, `kitchen-run.ts`, `build-rooms.ts` from `pascal-deploy-proof`).
- Validators: every look covers every surface × grade and every slot × grade; every option resolves to a catalog entry; every slot's options fit its size envelope.
- **Accept:** `engine` tests prove all four looks × three grades × two plans validate with zero errors.

### M2 — Engine: compile, layout, budget, BOM, spec
- `Design` type (REWORK §2.1). `compile(design) → { pascalSceneGraph, bom, spec }`.
- Layout: place slot items from the chosen layout variant; validate with ported `placement.ts`, `collision.ts`, `obstacles.ts`, `openings.ts` (door swings, clearances). Hide options that don't fit a slot envelope.
- BOM: quantities from plan geometry (floor m², wall m² net of openings, ceiling m², counts), grouped by trade, priced from catalog; port logic from `pascal-experiment/lib/domain-bill.ts` / `catalog-binding.ts` where useful.
- `fitBudget(design, budgetEgp, priorities?)`: deterministic grade mix per line to land at or under budget, respecting priorities. Unit-test edge cases.
- Spec: sequence of works (demolition → MEP rough-in → plaster → gypsum → tiling → paint → fixtures → furniture), finish schedule, contractor quote sheet (labour lines with blank rate columns).
- Compile → Pascal graph via the ported bridge. Material mapping from look finishes to Pascal materials.
- **Accept:** snapshot tests for compiled output of each look × grade on both plans; budget fitter tests; compile of a full design < 50 ms.

### M3 — The 3D configurator
- `app/viewer/`: `<Viewer selectionManager="custom">` + own camera controls; load the built-in node plugin once; exact behaviour in `REWORK.md` §3A:
  - camera states **Overview** (dollhouse, hero framing, wall cutaway), **Room** (isolate room, authored preset pose), optional **Walk**; clamped orbit + pinch, no pan; double-tap resets; animated transitions between rooms.
  - **tap-to-choose:** only look-defined slots/surfaces are hit-testable → outline → bottom sheet with 2–4 options (thumbnail, name, price delta) → live swap via graph node updates (not scene reloads) → total ticks.
  - look switch and grade switch re-skin live; preload the next look's assets.
  - before/after preview mode (used later by chat): apply a proposed `Design` to a preview, toggle Before/After, Keep/Undo.
- Performance (§3A): poster image first, fade canvas in on `onSceneReadyChange`; load assets per room; `maxFps` 30 on mobile; `renderPaused` when covered; device tiers (WebGPU+postFX / WebGL / renders-only fallback).
- **Accept:** Playwright drives the flow at 390×844 and 1440×900: open design → switch rooms → tap sofa → pick option → total changes → switch look → switch grade. Screenshots saved to `docs/verification/`. Measure fps and time-to-interactive with CPU throttling ×4; record numbers in `HANDOFF.md` against the gate (≥ 30 fps Room state, < 4 s to interactive).

### M4 — The product flow + Design Book
- Screens (REWORK §5.2), one decision per screen: **Home** (gallery of pre-rendered designs + "Start with your apartment") → **Your apartment** (pick archetype unit; "enter room sizes" fallback using ported `pascal-experiment/lib/room-layout.ts`) → **Pick a look** (swipeable full-bleed cards, the look in *your* unit) → **Budget** (grade chips + budget slider with live total, uses `fitBudget`) → **Configurator** (M3) with the Design Book as a sheet (mobile) / right column (desktop) → **Share/Export**.
- **Design Book** page (REWORK §3.1): cover, per-room renders + finish schedule + furniture list, BOM by trade, sequence of works, contractor quote sheet. Server-rendered **share page** with OpenGraph image (hero render + total) for WhatsApp previews. **PDF export** of the Design Book.
- Design system from scratch (REWORK §5.3): new tokens, IBM Plex Sans, tabular figures for EGP/m², light photographic aesthetic, single accent, copy ≤ one line per block. Study the reference products listed in §5.4; no tabs row, no toolbars, no explanatory paragraphs.
- Auth only at save/share (port backend auth); anonymous designs live in local state until then.
- **Accept:** Playwright end-to-end: home → unit → look → budget → configurator swap → open Design Book → share link renders server-side with OG tags → PDF downloads. Screenshots at both viewports reviewed against the anti-slop rules; fix anything that violates them.

### M5 — The design agent
- Replace the old 50-tool resolver. New tool surface exactly (REWORK §2.5): `recommend_look`, `set_look`, `set_grade`, `swap`, `list_options`, `set_layout`, `fit_budget`, `ask_user`. Tools operate on `Design` JSON; the backend stays stateless; tool calls execute client-side against the engine.
- New system prompt < 1,500 tokens: role (a designer working within the chosen look), the Design JSON, the tool contract, tone. Cached stable prefix + volatile tail.
- Composer at the bottom of the configurator; agent edits apply as a **preview** (M3 before/after), user Keeps or Undoes.
- Interpreter: "Not sure? Show me photos you like" → vision model → preference vector → ranked looks with one-line reasons.
- Eval harness (port the pattern): fixtures of requests ("make it warmer", "cheaper bedrooms, keep the reception", "I hate grey") → assert only valid option IDs, budget respected, no look mixing. Run live only if `OPENROUTER_API_KEY` is set; otherwise run against recorded fixtures.
- **Accept:** eval passes on recorded fixtures; no tool path can produce an option outside the look/grade.

### M6 — Renders
- `app/bake/` headless route renders a `Design` at a preset camera using the same viewer (`disablePostFx`, `sceneReadyMaxWaitMs`). Backend job: headless Chromium captures → `render_from_viewport` (`nano-banana-2/edit`, ported `backend/render/fal.py`) with the look's `render_style` + reference images → R2 → attached to the design.
- Pre-bake look × plan hero renders for the home gallery and look picker (script + cached outputs).
- Capture button in Room state → job → image fades into the room gallery and Design Book.
- Cost caps via ported quota/usage: per-user render limits, global daily cap.
- **Accept:** with `FAL_KEY` set, one real render per look is produced and stored; without it, a deterministic placeholder pipeline passes the same tests.

### M7 — Deploy readiness
- Projects persist `Design` JSON with versions; share links (port expiry/revocation); analytics events for the funnel (start → unit → look → budget → swap → book → share).
- Deploy config for web (Next standalone) + backend (port and update `render.yaml`/Dockerfiles). Do **not** create paid resources or run production migrations; stop at "ready to deploy" and list exactly what the operator must provide (accounts, env vars, DNS).
- **Accept:** production build of both services runs locally against a local Postgres/SQLite; full Playwright E2E passes against the production build.

## Definition of done

A first-time visitor on a phone can go from the home page to a shareable Design Book of a finished 3BR apartment in one of the four looks in under 3 minutes, swapping at least one item live in 3D along the way; the share link previews correctly; every price in the book traces to a catalog entry (bound or explicitly flagged unbound); all checks and the E2E suite are green on `rework`; `HANDOFF.md` states honestly what is real, what is placeholder, and what an operator must do to go live.

## When to stop and report instead of guessing

- A Pascal viewer API needed for §3A doesn't exist or behaves differently in beta.5 → document the gap, implement the smallest workaround inside `app/viewer/`, and flag it.
- The perf gate fails on the renders-capable tiers after reasonable optimization → ship the renders-only fallback for that tier and report the numbers.
- Anything that would require paid accounts, production data, or credentials you don't have.
