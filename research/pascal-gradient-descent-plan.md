# Wright x Pascal: gradient-descent integration plan

**Status:** active experiment plan

**Branch:** `experiemnts/fork`

**Decision:** keep the legacy viewport available as a fallback, but never load both editors in the Pascal browser route.

## Objective

Prove or reject Pascal as Wright's editor foundation by improving one measurable part of the
same product loop at a time:

> edit by hand -> Wright reads the edit -> Wright edits the same model -> inspect -> undo ->
> reload -> produce construction and commerce outputs

This is not a broad rewrite plan. Each iteration begins from a known-good production build,
changes one variable, and is kept only when it improves the named metric without regressing the
shared-scene contract.

## Verified baseline

The experiment already has:

- One Pascal canvas with no legacy R3F viewport in its module graph.
- Reversible Wright/Pascal conversion for the current apartment scene vocabulary.
- Manual Pascal changes and Wright tool calls operating on the same Pascal scene store.
- Separate experiment persistence that cannot overwrite the original Wright project.
- Wright AI, catalog, references, bill, drawings, renders, and build-readiness surfaces.
- A successful isolated Luna tool-call run that changed a floor material and survived reload.
- A production shell of 19.0 KiB raw / 5.4 KiB gzip.
- A deferred Pascal editor payload of 5,381.0 KiB raw / 1,512.7 KiB gzip.
- One canvas across all six desktop stages, a working 390 x 844 mobile layout, and zero browser
  errors or broken images in the latest production sweep.

See `pascal-experiment/VERIFICATION.md` for the evidence and reproduction contract.

## The optimization loop

Every iteration uses the same six-step loop:

1. **Name one failure or uncertainty.** Attach a screenshot, trace, timing, or fixture.
2. **Choose one variable.** Do not combine visual hierarchy, behavior, and performance changes.
3. **Make the smallest reversible change.** Prefer a single component or boundary.
4. **Run the narrow check.** Test the changed behavior before the full suite.
5. **Run the invariant checks.** Production build, one canvas, shared scene, persistence, browser
   errors, and no legacy renderer import.
6. **Keep or revert.** Record the measurement. A prettier screenshot is not sufficient evidence
   when the change adds weight, latency, ambiguity, or model-state divergence.

For performance work, take five cold measurements, discard obvious environmental outliers, and
compare the median with the previous accepted baseline. Keep a pass when it materially improves
the target metric and does not regress another key metric by more than 5%. Establish device and
network profiles before assigning absolute time budgets.

## Phase 0: preserve the current checkpoint

**Goal:** make the current frontend and verification evidence recoverable before further work.

- Push frontend refinement commit `93e9d15` and this plan.
- Tag the measurements above in the verification log.
- Preserve unrelated untracked `.agents/` and `frontend/scripts/_*.mjs` files.
- Do not delete or reorganize the legacy editor during the experiment.

**Exit:** the remote branch contains the reproducible production checkpoint and this plan.

## Phase 1: remove generic AI styling

**Hypothesis:** Wright feels more credible when the agent is presented as an editing mode inside
an architectural instrument, not as a chatbot bolted onto one.

### Iteration 1A - identity mark

- Remove the Lucide `Bot` rail icon and `Sparkles` panel icon.
- Draw one small repo-native SVG mark: an architectural plan corner/right angle with one control
  point. It should read at 14-20 px and share the Pascal toolbar's stroke weight.
- Label the surface `Wright`; keep `Luna` as quiet model metadata, not product identity.
- Avoid gradients, glow, stars, magic wands, robots, brains, and animated shimmer.

**Check:** rail recognition at desktop and mobile sizes, visible keyboard focus, monochrome and
high-contrast legibility. Ask an unprompted viewer what the control opens; do not explain the
symbol first.

### Iteration 1B - hierarchy

- Make the viewport and the user's apartment the saturated focal point.
- Reduce rail/header competition and remove labels that repeat information already visible.
- Normalize panel padding, control height, border radius, and toolbar stroke density against the
  Pascal-native controls.

**Check:** desktop viewport, AI-open, and References screenshots at the same dimensions. Keep the
change only if the primary action and current stage are easier to identify without adding chrome.

### Iteration 1C - agent transcript

- Replace raw tool details with one compact checkpoint per mutating turn: what changed, bill
  delta when applicable, and Undo.
- Keep reasoning transient and subordinate. Preserve exact failed-action details behind a
  disclosure.
- Make clarification questions explicit choices rather than conversational ambiguity.

**Check:** a user can identify the last model mutation and undo it without reading the transcript.

**Phase exit:** Wright has a distinctive architectural agent identity and no generic AI iconography.

## Cursor-level polish acceptance bar

Cursor is the interaction-quality benchmark, not a skin to copy. Wright should borrow its
discipline while remaining recognizably an architectural instrument. Current Cursor releases
make several useful product-level commitments: persistent layouts, keyboard navigation, stable
prompt controls during background work, smooth long transcripts, direct navigation from an agent
result to the edited object, visible review/undo actions, and deliberate handling of focus and
unread state. Translate those ideas into spatial-design behavior:

- **Everything has a stable home.** Opening Wright, Build, Catalog, or an artifact must not make
  core controls jump, change sides, or cover the current selection unexpectedly.
- **The viewport remains primary.** The agent rail and artifact views support the model instead of
  turning the editor into a chat product. The selected room/object stays legible while Wright runs.
- **Actions are inspectable.** Clicking a completed action selects and frames the changed Pascal
  object; failed actions identify the affected object and the recovery path.
- **Review is first class.** Every mutating turn exposes changed objects, relevant bill delta,
  Keep/Undo, and a path back to the exact model element, analogous to Cursor's file/diff review.
- **The composer is physically stable.** Streaming, tool execution, model metadata, errors, and
  mobile keyboard appearance cannot move or obscure the input actions.
- **Keyboard operation is complete.** Stage switching, rail switching, send/newline, cancel,
  object review, Keep/Undo, and focus return all have discoverable shortcuts and visible focus.
- **Long sessions stay calm.** Hundreds of transcript events must scroll smoothly, collapse into
  meaningful checkpoints, restore after reload, and preserve the user's reading position.
- **State transitions never flash.** Lazy surfaces use shape-matched placeholders; empty, loading,
  running, blocked, failed, saved, and offline states have stable geometry and plain language.
- **Density is intentional.** Default density should match Cursor's compact working-tool register,
  with touch-safe mobile controls and no oversized cards, ornamental gradients, or dashboard chrome.
- **Polish includes latency.** Buttons acknowledge input within one frame, longer work exposes a
  truthful state, cancel works, and optimistic UI is used only where rollback is reliable.

### Polish review protocol

For each frontend pass, capture the same state set at the same dimensions:

1. Cold loader.
2. Empty Wright panel.
3. Wright streaming and executing tools.
4. Completed mutation with review/undo.
5. Ambiguous request requiring a decision.
6. Failed mutation with recovery.
7. References and Bill over the persistent viewport.
8. Mobile viewport, panel, and on-screen keyboard composition.

Review side by side for alignment, hierarchy, control movement, content clipping, focus, scroll
position, state clarity, and time to interaction. Fix one class of defect per pass. A phase is not
"Cursor polished" while loading, failure, long-history, keyboard, or mobile states are visibly
rough even if the empty-state screenshot is attractive.

### Findings from the supplied Cursor Web Onboarding sequence

The 13-screen Mobbin capture supplied for this experiment is the visual-quality reference. Do
not commit or redistribute the captured images; use these extracted principles:

- **One decision per state.** Each onboarding step asks for one thing and gives the primary action
  the strongest contrast. Wright should apply this to import, reference selection, ambiguity,
  budget, render approval, and export instead of stacking several competing cards.
- **A fixed interaction column.** Cursor holds headings, fields, supporting copy, and actions to a
  consistent narrow measure even on a very wide canvas. Wright panels should establish similarly
  stable text and composer measures while allowing the 3D model to consume the remaining space.
- **Negative space communicates focus.** Empty space is structural, not an invitation to add tips,
  illustrations, feature badges, or gradients. The model should supply Wright's visual richness.
- **Very shallow visual layering.** Most states use background, hairline field/group, and primary
  button—rarely nested cards. Remove containers whose only purpose is to contain another control.
- **One dominant action.** Primary actions use ink/white contrast; skip, back, learn more, and later
  actions are quiet text. Brass is reserved for focus, selection, and measured highlights rather
  than filling every call to action.
- **Consistent geometry.** Control heights, radii, label spacing, content width, and vertical rhythm
  remain stable across authentication, consent, integrations, and completion states. Wright should
  define and test the same constants across AI, Catalog, References, Bill, and modal workflows.
- **Progressive disclosure.** Cursor does not explain the whole product on every step. Wright should
  show the next necessary decision and let the viewport demonstrate the system.
- **Product mark, not AI mascot.** Cursor's cube appears as a restrained brand anchor. Wright needs
  its own plan-corner mark; do not imitate the cube or use generic AI symbolism.
- **Context can change tone without losing geometry.** The capture moves from near-black account
  entry to bright setup/account surfaces while preserving type, spacing, and control proportions.
  Wright remains paper-light by default, but overlays and focus modes can deepen contrast without
  inventing a second design system.
- **Utility lists remain lists.** The integrations and account surfaces use aligned rows, compact
  icons, plain descriptions, and trailing actions. Catalog/Bill/Build should prefer structured rows
  where comparison matters instead of turning every item into a large dashboard card.

Do not copy the capture blindly. Its low-contrast disabled text, isolated `Bad sign-in` error copy,
and plan upsell are not quality targets. Wright's error states must name the failure and recovery;
its commercial prompts must preserve the user's project and explain consequences.

### Visual constants to establish in the first polish pass

Measure the current Pascal and Wright controls before choosing exact values, then define shared
tokens for:

- compact and standard control height;
- panel text measure and composer measure;
- panel gutter and section rhythm;
- field, group, and floating-toolbar radii;
- hairline, active, focus, destructive, and disabled contrast;
- icon optical size and stroke weight;
- fast acknowledgement, panel transition, and reduced-motion durations.

The output is one token table used by the host, Wright panels, and compatibility wrappers—not a
second CSS theme layered over Pascal.

### Reference surfaces

- Cursor 3.0 interface: `https://cursor.com/changelog/3-0`
- Cursor 3.1 tiled layout and Agents Window refinements: `https://cursor.com/changelog/3-1`
- Cursor 2.3 layout and stability refinements: `https://cursor.com/changelog/2-3`

Recheck these references before a major frontend pass because Cursor changes quickly. Use Mobbin
or another licensed screenshot library when available for state-by-state visual comparison, but
do not block implementation on a paywalled reference.

## Phase 2: prove the bidirectional edit loop

**Goal:** demonstrate that Pascal and Wright are two controls over one model, not synchronized
copies.

Create a deterministic mixed-edit fixture and run this exact sequence:

1. Select a known object in Pascal and move it by a measured amount.
2. Ask Wright where that object is; capture the outgoing scene summary.
3. Ask Wright to move or change the selected object.
4. Confirm Pascal's graph, viewport, and native inspector show the same mutation.
5. Undo the Wright turn as one history step, then redo it.
6. Reload and compare normalized scene graphs.
7. Confirm the original Wright project remains unchanged.

Add selection IDs and recent manual edits to the resolver payload; both are currently sent as
empty arrays by the experiment chat panel. Preserve stable IDs through conversion and persistence.

**Exit:** the sequence passes three production cold starts with no shadow state, duplicate canvas,
console error, or persistence mismatch.

## Phase 3: close the architectural tool gaps

Work capability by capability. A capability ships only when manual editing, Wright editing,
round-trip conversion, undo/redo, persistence, and visible rendering all pass.

Priority order:

1. Wall create, move, resize, join, and delete.
2. Door and window placement constrained to host walls.
3. Slab, ceiling, room/zone, and floor finish changes.
4. Furniture placement, transform, replacement, and deletion using real catalog assets.
5. Construction dimensions and annotations.
6. Electrical, plumbing, HVAC, column, stair, roof, fence, and shelf elements.

For each capability, add a fixed scene, expected tool call, graph invariant, rendered evidence,
and failure case. Do not expose a tool to the resolver before Pascal can visibly and reversibly
represent it.

**Exit:** the agreed apartment workflow no longer needs the legacy viewport for editing fidelity.

## Phase 4: connect artifacts to the live model

Improve one artifact at a time while keeping the Pascal canvas mounted underneath:

- **References:** attach, pin, remove, provenance, failed import recovery, and resolver visibility.
- **Bill:** exact product identity, regional price provenance, quantities, and mutation deltas.
- **Drawings:** dimensions and schedules derived from the current graph, not cached UI state.
- **Renders:** deterministic viewport capture first; paid FAL rendering remains explicitly
  approved with a stated maximum expected cost.
- **Build:** surface missing specifications and conflicts as actionable model issues.

**Exit:** one mixed edit updates the viewport, bill, drawings, and build-readiness output from the
same persisted graph.

## Phase 5: performance gradient

Do not optimize from bundle intuition. Record these metrics for each accepted pass:

- Route-shell transferred and parsed JavaScript.
- Deferred editor transferred and parsed JavaScript.
- Cold navigation to loader, canvas, and first meaningful interaction.
- Warm navigation to first interaction.
- Peak JS heap after boot and after ten stage switches.
- Canvas/WebGL context count and context-loss events.
- Main-thread long tasks during editor boot.
- Catalog asset requests, GLB bytes, texture bytes, and failed requests.

### Candidate passes, in measurement order

1. **Instrumentation only:** create the repeatable cold/warm harness before changing code.
2. **Duplicate dependency audit:** determine whether the optional nested Three.js used by
   `stats-gl` reaches the production route; remove or defer it only if measurements prove impact.
3. **Registry and tool loading:** measure which Pascal registries/tools are required for first
   interaction, then test deferring noncritical MEP or diagnostics surfaces.
4. **Asset boot path:** request only the scene's visible products before warming the full catalog;
   bound GLB and texture concurrency and record cache behavior.
5. **Worker/main-thread split:** profile conversion and serialization before moving work; do not
   add a worker merely because the editor bundle is large.
6. **Hidden-stage behavior:** keep exactly one canvas, pause work that is genuinely invisible, and
   verify stage switching does not recreate WebGL resources.
7. **Package/version experiments:** test newer Pascal or dependency versions only on the fixed
   mixed-edit fixture and retain the pinned Zod compatibility test.

Each candidate is a separate commit. Revert passes that save negligible time while increasing
complexity or compromising native Pascal behavior.

**Exit:** cold and warm medians are documented on a named desktop and mobile profile; the accepted
passes show cumulative improvement with no shared-scene regression.

## Phase 6: product trial

Run five representative apartment tasks without developer intervention:

1. Adjust a room boundary and repair its openings.
2. Furnish a living room from real regional products within a budget.
3. Apply a referenced finish while preserving an explicitly protected room.
4. Add construction dimensions plus electrical and AC intent.
5. Make a manual correction, ask Wright to continue from it, then export the resulting artifacts.

Record completion, incorrect mutations, clarification quality, undo use, latency, model cost,
crashes, and user confusion. A task fails if its screenshot looks convincing but the graph, bill,
or persisted state is wrong.

## Phase 7: fork decision and cleanup

Adopt Pascal only if:

- The five product tasks are possible without falling back to the legacy editor.
- Manual and AI changes remain one undoable, persistent graph.
- Product/BOM identity survives editing.
- The production route loads one 3D runtime and one canvas.
- Measured responsiveness is acceptable on the chosen target hardware.
- Pascal's MIT license and bundled dependency notices are verified and preserved in distribution.

If Pascal wins, remove the legacy shipped viewport and dependencies in a separate cleanup branch
with before/after bundle evidence. If it loses, retain the conversion fixtures and integration
findings, remove the isolated experiment route, and continue from the last known-good legacy
editor commit.

## Per-iteration record

Append this block to `pascal-experiment/VERIFICATION.md` for every accepted or rejected pass:

```text
Iteration:
Hypothesis:
Single variable changed:
Fixture/device/network:
Before:
After:
Invariant checks:
Decision: keep | revert
Evidence:
Next uncertainty:
```

## Immediate queue

1. Push the current frontend checkpoint and this plan.
2. Replace the robot and sparkle with the architectural plan-corner mark.
3. Add selection and recent-edit context to the resolver payload.
4. Automate the mixed manual/AI/undo/reload fixture and run it three times.
5. Establish cold/warm performance baselines before the first payload optimization.
