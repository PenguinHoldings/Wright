# Wright — Due-Diligence Memo

_June 2026. The decision document. Read with `competitive-landscape.md`,
`moat-stress-test.md`, and `customer-discovery-nawy.md`._

**Audience:** the two founders. **Purpose:** replace "is Wright the right product?"
arguments *between* the founders with a shared document to argue *against*. If you
disagree, edit the claim — don't re-have the conversation.

---

## 0. The one decision that resolves the fight

The founders' argument is really an **unstated disagreement about which company Wright
is.** There are two, and they are different companies:

- **Wright-A: a creative tool for interior designers** (the original framing).
- **Wright-B: a throughput/conversion tool for whoever owns idle/off-plan units**
  (the Nawy framing).

Almost every disagreement — incumbent threat, PMF, who sells it — resolves *differently*
depending on which one you're building. **Decide this first; everything else is downstream.**

**Recommendation: commit to Wright-B (proptech / off-plan), interior design as the
product surface, not the customer.** Rationale runs through this memo. The designer
market can be re-entered later from a position of revenue; the reverse is much harder.

---

## 1. Bull case

1. **The buyer pain is acute and quantifiable in the right segment.** Off-plan dominates
   Egyptian real estate (New Cairo, NAC, October, North Coast); buyers purchase before the
   unit exists and customize finishes/materials. They are spending life-changing money on
   something **they cannot see**. That is a painkiller, not a vitamin.
2. **A credible lighthouse customer is reachable.** Nawy is the **largest proptech in
   Africa**: **$1.4B GMV (2024)**, **1M+ monthly users**, **$75M raised (May 2025,
   $52M equity + $23M debt)**, explicitly investing in **AI infrastructure** and MENA
   expansion. They have budget, distribution, and a strategic reason to care. ([TechCrunch](https://techcrunch.com/2025/05/11/egypts-nawy-lands-a-52m-series-a-to-take-on-mena/), [Wamda](https://www.wamda.com/2025/05/nawy-secures-75-million-equity-debt-fuel-mena-expansion))
3. **The market is real and growing.** Virtual staging $0.57–1.33B (2026) → multi-billion
   by early 2030s, 13–26% CAGR; 68% of realtors already use AI tools; staged listings sell
   ~73% faster. ([instantinteriorai](https://instantinteriorai.com/blog/virtual-staging-statistics-2026-market-size-costs-roi-real-estate-trends))
4. **There is genuine white space.** No competitor combines a persistent editable scene +
   consistency under iteration + a persistent Style Profile (see `competitive-landscape.md`
   §3). For an *iterating* buyer, that combination is unowned.
5. **A defensible-enough moat exists for the right buyer**, and it is render-independent,
   so it survives the model companies (see `moat-stress-test.md`).
6. **The architecture is real, not vaporware.** Resolver→Mutator→Scene→Render is built;
   52 tests green; the thesis is academically precedented (`scene-ir-and-waypoints.md`).

## 2. Bear case (give it full weight)

1. **The commodity segment is already lost.** REimagineHome has 1.5M users and already
   shipped shoppable staging with real retailers, for $29–99/mo. If Wright ends up a
   prettier restyler, it loses on price and distribution. ([toolchase](https://toolchase.com/tool/reimagine-home/))
2. **Adobe is moving on the render.** Firefly 2026 does block-out → photoreal,
   indemnified, in Photoshop. The render is commoditizing under you. ([creativebloq](https://www.creativebloq.com/design/design-software/can-adobes-new-custom-firefly-models-finally-tame-ai))
3. **The moat is conditional and currently unproven.** It only exists for an *iterating*
   buyer, and two prerequisites are unmet: the symbol layer is **stubbed** (`list_scene`/
   `query_region` return `{ok:true}`), and the cheap-resolver eval (`scene-ir-and-waypoints.md`
   §6) **hasn't been run.** Today the moat is a hypothesis. (`moat-stress-test.md` §5–6.)
4. **Designers are a famously bad first customer** — low WTP, fragmented, taste-defensive
   about AI. Wright-A is a hard, slow, weak-monetization road.
5. **Selling to developers is a real enterprise motion** — long cycles, procurement, one
   logo at a time, founder-led. Different muscle than PLG; slower than it looks.
6. **Single-geography / single-whale risk.** Anchoring on Nawy + Egypt is concentration
   risk (FX, one buyer's roadmap). Mitigated by GMV scale and MENA expansion, not removed.

## 3. Moat — synthesized verdict

(Full analysis in `moat-stress-test.md`.) The moat is **real but narrow**: a property
of the *buyer*, not the code. It activates for an iterating buyer (off-plan
customizer / developer finish-config) and nullifies for a one-shot stager. It is
**render-independent** — own the editable scene + symbol layer + Style Profile, treat
the renderer as swappable, never try to out-render Adobe. Durable layer = Style Profile
+ trace/distillation flywheel (compound with use). Head start ≈ 18–36 months, not a
fortress — so the compounding layers must mature before the window closes.

## 4. Answering the co-founder's two objections, directly

**"Incumbents (Autodesk/Adobe/OpenAI) will eventually do this."**
True for the *render*; false for the *editable named scene + style profile*. Adobe won't
build a stateful authoring loop for the same reason it didn't build Figma — wrong product
shape, doesn't defend Creative Cloud seats. The correct response is *architectural*: don't
own the render, own the layer above it, and swap their render in. This is a time-boxed
window to defend, not a reason to quit. (`moat-stress-test.md` §4.)

**"We'd just be a wrapper like Lovable/Replit — but can we do it right?"**
Wrappers win when they **own a workflow**, not a feature. Lovable owns the build loop;
Cursor owns the edit loop. Wright wins iff it owns the **design-iteration loop on a
persistent scene** — and loses if it's "FAL.ai + good prompts." The prompts are taste
(copyable); the IR + symbol layer + Style Profile is the workflow (not copyable in a
quarter). So "can we do it right?" has a precise answer: *right = own the editable scene,
not the render.*

## 5. Kill criteria — what would make us walk away

Pre-commit to these. If any fires, stop or pivot — don't rationalize.

1. **Iteration eval fails.** Run `scene-ir-and-waypoints.md` §6. If a small/cheap model
   *with* the real symbol index can't clear ~90% structural accuracy, the cheap-resolver
   economics collapse and Wright is just an expensive restyler. **(Gating — run first.)**
2. **No iterating buyer will pay.** If, after ~15 off-plan-buyer + ~5 developer interviews
   (`customer-discovery-nawy.md`), nobody shows willingness to pay or a developer won't run
   a paid pilot, the "iterating buyer" premise is false → the moat never activates.
3. **A pilot shows no conversion lift.** If a developer pilot produces no measurable lift
   in unit close-rate / time-to-decision / upsell on finish packages, there is no ROI story
   and the enterprise sale has no anchor.
4. **Editability isn't valued in practice.** If pilot users one-shot it and never iterate,
   you've confirmed you're in the commodity segment → REimagineHome wins; exit.
5. **Adobe/Google ship the editable persistent scene** (not just render). If an incumbent
   actually builds the stateful authoring loop + style memory, the window closed; reassess.

## 6. Recommendation

**Conditional go, on Wright-B.** Commit to the proptech / off-plan iterating buyer with
interior design as the product surface. Before committing *fully* (more build, any
fundraise), clear two gates in parallel over the next few weeks:

- **Technical gate:** un-stub the symbol layer and run the §6 iteration eval. Proves the moat.
- **Commercial gate:** run the customer-discovery sprint in `customer-discovery-nawy.md`.
  Proves the buyer.

If both clear → commit fully and pursue the Nawy lighthouse pilot → YC Fall 2026 story
("AI that lets off-plan buyers see and customize the unit they're buying, lifting developer
close-rates," anchored on Africa's largest proptech). If either fails its kill criterion →
the memo told you in advance not to keep going.

### Sources
- Nawy — [TechCrunch](https://techcrunch.com/2025/05/11/egypts-nawy-lands-a-52m-series-a-to-take-on-mena/), [Wamda](https://www.wamda.com/2025/05/nawy-secures-75-million-equity-debt-fuel-mena-expansion), [Technext](https://technext24.com/2025/05/12/egypts-nawy-secures-75m-series-a-funding/)
- Market — [instantinteriorai](https://instantinteriorai.com/blog/virtual-staging-statistics-2026-market-size-costs-roi-real-estate-trends)
- Competitors/incumbents — [REimagineHome](https://toolchase.com/tool/reimagine-home/), [Adobe Firefly](https://www.creativebloq.com/design/design-software/can-adobes-new-custom-firefly-models-finally-tame-ai)
- Internal — `scene-ir-and-waypoints.md`, `architecture-expansion.md`, `moat-stress-test.md`, `competitive-landscape.md`
