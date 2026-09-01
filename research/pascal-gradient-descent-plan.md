# Wright x Pascal: gradient-descent integration plan

**Status:** experiment succeeded; retained as the evidence and optimization record

**Branch:** `experiemnts/fork`

**Decision:** adopt Pascal as Wright's production editor foundation. Keep the legacy viewport only
as a temporary parity oracle and rollback path; never load both editors in one browser route. The
product convergence and deployment plan is `research/pascal-production-plan.md`.

## Objective

Prove or reject Pascal as Wright's editor foundation by improving one measurable part of the
same product loop at a time:

> edit by hand -> Wright reads the edit -> Wright edits the same model -> inspect -> undo ->
> reload -> produce construction and commerce outputs

This is not a broad rewrite plan. Each iteration begins from a known-good production build,
changes one variable, and is kept only when it improves the named metric without regressing the
shared-scene contract.

**Surface priority:** the editor is desktop-first. Desktop interaction quality and performance are
release gates. Mobile receives only a catastrophic-breakage smoke check; mobile-specific polish is
not allowed to delay the desktop experiment. A future Share View remains a separate product surface.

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

## Product north star: Cursor for the built environment

Wright is not primarily a 3D editor and it is not an image generator. It is a spatial project
environment in which the apartment, design brief, products, quantities, decisions, drawings, and
agent history remain connected. The Cursor analogy is strongest when it describes the operating
model, not the visual skin:

- the apartment graph is the equivalent of the codebase;
- rooms, assemblies, products, and specifications are addressable project entities;
- Wright can read the whole project, propose a bounded change, apply it transactionally, validate
  the result, and expose an inspectable checkpoint;
- manual and agent edits modify the same source of truth;
- drawings, bill, renders, and procurement lists are derived artifacts, not parallel documents;
- users can protect decisions, compare versions, undo a turn, and understand why a choice was made.

The consumer promise for the first beta is therefore:

> Bring a real apartment, discover a coherent direction, design every room with pieces available
> to buy in Egypt, refine it by hand or with Wright, and leave with a reviewable apartment model,
> priced specification, and schematic drawing set.

“Complete apartment” does not mean pretending to replace architects or licensed engineers. Wright
must label schematic outputs, expose unresolved assumptions, and require professional verification
where structural or regulated systems are involved.

## Current product audit: useful islands and missing bridges

This plan is based on the current code, not the historical roadmap:

| Product layer | Present now | Missing before users can rely on it |
| --- | --- | --- |
| Project entry | Project list, example flat, manual room builder, free-text directive, three text-only Looks | Floor-plan upload/extraction, scale calibration, repair review, household/budget brief, visual taste flow |
| Editor | Pascal experiment, one scene graph, hand and agent edits, selection context, atomic checkpoints | Full apartment architectural CRUD, constraints/locks, review-to-object navigation, reliable multi-room operations |
| Agent | Streaming Luna resolver, broad existing tool registry, scene/bill/spatial context | Tool-result preconditions, dry-run validation, richer catalog retrieval, whole-apartment planning, fixed behavior evals |
| Catalog | 4,671 current priced rows across IKEA Egypt, Ariika, and Cleopatra snapshots; only 180 are placeable 3D assets and all 180 are IKEA | Non-IKEA SKU-to-geometry coverage, variants and dimensions, freshness/availability states, retailer permission/feeds, room-role coverage |
| Bill | Exact pricing when an item is bound, measured finish quantities, budget allocation | Delivery/installation, alternatives, price timestamp, tax/lead time, unpriced-resolution workflow, procurement status |
| Drawings | General arrangement, demolition, furniture, power, reflected ceiling, and plumbing schematic SVG sheets | Elevations/sections, finish/door/window schedules, revision set, issue/export packaging, validation against graph |
| Delivery | Renders, spec-sheet print/PDF, share foundations, autosave | Guided handoff, comments/approval, downloadable project package, crash recovery evidence, observability and support |

The integration program must close these bridges in vertical slices. Do not build the whole
onboarding before proving that one selected preference changes a real room, selects eligible SKUs,
updates the bill, and survives later edits.

## The complete apartment journey

Each step produces a durable artifact that becomes context for all later steps:

1. **Start a project.** Name, location, home status, renovation scope, household, accessibility,
   pets/children, timeline, target budget, rooms in scope, and items that must remain.
2. **Create the measured shell.** Import a PDF/image first; later add DXF/IFC where evidence
   supports demand. The user calibrates one known dimension, reviews detected walls/openings/rooms,
   and repairs uncertainty before generation. Manual room building remains the honest fallback.
3. **Discover a direction.** Browse editorial reference pairs and room stories; choose what feels
   right without needing design vocabulary. Wright infers preference dimensions and then shows the
   user the resulting brief in plain language.
4. **Set practical constraints.** Budget distribution, durability and cleaning needs, floor/wall
   finish tolerance, storage, privacy, entertaining, work-from-home, and retained pieces.
5. **Generate starting schemes.** Produce two or three materially different, budget-aware schemes
   for the whole apartment. Each has a concept board, palette, room programme, key products, bill
   range, and explicit trade-offs. Nothing is silently committed.
6. **Approve room by room.** Accept, combine, or reject proposals. Accepted choices become visible,
   versioned constraints; rejected directions become negative constraints.
7. **Edit in one workspace.** Hand edits and Wright turns act on the same Pascal graph. Every agent
   turn is a checkpoint with changed elements, bill delta, issues, Keep/Undo, and navigation to the
   affected objects.
8. **Resolve the apartment.** Wright runs a completion review for circulation, furniture roles,
   openings, product identity, budget, finish continuity, and schematic service intent. It asks only
   decisions that cannot safely be inferred.
9. **Issue and buy.** Export a revisioned schematic set, mood/material board, product specification,
   priced BOM, unresolved-items report, and retailer links. Price and availability carry timestamps;
   professional-signoff items remain visibly flagged.

The editor may always be started from scratch, but the curated journey is the default consumer
entry because it converts taste and life constraints into a usable project brief.

## Editorial direction system, not a style dropdown

The current three Looks are useful plumbing but not a credible taste model. Text cards and labels
such as `Japandi` make users self-diagnose; profiles named after living designers also create an
unnecessary personality/IP dependency. Replace that surface with licensed, provenance-tracked
editorial boards and pairwise image choices.

### Preference dimensions

Infer a vector from choices rather than declaring one immutable style:

- quiet / expressive;
- warm-earthy / cool-crisp;
- light-airy / dark-dramatic;
- clean-lined / decorative-collected;
- natural-tactile / polished-glamorous;
- heritage-local / international-contemporary;
- low-maintenance / material-sensitive;
- restrained budget / investment pieces.

### Candidate editorial collections

These are hypotheses to test with Cairo users and a local interior designer, not permanent
taxonomy. Names describe an editorial direction rather than claiming a pure historical style:

1. **Warm Modern** — soft neutrals, tactile plaster, warm timber, relaxed clean lines.
2. **Cairo Collected** — contemporary rooms with restored/heritage moments, local craft, stone,
   brass, timber, and layered objects.
3. **Mediterranean Modern** — airy Egyptian coastal living, lime/plaster, stone, woven texture,
   sun-washed color, and 1970s-influenced forms.
4. **Quiet Natural** — low contrast, pale woods, linen, simple silhouettes, deliberate negative
   space; broader and less trend-bound than a `Japandi` label.
5. **Tailored Classic** — symmetry, moulding, richer woods, tailored upholstery, and contemporary
   restraint rather than literal period reproduction.
6. **Sculptural Contemporary** — confident curves, art-led focal pieces, contrast, and polished
   material moments.
7. **Color and Craft** — patterned tile/textiles, expressive color, handmade surfaces, and an
   edited—not cluttered—mix.

Architectural Digest's current style guide supports modern, traditional, Mediterranean, Japandi,
and transitional as recognizable consumer vocabulary, while AD Middle East's Cairo and Almaza
features show a more locally useful bridge: Egyptian heritage or 1970s Mediterranean memory
translated through contemporary rooms. Use those as research inputs, not images to copy or ship:

- `https://www.architecturaldigest.com/story/most-popular-interior-design-styles`
- `https://www.architecturaldigest.com/story/mediterranean-interior-design-101`
- `https://www.admiddleeast.com/story/modern-apartment-in-cairo-blends-old-world-charm-and-contemporary-chic`
- `https://www.admiddleeast.com/story/this-airy-coastal-home-in-almaza-bay-reimagines-egyptian-summer-living-yasmina-makram`

### The first editorial onboarding slice

Build one narrow slice before the full questionnaire:

1. Twelve licensed reference images across six pairwise choices.
2. A visible preference summary the user can correct.
3. One whole-room material palette and three eligible product anchors.
4. Apply the result to one living-room fixture.
5. Verify the graph, render, bill, decision log, undo, reload, and later agent context.

Only after that loop passes should the flow add flooring, wall treatment, woods, metals, textile,
lighting, statement level, and per-room exceptions. Images require explicit source, license, creator,
room tags, material tags, palette, style vector, and allowed product usage. Pinterest is an interaction
metaphor, not a content license.

## Buyable catalog expansion strategy

The target is not the largest scraped list. It is the smallest catalog from which Wright can finish
representative Egyptian apartments without generic stand-ins. Today the hard baseline is **180
placement-ready IKEA assets, 4,491 additional catalog-only rows, and zero placement-ready non-IKEA
assets**. Every placed object must resolve to a real SKU/variant or be clearly marked `specification
needed`.

### One product spine

Create a normalized product entity with stable Wright ID, retailer SKU/variant ID, canonical URL,
brand, title, category and room roles, dimensions, materials/colors, current/list price, currency,
availability, delivery region, lead time when known, image provenance, geometry provenance, refresh
timestamp, and replacement history. Scene items reference this entity; they never copy volatile
commerce facts into the geometry node.

### Geometry quality tiers

- **A — official:** manufacturer/retailer GLB with confirmed scale and distribution rights.
- **B — SKU-parametric:** Wright-owned parametric geometry built from published dimensions and
  variants, visibly bound to that exact product.
- **C — SKU-derived:** reviewed geometry reconstructed from product imagery/dimensions with explicit
  accuracy and rights status.
- **D — browse only:** real priced product with insufficient geometry; selectable as an alternative
  but not silently placed in 3D.

No tier is a generic Polypedia object masquerading as a purchasable piece. A visually simpler B-tier
sofa with the exact footprint, SKU, color variant, price, and link is more useful than an attractive
unbound model.

### Supplier ladder

1. Keep the 180 verified IKEA Egypt GLBs as the initial placement-ready catalog and geometry
   benchmark; audit which apartment roles and budget bands those 180 actually cover.
2. Keep the existing Ariika and Cleopatra rows catalog-only until each selected SKU receives reviewed
   B/C geometry. Do not count a priced row as an asset or expose Place before then.
3. Add only official or permissioned feeds from Egyptian/MENA brands. Current candidates with public,
   priced catalogs include Homzmart, Kabbani, Ariika, DECI, Belong, Kenda, Tavolo, Sofa, and local
   finish/lighting vendors. Public pages prove assortment, not reuse permission.
4. Offer a vendor ingestion kit: CSV/JSON template, image/dimension requirements, optional GLB upload,
   validation preview, and price/availability webhook or scheduled feed.
5. Add referral/quote-request tracking only after product identity and price freshness are trustworthy.

Research starting points:

- `https://www.ikea.com/eg/en/`
- `https://homzmart.com/en`
- `https://ariika.com/pages/living-room`
- `https://www.kabbanifurniture.com/?lang=en`
- `https://deci-furniture.com/collections/all`
- `https://shopbelong.com/`

### Coverage before volume

Define the apartment programme first: seating, tables, dining, beds, bedside, storage, desks, rugs,
lighting, curtains, sanitary fixtures, appliances, kitchen units, and key finishes. For each room role,
track:

- number of placement-ready SKUs by budget band and editorial collection;
- dimensional/variant completeness;
- current-price and in-stock percentage;
- visual and collision QA pass rate;
- whether at least three meaningfully different alternatives exist.

The first target is 300-500 placement-ready, high-coverage SKUs—not thousands of image-only rows.
Use the existing 4,671 priced rows as the search/alternative pool while geometry coverage grows.

## Agent behavior and tool-surface programme

The model should behave like an editor with a compiler and test suite, not an autonomous decorator.
The reliable turn pipeline is:

`read brief + graph slice + selection + recent edits -> plan -> retrieve eligible products -> dry run
-> validate -> ask if materially ambiguous -> commit one transaction -> report checkpoint`

### Missing read tools

- query rooms, levels, assemblies, selections, constraints, and protected elements;
- query catalog by role, footprint, style vector, budget, region, availability, and geometry tier;
- inspect circulation/clearance, opening fit, clashes, programme completion, and unresolved specs;
- preview bill and quantity delta before mutation;
- inspect drawing/build issues and price freshness;
- compare two saved schemes or checkpoints.

### Missing mutation tools

- level, slab, ceiling, zone, column, stair, roof, and joinery CRUD;
- constraint and protection CRUD (`keep this wall`, `do not change the nursery`);
- finish systems by surface/room, including skirting, wall treatments, and ceiling finish;
- product-variant selection, replace-within-constraints, and room composition transactions;
- curtain/window treatment, cabinetry, sanitary/appliance, and retained-item placement;
- drawing annotation, dimension override, issue/revision, and artifact export requests;
- proposal tools that return two or three alternatives without mutating the accepted graph.

### Behavioral safeguards

- Every mutating tool has preconditions, stable IDs, typed errors, graph invariants, and a dry-run form.
- Multi-tool turns commit atomically or not at all; validation failure restores the before state.
- The model cannot invent a product, price, dimension, availability, or code claim. Unknowns become
  explicit unresolved specifications.
- Whole-apartment requests begin with a plan and room order. They do not emit an unbounded burst of
  tool calls into every room.
- Protected decisions and retained elements are sent in every relevant context and enforced below
  the prompt in deterministic mutators.
- Catalog retrieval returns a compact eligible set; the prompt never receives thousands of SKUs.
- Low-cost models can execute bounded edits only after passing the same fixed-scene evals. Routing is
  selected by measured validity/cost/latency, not by model reputation.

### Behavior evaluation set

Maintain deterministic fixtures for selection pronouns, recent manual edits, ambiguous room names,
wall/opening repair, multi-room style continuity, protected rooms, budget substitution, out-of-stock
replacement, retained furniture, catalog hallucination, transaction rollback, bill delta, drawing
impact, and reload. Score tool validity, graph validity, reference adherence, constraint adherence,
catalog truth, task completion, user clarification burden, latency, and model cost separately.

## User-ready artifacts

The graph is ready to hand off only when these outputs agree with one another:

- concept brief and licensed reference board;
- room programme and finish/material schedule;
- general arrangement and furniture plan;
- demolition plan when relevant;
- power, lighting/reflected-ceiling, and plumbing intent sheets when relevant;
- key internal elevations/sections and door/window schedule;
- product specification with SKU, variant, dimensions, retailer link, price, availability, and date;
- measured finish quantities, furniture bill, allowances, delivery/installation fields, and unresolved
  items;
- build-readiness report listing conflicts, assumptions, professional approvals, and missing choices;
- revision manifest tying every sheet and bill to one immutable graph revision.

Exports must be a downloadable project package, not only browser print: PDF set, CSV/XLSX bill,
machine-readable scene snapshot, image board, and share link. A checksum/revision ID should appear on
every artifact so stale combinations are detectable.

## Founder-grade release ladder

Each release must complete a real user loop; later releases widen scope rather than replacing mocks:

### R0 — editor truth (current integration milestone)

One graph, one canvas, selection/manual-edit context, atomic model turns, architecture CRUD, undo/redo,
persistence, and measured production performance.

### R1 — one living room, genuinely complete

Measured room intake, first editorial preference slice, at least three eligible product alternatives
per required room role, exact priced bill, furniture/GA drawings, checkpoint review, reload, and export.
Run with five users' real rooms before adding more onboarding pages.

### R2 — guided full apartment

Verified floor-plan import/repair, household brief, seven editorial directions, retained items,
cross-room palette continuity, room-by-room approval, kitchens/bathrooms/storage, and whole-apartment
completion review.

### R3 — purchasable specification

300-500 placement-ready SKU-bound assets, price/availability freshness, alternatives, delivery/lead-time
fields, vendor ingestion, budget reconciliation, and a useful unresolved-items workflow.

### R4 — schematic handoff

Revisioned drawing set, schedules/elevations, packaged export, share/review, professional-signoff flags,
and cross-artifact consistency tests.

### R5 — private beta hardening

Crash recovery, version history, long-session performance, accessibility/keyboard completion, analytics,
support tooling, security/privacy review, backups, and ten diverse apartment trials without developer
intervention.

## Metrics and falsification

Measure the product loop, not screenshot preference or raw catalog size:

- time from project start to a user-verified measured shell;
- floor-plan import correction time and percentage of geometry requiring repair;
- onboarding completion and number of choices later overridden;
- first-scheme acceptance by room and frequency/reason for rejection;
- percentage of required room roles filled by valid, buyable, geometry-ready products;
- priced/available bill coverage and stale-price rate;
- agent turn validity, rollback rate, incorrect mutation rate, clarification burden, latency, and cost;
- cross-artifact consistency failures between graph, drawing, and bill;
- time to recover from a mistake and successful checkpoint undo rate;
- task completion for a complete apartment without developer intervention.

Set numeric thresholds after the first five instrumented real-user runs. Reject an iteration when it
improves visual appeal but increases correction time, hidden assumptions, unpriced items, invalid
mutations, or inconsistency. Pause full-apartment expansion if R1 cannot make one living room reliable
and purchase-ready.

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
8. Desktop minimum-width stress state. Mobile receives a separate catastrophic-breakage smoke only.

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

**Exit:** cold and warm medians are documented on the named target desktop profile; the accepted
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

Status after the 2026-08-31 verified passes: item 1 is complete in local commit `681f5f4`; the
zone/slab/ceiling part of item 2 is complete while the hosted-opening mixed fixture remains; item 5
is complete for its first living-room slice, including local generated references, a correctable
brief, placement-ready-only anchors, one room transaction, undo/redo, reload, bill, and live Luna
context readback. Item 4 is now complete for R1: six required product roles, measured placement,
room-completion gate, exact furniture schedule, and a downloaded/read-back issue package. Item 3 is
the immediate reliability path before SKU expansion; item 6 remains the hard product-coverage path.

1. Finish the active R0 checkpoint: architectural Wright mark, real selection/recent-edit context,
   atomic turn undo/redo, Pascal-native wall CRUD, production build, and desktop Luna browser run.
2. Add deterministic zone/slab/ceiling CRUD and validate door/window hosting after wall edits.
3. Automate the mixed manual/AI/undo/reload fixture and run it three production cold starts.
4. [Complete for R1] Build one measured living room, required role list, exact bill, GA/furniture
   sheets, and export package acceptance test.
5. [Complete for first living-room slice] Replace the text-only Look picker with the first six-pair editorial preference slice; connect
   its result to the decision log, resolver context, eligible catalog query, and one room mutation.
6. Promote 30-50 additional real SKUs to placement-ready geometry across the R1 room roles before
   widening the pricebook. Record source/rights, geometry tier, dimensions, variants, and QA.
7. Establish cold/warm performance and model cost/validity baselines before optimizing payloads or
   routing more work to a cheaper model.
