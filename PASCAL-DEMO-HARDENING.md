# Pascal demo hardening execution plan

**Branch:** `pascal-deploy-proof`
**Goal:** make the current Pascal application reliable, legible, and demo-ready before staging.
**Product boundary:** retain Wright's canvas-first, chat-forward shell; do not restore a persistent
Project Path or expose Pascal's professional modeling UI as the default homeowner experience.

## Execution result — 2026-09-19

All tracks below were executed and reviewed. The checklist remains the original acceptance plan;
the evidence is the release record:

- WinError 10013 was reproduced as a restricted-process outbound socket denial and removed from
  user-facing output. Permitted runtime HTTPS reached OpenRouter successfully.
- The resolver/client proposal contract was aligned: mutating calls become a complete reviewable
  proposal in one response, including when room schemes are disabled.
- A real `openai/gpt-5.6-luna` loop used three capped calls and no FAL call. The accepted proposal
  contained exactly five matching actions/products (sofa, rug, coffee table, console, floor lamp),
  EGP 85,483 total, then applied, saved, survived cold reload, and remained consistent in Bill,
  Drawings, and Build.
- Proposal apply now safely rebases revision-only no-op autosaves only when persisted and live
  graphs still exactly match the reviewed base; real graph/domain changes remain stale conflicts.
- Drawings, Bill, Build, homeowner controls, tutorial, and Wright identity were simplified and
  browser-reviewed. Advanced Pascal tools are hidden by default but reachable through `Advanced`.
- Release proof passed: 158 Pascal tests, TypeScript, production build, 143 backend tests, Render
  blueprint, Next artifact, 180 model + 117 texture R2 audit. Docker gates were not requested.
- A final cold-browser pass exposed Pascal viewer beta.5's optional TSL post-processing path
  submitting an invalid WebGPU vertex buffer. Wright now disables only that effect layer through
  the supported `Editor.disablePostFx` prop; the base renderer, authored materials, shadows,
  selection, camera, and editing tools remain enabled. A fresh browser tab then loaded with no
  console-error overlay or failed assets. Non-failing upstream deprecation warnings remain
  (`maxLeafSize`, `THREE.Clock`, and TSL normal naming).

Release evidence: `artifacts/release-proof/release-proof-20260919T183106153Z.json`.

## What success means

A first-time homeowner can open the example apartment, understand where to begin, make a manual
change, ask Wright for a room outcome, review one proposal, apply it, and see the same result in the
canvas, catalog/bill, drawings, and build package. The normal UI uses short labels and progressive
disclosure instead of explanatory paragraphs. Advanced Pascal tools remain available but secondary.
The browser, backend, assets, and agent loop complete without console, HTTP, socket, or persistence
errors.

## Design direction

Wright should feel like a calm architectural instrument, not a dashboard or a blog.

### Tokens

- Paper `#F7F6F2`: quiet workspace ground.
- Panel `#FFFFFF`: interactive surfaces.
- Ink `#1E211F`: primary controls and type.
- Muted `#727873`: secondary facts only.
- Brass `#9A7646`: selection, Wright mark, and one primary emphasis.
- Hairline `#DDDCD5`: grouping without card-heavy chrome.
- Type: keep the existing restrained sans-serif; use weight and spacing, not decorative display
  typography. Body copy is 12–13 px and never used to explain product philosophy.

### Layout

```text
┌ Wright / project ─── Viewport Catalog Bill Drawings Renders Build ─── Save ┐
├───────────────┬─────────────────────────────────────────────────────────────┤
│ Wright rail   │                                                             │
│ short prompt  │                    live apartment canvas                    │
│ conversation  │                                                             │
│ proposal card │                                                             │
├───────────────┴─────────────────────────────────────────────────────────────┤
│ selected tab: one primary action, compact status, details on demand         │
└─────────────────────────────────────────────────────────────────────────────┘
```

- Left align controls and status. Keep the apartment as the richest visual object.
- Each non-viewport tab starts with one obvious primary action and at most three summary facts.
- Empty states say what to do next in one sentence.
- Detailed provenance, revision, professional-review, and implementation notes live behind
  `Details`, `Issues`, or an advanced disclosure—not as permanent paragraphs.
- Onboarding is a dismissible/restartable tutorial shown after the direction choice, not repeated
  prose embedded throughout every panel.

### Self-critique before implementation

The risk is replacing verbose prose with generic rounded SaaS cards. Avoid that by using the plan,
bill line, drawing sheet, and work package themselves as the interface. Borders encode selection or
state; cards are not decorative. The memorable element remains the live apartment plus the Wright
architectural mark.

## Execution tracks

### R0 — reproduce and repair runtime failures

- [ ] Reproduce `[WinError 10013]` through the same `/api/chat/stream` path used by the browser.
- [ ] Separate sandbox/firewall failure from application configuration or retry logic.
- [ ] Make resolver errors user-actionable and redact keys/provider payloads.
- [ ] Ensure timeout, DNS, permission, 401, quota, and provider errors terminate SSE cleanly and do
  not leave the composer stuck.
- [ ] Run backend and Pascal tests after the fix.

Expected: a permitted network process reaches OpenRouter; a blocked process reports a short useful
message instead of a raw Python socket exception.

### U1 — simplify Drawings and Build

- [ ] Replace essay-like subtitles and explanatory paragraphs with a primary action, compact status,
  and progressive disclosure.
- [ ] Drawings opens on a sheet list/preview with `Open sheet` as the obvious first action.
- [ ] Build opens on work packages with one state, owner, next action, and issue count per package.
- [ ] Keep revision/professional-review truth accessible under `Details`; never remove safety data.
- [ ] Preserve all existing transaction actions and tests.

Expected: a new user can identify the first useful action in under five seconds without reading a
paragraph.

### U2 — simplify Pascal controls and add tutorial

- [ ] Default homeowner chrome exposes Select, room/design actions, view controls, and references.
- [ ] Move Zone/Measure/X and technical construction tools behind `Advanced build tools` with plain
  labels and tooltips.
- [ ] Remove duplicate or unexplained icon-only controls from the default route.
- [ ] Add a four-step, dismissible tutorial: navigate the model; select/edit an object; ask Wright;
  review/apply a proposal. Persist completion and offer `Show tutorial` in a help affordance.
- [ ] Verify keyboard focus, reduced motion, mobile width, and canvas persistence.

Expected: default chrome supports the homeowner journey; professional tools are discoverable without
dominating it.

### U3 — integrate Wright identity

- [ ] Use the existing architectural Wright mark consistently in the navbar, chat identity, loading,
  empty/error states, and tutorial.
- [ ] Remove stray text-only or Pascal-first branding from the customer route.
- [ ] Keep the mark quiet: one brass accent, no oversized logo treatment.

Expected: screenshots read as Wright immediately while the apartment remains dominant.

### V1 — full deterministic app sweep

- [ ] Home, new project, saved project, auth callback, health, API proxy, catalog, asset and texture
  delivery all return successfully.
- [ ] Exercise every visible tab, left-rail mode, modal, empty state, direct manipulation path,
  proposal review, reject, apply, undo, redo, save, and reload.
- [ ] Confirm one canvas after ten tab switches, zero console errors, no failed chunks, and no missing
  assets/material textures.
- [ ] Run Pascal tests/typecheck/build, backend tests, migration head, release proof, and R2 audit.

Expected: no reproducible deterministic error remains; any external blocker names the exact service
and missing authority.

### V2 — real capped OpenRouter design loop

- [ ] Confirm the configured model and current price before sending.
- [ ] Cap the run to three resolver calls and no FAL render call.
- [ ] Ask for one bounded living-room design change using only eligible catalog products.
- [ ] Inspect returned tools and proposal for geometry validity, exact product identity, bill truth,
  protections, uncertainty, and absence of invented facts.
- [ ] Apply once, verify canvas/bill/drawings/build consistency, undo, redo, save, and cold reload.
- [ ] Record latency, token/cost metadata where available, provider errors, and the final evidence.

Expected: one real, reviewable OpenRouter design turn completes end to end for less than the stated
cost cap and leaves the project recoverable.

## Delegation

- LunaMax reliability agent: R0 plus backend/SSE tests.
- LunaMax product UI agent: U1 and the relevant stage-panel tests.
- LunaMax interaction agent: U2/U3, tutorial, Pascal control hierarchy, and responsive checks.
- Primary agent: integration, browser critique, V1/V2 real-agent loop, asset proof, full test sweep,
  and final review. Agents do not commit; the primary agent reviews and packages the result.

## Stop conditions

- Do not call FAL or another paid render provider during this pass.
- Stop real OpenRouter work after three calls or the declared cost cap.
- Do not weaken catalog identity, protected choices, revision checks, or professional-review warnings
to make the interface appear simpler.
- Preserve unrelated dirty files and the old DeepSeek deployment.
