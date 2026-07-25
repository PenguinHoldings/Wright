# YC Application (Fall 2026) — Working Draft & Decisions

_Session 2026-07-23. Drafting the YC application with Claude. Read with
`research/fitout-plan.md`, `research/business/due-diligence-memo.md`, `main.tex`._

**Batch:** YC Fall 2026. **Founders:** two co-founders. **Traction (true state):**
working product + demo; several Egyptian interior-design firms have reached out
(inbound interest) — nothing concrete/paid yet. No revenue, no paying users.

---

## 1. Strategic framing settled this session

### The A-vs-B question (reopened, then resolved)
The due-diligence memo had settled on **Wright-B** (own the fit-out transaction; take-rate +
PM fee; designers = supply/channel, not customer). This session we reopened it because the
real inbound is from **design firms**, which pulls toward **Wright-A** (AI-native design tool).

**Resolution: it's not pure-A.** The founders want AI-native design as the *front door and
framing*, but **still own the full stack** — design, planning, cost/budgeting, procurement,
and the transaction. That keeps B's economics and moat while using A's reachable customer as
the wedge. Pushback that pure-A fails on (low WTP ceiling, weak/commoditized moat, no reason
to be in Egypt) is answered *because the transaction stays owned*.

### The settled spine
- **Wedge (now):** AI-native software that designs and delivers an apartment's fit-out
  end-to-end, owning the transaction. Start: Egypt / core-and-shell MENA.
- **Vision (why huge):** the AI-native operating system for the entire built environment —
  expanding **up** (room → whole building → full architectural process) and **out**
  (MENA → North Africa → South/SE Asia → Eastern Europe; China is vision-TAM, not near-term).

### Why fit-out is the *right* wedge (not just "easier")
Highest-frequency + forced (every core-and-shell unit *must* be fitted out) + consumer-
reachable (individual buyer, not procurement committee) + low-regulation (no stamped drawings)
+ transaction-ownable (materials + furniture + labor flow through one project you capture).

### The unifying thesis
**Make design intent computable.** Construction runs on "dumb drawings" (PDFs/CAD a machine
can't reason about), which is why design, cost, procurement, scheduling, and QC are manual,
siloed, and adversarial. Wright captures design as a precise, machine-readable model, so the
whole lifecycle becomes queries against one source of truth. All 7 industry functions (design,
PM/scheduling, cost, procurement, QA/safety, client customization, sustainability) fall out of
this **one primitive** — framed as consequences, not seven separate product claims.

**Scope line (the founders' framing):** Wright does *everything in the process except
physically putting the stones together* — design, all plan types (structural / electro-
mechanical / MEP) and their QC, budgeting, buying, and oversight. Guardrail kept for honesty:
*licensed engineers still stamp what the law requires; Wright produces, coordinates, and
verifies the rest* (keeps QC-on-plans as legal AI coordination/clash-detection, not replacing
certified engineers).

---

## 2. The stale-doc warning
`main.tex` is **superseded**: it describes Wright-A as freemium designer SaaS built on the
*Style Profile* taste object with per-seat pricing. All three are dead. What survives from it
is the **architecture** (Resolver → Mutator → Scene → Render) and the bet that *the moat is
the tool surface + structured scene, not the model.* Don't quote main.tex's customer, business
model, or Style Profile in the app.

### The "architecture" caveat (noted, framing kept anyway)
"Architecture" connotes *licensed building design* (stamped structural/MEP, Autodesk's turf) —
which Wright deliberately avoids ("humans certify"). It also invites comparison to the
enterprise AEC-tooling stack Wright doesn't build. **Mitigation:** the tagline "from room to
building" signals you start at interior scale; the long description immediately grounds the
ambition in the concrete fit-out wedge.

---

## 3. Drafted answers (status)

### ✅ Description (≤50 chars) — SETTLED
> **AI-native architecture, from room to building.** (46 chars)

### ✅ How long have founders known each other / how you met — SETTLED
> We met in middle school 10 years ago and have been building things together ever since. Most
> recently we built Feddan, a satellite-data risk-modeling platform for agricultural insurance.
> We got as far as a partnership with GIG Gulf, but insurance regulation in Egypt slowed to a
> halt and it never launched. We've done everything side by side these ten years, parties, VC
> meetings, and a startup stalling out together, in person the whole time. Neither of us has ever
> been remote from the other.

- **Honesty fix:** Feddan **never launched**. Do NOT claim it was "used by farmers/insurers."
  An overclaim that unravels in diligence is one of the few fatal YC errors.
- **Correction (founders, this session):** the GIG Gulf partnership did **not** fall apart —
  Egyptian insurance regulation **slowed to a halt**. "Stalled, not dead" is both more accurate
  and a stronger story. Keep this consistent everywhere Feddan is mentioned.

### ✅ What is your company going to make? — FINAL
> Wright is the AI-native operating system for architecture and design. We believe that in
> today's world, taste should be the only differentiator in architecture and design, like coding
> agents have done for software.
>
> Wright offers the full-stack experience of designing a space by talking to an agent: "add
> marble from Retailer X in the hallway," "knock down the south wall." Every instruction is a
> precise edit, not a re-rolled render. It generates and quality-checks your plans,
> architectural, structural, electromechanical and plumbing (licensed engineers still stamp what
> the law requires), prices the project against real regional suppliers from furniture to
> finishing materials, and handles budget, procurement, and timelines through construction
> sign-off. Wright does everything in the process except physically putting the stones together.
>
> We start with apartment fit-out, since across the Middle East, North Africa, and Asia
> apartments are sold core-and-shell, then scale up to entire buildings.

Craft notes:
- **Vision-forward**: opens on the OS claim, not the problem. Status/traction deliberately moved
  OUT to the "How far along are you?" answer.
- **Reference point**: an accepted YC app (Anja) answers this question in ~55 purely descriptive
  words, with no philosophy at all. Para 1's conviction is kept by founder preference; the body
  adopts that compressed descriptive register.
- **Kept deliberately**: the founders' own taste line (verbatim), the agent-quote examples,
  "precise edit, not a re-rolled render" (the key differentiator vs. image generators), the
  licensed-engineer hedge, the stones line (memorability + a boundary on the scope claim, so the
  paragraph lands instead of trailing off into a list), and the wedge sentence (the only thing
  making it a concrete market).
- **Cut and relocated**: "Today's software was built for the pre-AI world, so designers and
  architects hack together unreliable AI workflows instead." → move to **"Why did you pick this
  idea?"**, where observed demand is exactly what's being asked. Do not lose this line.
- **No em dashes** (founder preference). ~150 words.

### ✅ How far along are you? — FINAL
> You import a real floor plan and get a 3D apartment you can walk through, then design it by
> talking to the agent: materials on any wall or floor, furniture, lighting. You mark the
> construction work in the space too, walls to remove, outlets, AC units, plumbing and drainage
> points.
>
> Every material is a real product from an Egyptian retailer at a live price, so the apartment
> prices itself as you build it. Set a budget and Wright fits the finish grades to it and shows
> what you're trading off. You can export a scope of work for a contractor to quote against, and
> generate a photoreal render, which we're iterating on to reach professional quality.
>
> Not there yet: the real plan sets, structural, electromechanical and plumbing. No revenue or
> completed job yet. Two design firms in Egypt have pilots lined up, and next is distributor
> trade pricing and contractor quotes against our spec.

Craft notes:
- **Answer capability, not metrics.** Lines of code, test counts, and "4,700 scraped products"
  were cut on founder instruction: engineer-brain signals, not progress signals. The claim that
  matters commercially is "real prices, not estimates," not the row count.
- **Render is honestly hedged.** W5 (viewport-image → render seam) is unbuilt, so the render
  currently drifts from the built room. "Iterating to professional, client-ready quality" is
  accurate and reads as momentum. **Fix W5 before any demo.**
- **Plan generation/QC declared early**, since the product description claims it as core scope.
  Declaring the gap protects against diligence.
- **Repo facts if ever needed elsewhere** (YC asks LOC separately): ~16,000 lines (12,386
  frontend, 3,220 backend, 250 scripts / 136 files), 132 tests passing (122 frontend, 10 backend).

### ✅ How long have each of you been working on this? Full-time?
> We've both been working on Wright for a year, and full-time for the last two months. The first
> ten months were alongside our final year at university. We graduated in [MONTH] 2026 and went
> full-time immediately. Neither of us has a job or any other commitment. Most of what exists
> today was built during that part-time year, and we've been shipping much faster since.

⚠️ Fill in the graduation month. The part-time stretch is an asset here (built a working product
while finishing degrees, then went full-time at the first possible moment) — don't hide it.

### ✅ Tech stack, including AI models and AI coding tools
> React 19, TypeScript, Vite and Tailwind, with a react-three-fiber WebGL2 viewport, so the space
> is rendered deterministically rather than generated. Python and FastAPI on the backend.
>
> The agent runs through OpenRouter so we swap models by task and cost: DeepSeek, Haiku and
> Gemini Flash for most edits, Claude and GPT-5 for harder reasoning. The leverage is the tool
> surface, not the model. Gemini does vision indexing, FAL.ai hosts the render and SAM 3D.
>
> We build with Claude Code, mainly Fable 5 and Opus 4.8.

Two clauses carry strategic weight: "rendered deterministically rather than generated" (separates
you from image generators) and "the leverage is the tool surface, not the model" (stops a partner
filing you under thin-wrapper).

### ✅ How many active users / how many paying?
> No one is using it yet. We have two pilots lined up with design firms in Egypt. No revenue.

If/when the pilots are actually running on live client work, upgrade to: *"Two design firms in
Egypt are running unpaid pilots on real client projects. Nobody is paying us yet. We're not
charging during the pilots on purpose, we want them designing real apartments in Wright before we
put a price on it."* **Do not claim "running" until they are.**

### ✅ When will you have a version people can use?
> The product works today, we use it end to end ourselves. What's left before the pilots is
> deployment: hosting, accounts, and saved projects. That's [X WEEKS], not new product work.

⚠️ Pick a date you'll actually hit. The real gap in the repo: state is `localStorage` only, no
database, no auth, no hosting. Weeks, not months — but real work.

### ✅ Why did you pick this idea? Domain expertise? How do you know people need it?
> We both grew up around this. Our families run fit-out and finishing businesses in Egypt, and
> we've each been through it as customers, buying a home here and finishing it.
>
> The thing people hate most isn't the cost or the delays. It's being at the mercy of whoever
> they hired. They arrive with a few reference pictures and no idea what anything should cost, so
> they can never tell if they're being taken advantage of. What they want is to design their own
> home and know exactly what they're paying for.
>
> We didn't go looking for demand. Design firms in Egypt reached out to use it, already hacking
> together unreliable AI workflows because nothing built for this exists. Two have pilots lined
> up.

**The earned secret, and it's the best line in the whole application:** the worst part of fit-out
is *information asymmetry*, not cost or delay. Clarity and autonomy are the product. This
reframes Wright from "AI design tool" to "control over the biggest purchase of your life," and it
explains why the priced bill, budget allocator, and talk-to-design loop all matter. **Use it in
the demo and the interview too.**

### ✅ Who are your competitors? What do you understand that they don't?
> Directly: AI interior tools like REimagineHome and Vizcom, image models like Midjourney and
> Nano Banana, and professional software like Revit and SketchUp. Really we compete with the
> status quo: a designer, a contractor and a spreadsheet.
>
> None of them can tell you what your apartment will actually cost. That's the only question that
> matters, and it's the one we answer.

Naming **Revit** matters given the "AI-native architecture" positioning — BIM is the closest
existing thing and omitting it reads as naive. Naming **the status quo** as the real competitor
signals you're not stuck in a software feature comparison.

### ✅ How do or will you make money? How much could you make?
> We make money two ways: design firms and architects pay a subscription tiered by projects and
> usage, and we take a percentage of the furniture and materials bought through us, since our
> bill of materials decides what gets specified.
>
> A New Cairo apartment costs $100,000 to $200,000 and fitting it out costs another 20 to 30% on
> top. That's $2,000 to $3,000 per apartment to us. Egypt's formal sector delivers 118,000 units
> a year, roughly $4 billion of annual fit-out spend.
>
> In the next year we're targeting around 25 design firms and a few hundred apartments, roughly
> $12 million of fit-out spend specified through Wright and about $1 million of that to us.
> That's still under half a percent of Egypt's annual supply. Most of the world's housing is
> delivered core and shell, and above it sits the market for everyone who designs buildings,
> where Autodesk does $6 billion a year.

**Lead with GMV, not net revenue.** Transaction businesses are measured on spend flowing through
them; the take rate is deliberately thin early. "$12M of fit-out spend specified through Wright"
is the honest headline; the $1M is what's kept. A partner comparing this to pure SaaS revenue is
making a category error.

**Don't inflate the year-one target.** $1M in year one is above-median for YC (many accepted
companies apply at zero revenue; a typical Demo Day B2B company is at $10–50k/month; YC pushes
growth *rate*, 5–7% weekly, over absolute revenue). Ambition is judged in the ceiling, not the
forecast — and the ceiling here is global core-and-shell plus Autodesk's market. A number that
can't be explained in the interview costs far more than a modest one.

**Keep the math Egypt-specific.** The concrete Egyptian numbers are the credibility; swapping them
for a global TAM estimate reads as *smaller*, not bigger, because it trades evidence for
hand-waving. The globalizing work is done by one clause: "most of the world's housing is
delivered core and shell."

**Load-bearing phrase:** "still under half a percent of Egypt's annual supply" reframes $1M from
small to barely-scratched.

**Model decisions (settled this session):**
- **Two lines only**: subscription + take rate on materials. The **contractor marketplace was cut
  as a third line** — no contractors exist yet, own plan says concierge first, and three revenue
  lines pre-revenue reads as indecision. Keep as future line 3.
- **Tier on PROJECTS, not seats.** Per-seat caps revenue at customer headcount instead of value
  delivered (a 3-person firm doing 50 apartments would pay the same as one doing 5). Project
  tiering also scales automatically when a "project" becomes a building instead of an apartment,
  which per-seat never does.
- **Usage tiering is right** because there are real variable costs: LLM inference, renders, and
  $0.02 per SAM 3D asset. Price must track usage or heavy users eat the margin.

**The numbers (researched + founder-corrected, July 2026):**
- FX: ~50.5 EGP/USD.
- ⚠️ **Published finishing prices are lowball and were rejected.** Blogs quote EGP 3,000–7,000/m²
  ($6k–$20k per apartment), but those are lead-gen "starting from" prices for *light* finishing on
  semi-finished units, and they exclude furniture. **Core-and-shell is a different scope**
  (interior walls, full MEP, bathrooms and kitchen from nothing). Founder experience: **$30,000
  minimum**, ~$40k realistic average. Trust the founders here, not the SEO content.
- New Cairo apartment price: $100,000–200,000 (under 200 m²).
- **Best stat in the whole application: fit-out costs another 20–30% on top of the purchase
  price.** Use it in the demo and interview too. It makes core-and-shell legible in one sentence.
- Volume: ~118,000 formal *private* units/year in Egypt (2022/23), ~122,000 public, ~30,000/year
  in Cairo specifically. **Exclude the informal sector (82% of production) — not the market.**
- Egypt fit-out TAM: 118,000 × ~$40k ≈ **$4.7B/year**. Egypt residential RE market $10.7B (2026)
  → $16.6B (2031). Autodesk ≈ $6B/yr revenue; Revit ≈ $3,000/seat/yr.

### ✅ Other ideas you considered applying with
> Feddan, a crop risk engine for agricultural insurers. You draw a field on a map and it pulls
> the satellite and weather history for that exact patch of land, then tells you how stressed the
> crop is, how much water it needs and when, and how likely the harvest is to fail. No sensors in
> the field, which is what makes it work across the millions of small fragmented farms where
> hardware never gets installed.
>
> For an insurer that means they can price a drought policy, see automatically when the drought
> threshold has been crossed, and pay the claim from satellite evidence instead of sending
> someone out to walk the field. Every number they see, they can check themselves.
>
> We built it and it works. GIG Gulf are interested and we've spoken to AXA, but insurance
> regulation in Egypt slowed to a halt. Crop insurance across MENA and Africa is stuck on this:
> insurers either don't offer the products at all, or they pay loss adjusters to drive out to
> farms.

**"Stalled, not dead" makes this a strong entry.** YC states outright they sometimes fund what's
listed in this box. A built product with a live multinational insurer waiting on regulators is
plausibly unblockable with YC's network — dead ideas are footnotes, stalled ones are options.

**Writing rules learned the hard way this session (apply everywhere):**
- ❌ **Never cite lines of code or test counts.** Nobody cares; it reads as engineer-brain.
- ❌ **No jargon-flexing** ("pure FAO-56 physics", "sensorless microclimate reconstruction").
  It reads as LARPing. Say the plain thing: "every number an underwriter sees, they can check
  themselves."

Feddan repo (`C:\Users\omarl\OneDrive\Desktop\Feddan\Feddan`) for reference: Sentinel-2 +
Open-Meteo, FastAPI/PostGIS + React/Mapbox, drought indices (VCI/TCI/VHI/SPI), NDVI smoothing +
phenology, 16-day water-stress forecast, within-field zones, burn-cost/premium pricing engine,
monotonic GBM yield model. ⚠️ Their own checklist flags **Sentinel Hub secrets committed to git
history** — rotate if still live.

### ✅ Planned equity ownership breakdown
> We're splitting the company 50/50. Omar Maher is CEO and Omar Saad is CTO. We're both technical
> and have built together for ten years, so an even split reflects what each of us puts in.
> Four-year vesting with a one-year cliff, and a 10% option pool for early employees. Nobody is
> on the cap table who isn't working on the company.

What YC checks here: (1) roughly **equal split** — lopsided splits between two working cofounders
are a red flag; (2) **one named CEO** — "co-CEOs" or "we'll decide later" reads as
conflict-avoidance; (3) **no dead equity** — the last sentence preempts that directly. Vesting +
cliff signals you're not naive.

⚠️ **Open:** is `PenguinHoldings` (the GitHub org holding Feddan) a registered entity? If a real
company already holds Feddan or its IP, this answer changes and you'll need to state what exists
and how Wright relates to it.

### ⏳ Where do you live now, and where based after YC? — UNRESOLVED
Founders live in Cairo. Leaning toward relocating to the US (SF over NYC: YC network, investors,
AI talent; NYC offers nothing specific here). Tension raised: fear that "based in Cairo" reads as
unambitious. Counter-argument on record — ambition is judged in the product/market answers, not
the location field; YC has funded Paystack (Lagos), Rappi, Razorpay, Flutterwave in-market; and
proximity to a core-and-shell market is *evidence for* the unfair-advantage claim, not against it.

Two drafts on the table:
- **US-based:** "We both live in Cairo. We'll relocate to the Bay Area for the batch and plan to
  base the company in San Francisco after YC, with our operating team in Cairo running our launch
  market." (The Cairo-team clause pre-empts "how do you run an Egyptian fit-out business from
  California?")
- **Cairo-based:** "We both live in Cairo. We'll relocate to the Bay Area for the batch. After YC
  we'll be US-incorporated with our first operating base in Cairo, where our launch market and
  suppliers are. From there we expand across the core-and-shell markets of MENA, Asia, and
  Eastern Europe, and build our US presence as we scale."

Visa note (not for the application): Egypt is not visa-waiver, so the batch needs a B-1/B-2.
Post-batch the main path is **O-1A**; also possible are the International Entrepreneur Rule
(parole, politically unstable) and E-2 (Egypt is a treaty country, verify current status). H-1B is
unreliable for founders. Green card later via EB-1A/EB-2 NIW. YC provides immigration support and
lawyer referrals. **Get real counsel; the above is a map, not advice.**

---

## 4. What YC rewards on the remaining founder/idea questions
- **Why this idea / domain expertise / how you know people need it:** first-person lived
  proximity + an *earned secret* (the scope-is-never-documented insight) + specific observed
  demand (the firms who reached out), NOT TAM stats.
- **Why now:** AI models just got good enough to turn messy design intent into a precise,
  buildable, priceable spec — impossible 3 years ago.
- **Hacked a non-computer system:** one concrete scrappy anecdote → relentless resourcefulness.
- **Project built together:** something shipped with real usage → Feddan fits here.
- Meta-pattern across all: demonstrate (1) makes things people want, (2) relentlessly
  resourceful, (3) durable co-founder relationship. Concrete > abstract, honest > impressive.

---

## 5. Open items / to confirm
**Blanks to fill in the drafts above:**
- [ ] Graduation **month** (2026) for the full-time answer.
- [ ] **[X WEEKS]** to deployment for "when will you have a version people can use" — pick a date
  you'll hit.
- [ ] Confirm the pilot detail: how many apartments, and are they in New Cairo? Specific true
  numbers beat vague ones. **Never inflate — the interview probes exactly this.**

**Still unanswered questions:**
- [ ] Location: US-based or Cairo-based (both drafts saved above).
- [ ] Business model / "how will you make money and how much" (deferred by founders).
- [ ] "Hacked a non-computer system" story — need raw material from founders.
- [ ] "Project you built together" — Feddan fits; needs writing.
- [ ] Is Feddan fully wound down? (Consistency across the app.)

**Engineering blockers on the application's own claims:**
- [ ] **Fix the W5 render seam before any demo.** The "how far along" answer commits to
  "iterating to professional quality"; the render currently generates from a text description,
  not the viewport, so it drifts from the built room.
- [ ] Deployment: hosting + auth + persistence (state is `localStorage` only today). Blocks the
  two pilots.

**Strategic, open:**
- [ ] "Taste is the only differentiator" is in the product description; a partner may push on it
  in interview. Have a crisp defense ready.
- [ ] Whether design-firm inbound reshapes GTM (Figma pattern: firms as channel/supply into the
  owned transaction).
- [ ] Does any firm have a **named price / paid-pilot commitment**? Turns interest into WTP.
