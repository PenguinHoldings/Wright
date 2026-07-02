# Demo Build Plan — The 90-Second Loop for VCs + Nawy

_June 2026. Goal: the fastest path to a demo that wins a VC meeting and a Nawy pilot,
and anchors a YC application. Companion to `business/due-diligence-memo.md`,
`style-profile-spec.md`._

**Principle:** the demo is judged on *one undeniable moment + a credible wedge + evidence
someone wants it* — not feature count. Build only what serves the 90-second loop, deep
enough to be real for **one hero apartment**. Everything above the wedge is narrated in the
deck, not shipped.

---

## The 90-second loop (the entire demo)

Every task below serves one of these five beats. If it doesn't, it's out.

1. **Real off-plan floor plan in** — credibility + the exact wedge (a unit that doesn't exist yet).
2. **Furnished + styled** to a Style Profile — taste.
3. **Edit it conversationally, consistently** — "warmer kitchen, move the sofa, show it at dusk," nothing else drifts. ← **the moat moment; must be flawless.**
4. **One photoreal render of the edited state** — the payoff ("this is the unit you're buying, and you changed it").
5. **"Every piece is buyable — here's the furnish package"** — the ROI for the developer.

**Two narrations, one demo:** for VCs, voiceover = capability ("nothing else can edit a scene this way"). For Nawy, voiceover = ROI ("buyers see + customize before it's built, you close faster").

---

## Workstreams (priority order)

### A. Scene moat — the flawless edit loop ★ #1 priority
The demo lives or dies here. Beat 3.
- **Un-stub the symbol layer.** Make `list_scene` / `query_region` real deterministic
  functions over the frontend-owned scene snapshot. *Until this is real, the cheap-model
  claim is unproven* (`scene-ir-and-waypoints.md` §4, §7).
- Tighten reference resolution ("that wall", "the sofa I just added") via the index.
- **Pass/fail gate (must hit before demo is "real"):** see §Definition of Flawless below.

### B. Style Profile — L1–L3 (see `style-profile-spec.md`)
Beats 2 + 3.
- **L1:** VLM fills the existing `StyleProfile` schema from references + a user-edit screen.
  Replaces the `extract.ts` filename stub.
- **Grounding:** add attribute→`refId` provenance (the one schema extension).
- **L3:** grounded disambiguation question cards (the "you referenced this image" wow).
- **Demo shortcut:** curate a perfect profile for the hero unit's reference set so
  extraction reliability is a non-issue on camera — but build L1 generically so it's real.

### C. Photoreal render from edited state — the payoff ★
Beat 4. (Bet 3 in `HANDOFF.md`.)
- Render conditions on the *serialized live edited scene* + references — not a hardcoded
  string. Verify object/material state is honored (no drift between scene and render).
- One hero camera, dialed in. Quality of *one* shot > coverage of many.

### D. Curated sourcing — hero unit only
Beat 5. (Per `business/competitive-landscape.md`: don't position on sourcing; it's an ROI
feature, not a differentiator.)
- Hand-curate **5–8 hero items** that match the hero scene pixel-accurately → looks
  "incredibly smooth and accurate" because it's curated, not because reverse-image search
  is solved. **Do NOT build the CLIP corpus** (`sourcing-layer.md` Layer 2 — deferred).
- Show a furnish-package total (the developer ROI number).

### E. UI polish — capped
- Clean and confident, not janky. **Stop at "looks intentional."** Polishing past that wins
  no one and burns the timeline.

### F. Demo asset prep
- One **real (or realistic) Nawy off-plan floor plan**, branded.
- One reference set → one curated Style Profile.
- ~15–20 great hero assets (believable in the render). Quality over count.
- A written, timed **demo script** for both narrations.

### G. (Parallel, non-code) — the traction artifact ★ highest non-eng leverage
Run `business/customer-discovery-nawy.md` *now*, alongside the build. A Nawy pilot/LOI or
"we'd pay for this" on record is weighted higher in a YC app than any feature. **Don't let
the build crowd this out.**

---

## Explicitly deferred / cut (don't build for the demo)
- **Gaussian-splatting walkthrough** → vision slide only. Biggest scope trap; not the moat;
  can't capture a unit that doesn't exist.
- **Real CLIP reverse-image sourcing** → curate instead.
- **Style Profile L4** (taste learning / fine-tune) → research-grade, not needed.
- **Architecture / other domains** → deck narrative, not code.

---

## Definition of "flawless edit loop" (pass/fail before demo)
Derive from `scene-ir-and-waypoints.md` §6. The demo isn't real until:
1. **A scripted 15–20 edit sequence** (set material, place/move object, lighting, style
   switch, ambiguous reference, time-of-day) runs **100% to the right target**.
2. **Zero unintended drift** — an edit changes only what was asked; everything else is
   byte-identical in the scene IR.
3. **Render fidelity** — the photoreal output reflects the edited state (the placed/edited
   item is present and correct).
4. **Latency** acceptable for live demo (no awkward dead air; pre-warm/pre-cache the hero
   path if needed).
5. **(Thesis proof, do once)** run the §6 ablation: small model *with* the real index ≥ ~90%
   structural accuracy. This is the slide that proves the moat is the *system*, not the model.

---

## Suggested sequence
1. **A** (un-stub index + edit loop) and **G** (discovery) start immediately, in parallel.
2. **B** (Style Profile L1 + grounding) once the index is real (it consumes the same snapshot).
3. **C** (render from edited state) — the payoff; needs A solid first.
4. **B-L3** (disambiguation) + **D** (curated sourcing) — the two "wow" toppings.
5. **E/F** (polish + asset prep + script) last — lock the hero path, rehearse.

Cut roughly half of the original six-feature list (splat + real sourcing + L4 gone), so the
loop ships fast and the freed time goes to **G** (the pilot). That trade — fewer features,
a real customer signal — is what actually gets you over the line.
