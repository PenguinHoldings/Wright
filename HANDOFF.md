# Handoff — Wright v2

Latest session first. Read `CLAUDE.md`, then `REWORK.md` / `GOAL.md`.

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
