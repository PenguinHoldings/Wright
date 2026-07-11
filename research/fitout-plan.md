# Fit-Out Plan — Wright as the End-to-End OS for Core-and-Shell

_July 2026 (settled 2026-07-11). Supersedes the **framing** of `final-mvp-plan.md`: the
customer and business model change; the W1–W6 implementation specs there remain the
build reference for everything marked "survives" below. Read with
`research/business/due-diligence-memo.md` — this plan is the execution of its Wright-B
conclusion (the iterating buyer under real money)._

---

## 1. Product definition

**Wright is the operating system for apartment fit-out.** In MENA, China, South/Southeast
Asia, and Eastern Europe, units are predominantly delivered core-and-shell or
semi-finished. The buyer faces a forced, five-figure, fragmented purchase: design,
construction decisions, materials, furniture, and execution. Wright owns that pipeline
end to end:

1. **Import** the space — developer floor plan (now), LiDAR scan via RoomPlan (next),
   photos (R&D bet, post-revenue).
2. **Design** professionally in the 3D scene, driven by the buyer's own references —
   including **construction-intent annotations**: wall removals, outlet/switch/fixture
   positions, AC/drainage points.
3. **Finish** with real, regionally sourced materials and textures in photoreal detail;
   then **furnish** the same way.
4. **Price**: a grade-tiered (economy/standard/premium), budget-fit bill of materials
   computed from the scene IR — exact quantities, real SKUs, real regional prices.
5. **Buy** everything through Wright.
6. **Execute** via vetted contractors, with Wright as **verification agent**: milestones
   defined by the spec, inspected and signed off by Wright, paid by the client on
   sign-off.

**The moat, stated once:** every prior marketplace in this space (Tubatu, Qijia, Houzz,
Thumbtack) degraded into lead-gen because the scope was never documented, so trust and
the transaction leaked offline. Wright's design session produces a machine-readable
scope — exact materials, quantities, grades, placements. That is what makes milestone
verification, materials capture, and the guarantee possible. The scene IR is not a
feature; it is the reason the business model closes.

## 2. Customer and GTM

- **Wedge customer: the end buyer**, reached **B2B2C through developers/brokers**
  (Nawy Unlocked archetype) who deliver buyers at exactly the fit-out moment. Direct
  consumer acquisition is not the plan.
- **Designers/studios are served, not targeted** (the Figma pattern: win one side hard,
  the artifact pulls the rest in). The pro viewport stays; designers later become
  marketplace supply (design review, custom work).
- **Launch market: one city — Cairo/New Cairo.** Multi-region is a scaling statement,
  not a v1 feature.

## 3. Decisions locked (2026-07-11)

| Decision | Call |
|---|---|
| Business model | Take rate on materials + furniture GMV (≈60–70% of fit-out spend, flows through the BOM) + flat project-management fee per executed job. SaaS seats are not the v1 model. |
| Execution model | **Level 1 — verification agent.** Client contracts and pays the contractor directly; Wright specs, inspects, and signs off milestones. No money handling, no GC liability. |
| Escrow (Level 2) | **Deferred, evidence-gated** — see §6. Level 3 (GC) is permanently out: Block/Made Renovation demonstrated the unit economics. |
| MEP / construction | **"Wright quantifies and specifies; humans certify."** Construction-intent annotations + per-country presets + code-aware warnings + quantification into the BOM + clean export for the contractor's engineer. Never stamped drawings, at any version. |
| Space import | Floor plan (now) → RoomPlan/LiDAR scan (first post-demo build; HANDOFF Plan B is the spec) → photos (open R&D bet, post-revenue — "not never"). |
| Materials data | Hand-curated Cairo catalog with grade tiers and real distributor prices. Compiled in person — see §5. |
| Marketplace | Concierge first: 3–5 hand-vetted contractors, manually brokered. Marketplace software only after job-volume liquidity. |
| Render | Unchanged: co-founder's lane, W5 seam contract. |
| Style Profile | Stays dead. References = library + factual index + confirmed-decisions log (W2 as specced). |

## 4. Build plan — what survives, what's new

### Survives from `final-mvp-plan.md` (implementation specs live there)
- **W1** viewport (done on `main` except W1.7 asset pass) — the design experience is the
  demo's wow regardless of customer.
- **W2** references, **W3** `ask_user` visual questioning — *more* central now: the end
  buyer needs the guided, visual, ambiguity-resolving agent far more than a pro does.
- **W5** render seam — unchanged.
- Testing discipline: green-suite invariant, viewport protocol, recorded-LLM fixtures,
  the scripted-session gate.

### Re-scoped: W4 becomes the center of gravity → **the Bill**
- **Grade tiers**: every material/finish in the catalog carries economy/standard/premium
  variants with real prices (`finishes.json` + `sources.json` grow a `grade` axis).
- **Budget allocator**: user sets a total budget; Wright fits grades across the scope
  and shows the trade-offs ("premium marble in the reception costs you the bedroom
  flooring upgrade").
- Quantities from the scene IR as specced (wall/floor areas, paint litres, waste
  factors) — now extended by annotation quantities (§ below).
- Spec sheet export grows into the **scope-of-work document**: the artifact contractors
  quote against and milestones verify against.

### New workstream: **W7 — construction-intent annotations**
- Scene IR: annotation entities on walls/surfaces/points — `remove_wall` (always flagged
  "structural verification required"), `add_outlet`, `add_switch`, `light_point`,
  `ac_unit`, `drainage_point`, plumbing fixture positions.
- Rendered in-viewport as a professional markup layer (toggleable); placed by chat or
  direct manipulation like any other edit; undo/edit-memory as usual.
- Each annotation contributes quantities to the BOM (points, wire-run estimates, conduit,
  demolition m²) and appears in the scope-of-work export.
- Resolver tools: `annotate_construction(kind, at, spec?)` + removal; render-gating rule
  applies (markup layer must be visible before the tool ships).

### New workstream: **W8 — catalog + execution ops (not code)**
- Sit with Cairo materials distributors and sellers: compile the graded catalog, get
  trade-pricing commitments in writing.
- Vet 3–5 contractors: rate cards, willingness to quote against a Wright spec and accept
  milestone inspection gates.
- These meetings ARE the customer discovery — three questions ride along: would you
  quote through this / accept spec-gated milestones / give trade pricing for volume.

## 5. Proof plan (YC / accelerators)

Timeline: application-ready by the Fall 2026 batch deadline.

**The demo**: a real Cairo core-and-shell unit → imported → designed live with
references (chat + hand manipulation + one visual question) → construction annotations →
graded, budget-fit BOM → photoreal render → scope-of-work + purchase flow.

**The evidence ladder** (climb as high as access allows; each rung is YC-legible, and
none requires Wright to fund a fit-out — the full-cycle rung runs on a real buyer's
already-committed spend):
1. Real BOM priced by real distributors (written quotes against Wright's quantities).
2. A contractor's signed quote against the Wright scope-of-work.
3. One **room** executed and verified through the milestone flow (hundreds of dollars,
   not a fit-out budget) — before/after photos.
4. One full unit executed for a real buyer (family / friend / Nawy-adjacent owner)
   whose fit-out spend was happening anyway.

Plus the structural eval table (Bet-1 evidence) from `final-mvp-plan.md` Phase 6.

## 6. Deferred decisions and their evidence gates

| Decision | Defer until | Decide on |
|---|---|---|
| Level 2 escrow (Wright holds funds) | ≥3 executed jobs at Level 1 | Dispute rate; contractor acceptance of gates; client willingness to pay the PM fee; materials-margin capture; Egypt payments-licensing cost |
| Marketplace productization | Concierge pipeline exceeds manual capacity (~jobs/month, not months/job) | Liquidity on both sides; review volume |
| Photo import R&D | Post-revenue | State of the art at that time; scan adoption data |
| Multi-city catalog | Cairo catalog converts BOMs to purchases | Which channel partner opens which city |
| Site context ("unit in its actual environment") | After the in-unit experience is archviz-grade | Units render inside their real compound — ground, neighbors, orientation derived from the developer masterplan (North Coast demo idea, 2026-07-11). Strong developer-channel selling point; needs masterplan ingestion. Near-term proxy: ground plane + horizon instead of the black void. |

## 7. Kill criteria (carried forward + new)

- Business gates from `research/business/due-diligence-memo.md` still stand.
- New: if distributors won't commit trade pricing **or** contractors won't quote against
  the spec after ~10 serious attempts each, the end-to-end model reverts to
  design + BOM export (still a business, smaller) — decide before building any
  purchase-flow code.
