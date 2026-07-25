# Wright — Project Context

## What is Wright
**Wright is the operating system for apartment fit-out** (settled 2026-07-11). In
MENA, China, South/Southeast Asia, and Eastern Europe, units are predominantly
delivered core-and-shell or semi-finished — a forced, five-figure, fragmented purchase.
Wright owns the pipeline end to end: import the space (floor plan → LiDAR scan →
photos later) → professional design in the 3D scene from the buyer's references,
including construction-intent annotations (wall removals, electrical/water points) →
real regional materials and furniture in photoreal detail → a grade-tiered, budget-fit
bill of materials → purchase through Wright → execution by vetted contractors with
Wright as verification agent (spec-defined milestones, Wright inspects, client pays on
sign-off).

The core thesis (full argument in `main.tex`): the designer directs, the model produces,
and **the scene — not the pixel — is the medium**. Wright is a compiler for design
intent: Resolver → Mutator → Scene → Render. The business moat is downstream of the
technical one: the scene IR yields a machine-readable scope — exact materials,
quantities, grades, placements — which is what lets Wright verify milestones, capture
the materials transaction, and fix the trust failure that reduced every prior fit-out
marketplace (Tubatu, Qijia, Houzz) to lead-gen.

- **Wedge customer: the end buyer**, reached B2B2C through developers/brokers (Nawy
  Unlocked archetype). Designers/studios are served, not targeted (the Figma pattern);
  the pro-grade workspace stays.
- **Launch market: Cairo/New Cairo only.** Revenue = materials/furniture take rate +
  project-management fee, not SaaS seats.
- **Hard lines**: "Wright quantifies and specifies; humans certify" (never stamped
  MEP/structural drawings); never the general contractor (verification agent only;
  escrow is a deferred, evidence-gated decision).
- Future domains (fashion, fabrication, architecture — see `main.tex` §5) are vision,
  not roadmap.

### Still-standing product decisions (2026-07-03)
- **Style Profile killed as a taste object** — references = library + factual VLM
  index + confirmed-decisions log.
- Viewport quality and direct manipulation are the "real tool" signal; render is the
  co-founder's lane (W5 seam).
- Agent asks at most one visual question per turn, only on genuine ambiguity.

---

## Active roadmap
`research/fitout-plan.md` is the definitive plan: what survives from W1–W6, the
re-scoped Bill (grades + budget allocator), the new W7 construction-annotation and
W8 catalog/execution-ops workstreams, the YC evidence ladder, and the deferred-decision
gates. `research/final-mvp-plan.md` remains the implementation reference for the
surviving W1–W6 workstreams. `HANDOFF.md` tracks per-session engineering state and
gotchas.

Business grounding (gates, kill criteria, competitive landscape) lives in
`research/business/`; the scene-IR/waypoint thesis research in
`research/scene-ir-and-waypoints.md`.

---

## Stack (current)
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Vite; `@react-three/fiber`
  deterministic PBR viewport (no diffusion in the edit loop)
- **Backend**: FastAPI (stateless — the scene lives in the frontend)
- **Resolver**: small LLM via OpenRouter, typed tool calls, client-driven agentic loop
- **Photoreal render**: FAL.ai behind `/api/render` (W5 contract)
- **State**: browser `localStorage` only — no database

See `CLAUDE.md` for commands, architecture detail, and the viewport HMR protocol.

---

## Design Language (redone 2026-07-12 — Cursor/Claude register)

Wright is a quiet instrument: a light, near-silent shell where the only saturated things
on screen are the user's space (the 3D viewport), their references, their renders, and
the numbers that price it.

- **Feeling**: a tool, not a mood board. Hairline borders, sentence case, nothing performs.
- **Color**: warm paper-white ground (`#FAFAF8`), white panels, ink text (`#1B1A17`),
  brass accent (`#8C6F4A` — the old gold `#B5966D` survives only as highlight fills/rings).
- **Typography**: IBM Plex Sans everywhere; IBM Plex Mono strictly for measured data
  (dimensions, m², EGP) — the "dimension text on a drawing" signature. Fraunces is gone.
- **Structure**: Home (composer + Looks + continue) → Workspace: thin top bar (project
  name, ambient bill total, Render), 380px chat rail, stage tabs Viewport · References ·
  Bill · Renders (the Claude-artifacts pattern). The Studio surface is dead.
- **Transcript**: streamed prose, tool runs collapsed into activity groups, a checkpoint
  card per mutating turn (changes · bill delta · Undo) — the Cursor/Replit register.
- **Reference**: study Cursor web, Claude.ai, and Claude Design before adding UI.
- **Product surface**: zero developer furniture on screen — dev chrome hides behind `?dev`.

---

## Session Log
_Update this at the end of every session._

| Date | What was built | What's next |
|------|---------------|-------------|
| 2026-03-25 | Product planning — original phase framing (since superseded by `research/final-mvp-plan.md`) | Start Phase 1 implementation |
| 2026-06-13 | Planning session — full specs for Resolver v2 (Plan A) and Scan-to-Wright via RoomPlan (Plan B) appended to `HANDOFF.md` | Start A1 (delete/undo) or B1 (parser + endpoints) |
| 2026-06-17 | Finished Plan A resolver (A3 ref-resolution v2, A4 scale/describe/lighting, redo fix) + rebuilt the chat into a client-driven **agentic loop** with faithful memory, model-readable placement errors, token-streamed narration, markdown, live OpenRouter model picker, and a full editorial UI rework (mallet loader, studio atmosphere, composer). `resolver-v2`, 52 tests green. GTM: pitch Nawy Unlocked → YC Fall 2026. | Render fidelity for the Nawy demo; item-selection UI; merge `resolver-v2` → `main` |
| 2026-07-03 | Product direction settled: Wright = live design session workspace. Wrote `research/final-mvp-plan.md` (W1–W6) + business due-diligence memos. Style Profile killed as taste object. | Execute W1 (viewport) |
| 2026-07-11 | W1 largely landed on `main` (camera rig, HDRI, 2K textures, ceilings/baseboards, chrome diet, gizmos, camera-follows-edit). Docs consolidated. **Pivot settled: Wright = end-to-end fit-out OS for core-and-shell** — end buyer via developer channel, Cairo launch, grade-tiered budget-fit BOM, verification-agent execution model. Wrote `research/fitout-plan.md`. | Execute per fitout-plan: W2/W3 (references + ask_user), re-scoped W4 Bill, W7 annotations; start W8 distributor/contractor meetings |
| 2026-07-21 | **W7 construction annotations + scope-of-work + budget allocator** — the "buildable, verifiable, budget-fit scope" half of the IR thesis. `AnnotationNode` in the IR + markup overlay + quantities; `scopeOfWork()` milestones with acceptance criteria in the spec sheet; `allocateBudget()` fitting finish grades to a target, wired into the live bill + a `set_budget` resolver tool. 122 frontend / 10 backend tests green. See HANDOFF (2026-07-21). | Drive `annotate_construction` through a real resolver run + screenshot the overlay (backend was stale this session); then W8 distributor/contractor meetings |
