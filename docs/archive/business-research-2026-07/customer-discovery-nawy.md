# Customer Discovery — The Off-Plan / Nawy Thesis

_June 2026. The commercial gate from `due-diligence-memo.md` §6._

**Premise being tested:** off-plan buyers and the developers who sell to them have an
acute, payable pain — *you can't see or confidently customize a unit that doesn't exist
yet* — and Wright's editable, style-locked scene solves it in a way commodity restylers
don't. **This doc is the smallest set of experiments that returns a real yes/no.**

Run this in parallel with the technical gate (the §6 iteration eval). Neither alone is
sufficient; both gate full commitment.

---

## 0. What "signal" means (define before you start, so you can't move the goalposts)

A **pass** requires all three:
- **Pain confirmed:** ≥60% of off-plan-buyer interviews independently raise "couldn't
  picture / worried about finishes / hard to decide" *without being led*.
- **Willingness to pay confirmed:** ≥1 developer agrees to a **paid** pilot (even token),
  OR ≥30% of buyers say they'd pay for it themselves.
- **Iteration confirmed:** in the prototype test, users **actually iterate** (≥3 edits on
  the same scene) rather than accept the first render. *This is the load-bearing one* — it's
  what separates Wright's moat from a commodity restyle (`moat-stress-test.md` §3).

A **fail** on any → consult the matching kill criterion in the memo.

---

## Experiment 1 — Demand interviews (buyers) · ~1 week, 0 code

**Who:** 15 people who bought or are buying off-plan in New Cairo / NAC / October /
North Coast. Reachable via your network, Nawy agents, off-plan buyer FB/WhatsApp groups.

**Format:** 20-min calls. *Mom-Test discipline — ask about their past behavior, never
pitch.* Script:
1. Walk me through buying your off-plan unit. What did you actually see before paying?
2. When it came to finishes/materials/layout — how did you decide? *(listen for anxiety)*
3. What did you do when you couldn't picture it? *(screenshots, showroom, just trusted?)*
4. Did you change your mind after seeing the finished unit? Regret anything?
5. *(Only at the end, once)* If you could have seen and adjusted your unit's finishes
   before paying — would that have mattered? Would you have paid for it / expected the
   developer to provide it?

**Reads as pass:** unprompted anxiety about not-seeing + finish decisions in ≥9/15.

## Experiment 2 — Developer/agent problem interviews · ~1 week, 0 code

**Who:** 5 people on the *sell* side — Nawy agents, a developer's sales/marketing lead,
a brokerage ops person. They are the actual **buyer of the software**.

**Script (their economics, not the tech):**
1. What makes an off-plan unit close vs. stall? Where do buyers hesitate?
2. How do you show finish/furnish options today? What does it cost you? *(renders,
   showrooms, physical model units)*
3. Do buyers ask "what will it actually look like / can I change X?" How often?
4. If a tool let a buyer see + customize their unit live and you could brand it —
   would that help you close? Would you pay per unit / per project / per seat?
5. Who would have to approve buying this? What's the budget line it comes from?

**Reads as pass:** a named pain you can quantify (lost/slow deals, render cost, showroom
cost) + a plausible budget owner + ≥1 "yes I'd try a paid pilot."

## Experiment 3 — Concierge prototype test (Wizard-of-Oz) · ~1–2 weeks

Don't build new product. Use **what's already shipped** (floor plan → furnished render,
chat edits, sourcing drawer). For ~5 real off-plan units:

1. Take the developer's actual floor plan → run Wright → produce the furnished scene.
2. Sit with the buyer (or role-play via an agent). Ask them to **change things**: "make
   the kitchen warmer," "different flooring," "move the sofa," "show it at night."
3. **Instrument iteration:** count edits per session, which edits, where they say "yes,
   that's it." Watch whether consistency-under-edit actually lands emotionally.
4. Ask afterward: would you pay? would this have changed your purchase confidence?

**Reads as pass:** users iterate (≥3 edits/session) and ≥1 says it changed their
confidence/decision. **If they accept the first image and never edit, that is the
single most important negative result in the whole sprint** — it means you're in the
commodity segment and the IR moat is dead weight (memo kill-criterion #4).

## Experiment 4 — Lighthouse pilot proposal (Nawy) · start when 1–3 pass

Only after 1–3 show green, approach Nawy with a **scoped, measurable** pilot — not a demo:

- **Scope:** one project / cohort of off-plan units. Wright generates editable,
  branded finish-config experiences for buyers.
- **The metric is the pitch.** Pre-agree a baseline + a target on one of: close-rate on
  piloted units, time-to-decision, finish-package upsell, or qualified-lead → reservation
  conversion. *(This is exactly the ROI anchor the enterprise sale and the YC story need —
  memo §6.)*
- **Why Nawy says yes:** they just raised $75M explicitly for **AI infrastructure** +
  MENA expansion; an AI buyer-experience that lifts developer close-rates is on-strategy,
  not a science project. ([Wamda](https://www.wamda.com/2025/05/nawy-secures-75-million-equity-debt-fuel-mena-expansion))
- **Ask:** access to floor plans for one project + 10–20 buyers in the funnel + a
  baseline number. Token paid pilot to confirm willingness to pay.

---

## Timeline & decision

| Week | Activity | Gate |
|------|----------|------|
| 1 | Exp 1 + 2 interviews (buyers + sell-side) in parallel | Pain + WTP signal |
| 1–2 | Exp 3 concierge tests on real units | **Iteration signal (critical)** |
| 2 | Score against §0 pass criteria; in parallel finish technical §6 eval | Both gates |
| 3+ | If green → Exp 4 Nawy pilot proposal | Lighthouse |

**Decision rule:** commit fully **iff** the commercial gate (Exp 1–3 pass §0) **and** the
technical gate (§6 eval ≥~90% small-model accuracy) both clear. Otherwise the memo's kill
criteria apply — pivot the buyer or stop. Total cost: ~2–3 weeks, near-zero new code.

### Sources
- Nawy strategy/raise — [Wamda](https://www.wamda.com/2025/05/nawy-secures-75-million-equity-debt-fuel-mena-expansion), [TechCrunch](https://techcrunch.com/2025/05/11/egypts-nawy-lands-a-52m-series-a-to-take-on-mena/)
- Internal — `due-diligence-memo.md`, `moat-stress-test.md`, `scene-ir-and-waypoints.md` §6
