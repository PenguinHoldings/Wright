# Moat Stress-Test — Is the Scene-IR Thesis a Business Moat?

_Due-diligence research, June 2026. Companion to `scene-ir-and-waypoints.md`
(which proves the thesis is technically sound) and `due-diligence-memo.md`._

`scene-ir-and-waypoints.md` already established that the thesis is **technically
sound and well-precedented**. That is a different question from whether it is a
**business moat** — i.e. whether the buyer pays for it and whether it survives an
incumbent. This document stress-tests the second question, deliberately adversarially.

---

## 1. State the moat in one sentence

> Wright keeps a **persistent, editable scene** (retained IR) that a cheap model
> mutates by name through a **deterministic symbol layer**, so the scene is
> **consistent under iteration** and carries a **persistent Style Profile** —
> while the expensive renderer stays strictly downstream and swappable.

Four candidate moat components. Grade each on *defensibility* and *whether the buyer
pays for it.*

| Component | Defensible? | Does the buyer pay for it? |
|-----------|-------------|----------------------------|
| Retained editable scene IR | Medium-High (architecture, not a feature) | **Only if the buyer iterates** |
| Deterministic symbol/waypoint layer | Medium (clever, copyable in ~months) | Indirectly (it's what makes editing reliable) |
| Persistent Style Profile | **High** (nobody has it; compounds with use) | Yes, for repeat/brand users |
| Distilled small resolver + trace flywheel | High *eventually* (data moat) | No, not at MVP — second-order |

---

## 2. The adversarial case (steelman the co-founder)

**"This is a wrapper. The render is the product, and Adobe/Google own the render."**

Partly true, and the honest concession is important: **if Wright's value were the
render, there is no moat.** Adobe Firefly already does block-out → photoreal render,
indemnified, inside Photoshop. Wright cannot out-render Adobe or Google, and should
never try.

**"Editability is a nice-to-have most buyers won't pay for."**

True *for the commodity buyer.* A realtor staging a listing wants one good photo for
$1 and never edits it. For that buyer the entire IR is dead weight and REimagineHome
wins on price and simplicity. **This is the moat's fatal failure mode: aimed at the
wrong buyer, the moat is a liability, not an asset.**

---

## 3. Where the moat actually holds — the "iteration test"

The IR moat pays off **only and exactly when the buyer iterates on the same scene.**
Apply the iteration test to candidate buyers:

| Buyer | Iterates? | Moat pays off? |
|-------|-----------|----------------|
| Realtor staging a listing photo | No — one shot, done | ❌ lose to REimagineHome |
| Interior designer exploring options | Yes | ✅ but hard buyer (low WTP, taste-defensive — see memo) |
| **Off-plan buyer customizing finishes** | **Yes — repeatedly, high-stakes** | ✅✅ **best fit** |
| **Developer building finish/furnish packages** | **Yes — configures, reuses, brand-consistent** | ✅✅ **best fit** |
| Architecture firm, concept phase | Yes, slowly | ✅ later (different sale — see arch doc) |

The two ✅✅ rows are the same market: **Egyptian off-plan real estate**, where buyers
purchase before the unit exists and *customize layouts, finishes, materials* (confirmed:
off-plan dominates New Cairo / NAC / October / North Coast, and customization is a
headline selling point). These buyers **cannot see what they're buying** and **iterate
under real money**. That is precisely the condition where "consistent, editable,
style-locked scene" beats "pretty one-shot photo."

**Conclusion: the moat is real but narrow. It is a property of the buyer, not the code.**
Choosing the iterating buyer *activates* the moat; choosing the realtor *nullifies* it.

---

## 4. Why the moat survives Adobe (the part that matters)

Firefly threatens the **render step only**. It does **not** threaten the moat, because
Firefly is still **stateless restyling**: it wraps a block-out from a prompt each time,
with no persistent named scene, no deterministic reference resolution, no Style Profile
that compounds across a firm's projects. The thesis's own design — *render strictly
downstream, renderer swappable* (`scene-ir-and-waypoints.md` §1, §5) — is exactly the
correct response to Adobe:

- **Don't own the render.** Treat Firefly/Gemini/Nano-Banana as interchangeable render
  backends. If Adobe's render is best, call Adobe's render.
- **Own the layer Adobe structurally won't build:** a persistent, editable, named scene
  + the symbol resolver + the Style Profile, sitting *above* whichever renderer wins.

Adobe won't build this for the same reason it didn't build Figma: it's a different
product shape (a stateful authoring loop, not a creative-cloud filter) and it doesn't
defend Creative Cloud seats. That's a time-boxed window (~18–36 months), not a fortress —
which is why the Style Profile + trace flywheel (things that *compound with usage*) have
to become the durable layer before the window closes.

---

## 5. The two genuine technical risks to the moat

From `scene-ir-and-waypoints.md` §5, the two that actually threaten the *business*:

1. **The symbol layer must be real, not stubbed.** `list_scene` / `query_region` are
   currently no-op `return {ok:true}` stubs. *Until they are real deterministic functions
   over a frontend-owned scene snapshot, the cheap-model claim is unproven and the moat is
   vapor.* This is the #1 engineering prerequisite to claiming the moat at all.
2. **Aesthetic intent may not decompose into typed calls.** "Cozier," "more like Ando"
   must route through the Style Profile, not model taste. How much fuzzy intent the profile
   absorbs before you need a bigger model is **unmeasured** — and it's the open question
   that decides whether the cheap-resolver economics hold. The falsifiable eval in
   `scene-ir-and-waypoints.md` §6 (ablate the index; sweep model size) is the experiment
   that converts the moat from claim to fact. **Run it before fundraising on the thesis.**

---

## 6. Verdict

- The technical thesis is sound (already established). As a **business moat** it is
  **real but conditional**: it exists **only for an iterating buyer**, and it is
  **render-independent** (survives Adobe iff Wright doesn't drift into being a restyler).
- The durable layer is **Style Profile + trace/distillation flywheel** (compound with
  use); the IR + symbol layer is the **enabling architecture** and a ~2-year head start,
  not a permanent wall.
- **Two gates before claiming the moat publicly/to investors:** (a) make the symbol
  layer real (un-stub the index); (b) run the §6 ablation eval to prove the *system*
  (not the model) carries accuracy. Until both, the moat is a hypothesis.
