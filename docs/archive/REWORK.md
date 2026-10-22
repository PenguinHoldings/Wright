# Wright — Plan v3.1: a design you trust, that a contractor can build

_Rewritten 2026-09-26 after a product rethink with the owner. v2 (configurator, Design Book,
agent, renders, deploy) is built and live; Phase 1 of v3 ("looks real", no spend) is done —
see `HANDOFF.md`._

## 0. What Wright is

An upper-class Egyptian household with a core-and-shell unit and EGP 1.5–6M fears three
things: the budget blowing out, the contractor cheating or getting it wrong, and redoing work.
Egyptian delay research names the causes: **inaccurate bills of quantities, design changes
during construction, spec changes, weak coordination between trades.**

So Wright is not a 3D toy or a style quiz. It is **a design you are confident in, frozen before
work starts, that comes with the package a contractor prices and builds from.** Taste and 3D
are how you get there; the package is what people value, share, and pay for.

**What is sold (owner decision, 2026-10-03):**
- **Free:** taste, the designer doing a first few rooms, swapping pieces, sharing. The designer's
  model calls are the only thing that costs money per use, so the free tier is an allowance for the
  life of the account (a few rooms, a number of changes in words), behind sign-in.
- **Unlock the package — once per apartment:** every room designed, the bill of quantities, the
  drawings, the buying plan, the checklists. This is the product. It costs nothing to produce (it
  is compiled in code), so a low conversion is a demand problem, never a runaway bill.
- **Designer pass — monthly, cancel any time:** changes and redesigns without counting (under fair
  use), for the few who pass the allowance or work on several apartments. Build it only if people
  hit the allowance.
- **Commission on orders:** later; it needs partners. Count buy-link clicks meanwhile.
Payments are not built. The unlock and pass buttons record intent (`unlock_clicked`,
`pass_clicked`) and early users get the package free. Prices and allowances are placeholders
(`app/lib/pricing.ts`, `backend/config.py`).

**The gap nobody fills:** Modsy (3D + human designers) died on designer cost; efreshli and
Havenly are quiz → human designer → shopping list in ~2 weeks, **furniture only**; IKEA Kreativ
and AI room apps make pretty pictures you cannot measure or build from. Wright is instant, for
*your* apartment, covers the finishing where the money is, and is buildable.

## 1. Rules that carry over

- **One compiler, many outputs.** A Design is a small JSON of choices; `engine/` compiles it to
  the 3D, the bill, the drawings, the buying plan and the render brief. Nothing is drawn or
  priced by hand, so nothing drifts. Taste becomes another choice in the Design; services
  (sockets, lights, plumbing points) are compiled from it.
- **Models read and pick; code places and prices.** Vision/LLMs read plans, references and
  product photos and choose from lists; positions, quantities and totals are computed.
- Pascal viewer without editor chrome. ~~English only for now~~ — overridden 2026-10-21: the unit
  pages (`docs/goal-unit-page.md`) are English and Arabic.
- Every step goes in front of 5–10 real buyers before the next is built.

## 2. The order (owner decisions, 2026-09-26)

1. **Taste** (§3) — including households and lifestyle.
2. **Your plan: draw it** (§4) — moved up: a bill of quantities on an archetype is not *their*
   bill; the package is only real on their plan. Upload comes after drawing.
3. **The Wright package** (§5) — services layer, مقايسة, drawings, buying plan, checklists.
4. **Realism** (§6) — styling from taste, light from the services layer, renders as showcase.
5. **The AI designer** returns as the main surface, on top of taste and a real bill.

**Spend:** none now. A small testing budget later for reading reference photos (well under
$0.001/image) and showcase renders (a few cents each). IKEA is the one added retailer.

## 3. Taste

_Detailed design: `docs/taste-design.md`._

- **Recognition over description.** People recognise their taste better than they describe it.
  References only *seed* two or three genuinely different directions shown in **their own
  apartment**; they pick and refine ("more like this", "warmer", "not that"). Each choice updates
  the profile (pairwise preference learning — free maths). Generic quiz images are a fallback.
- **Layered profile** over a fixed vocabulary: mood & palette (with proportions) → materials
  (wood tone, stone, metal, textiles) → form (straight ↔ curved, legs, ornament) → specific hero
  pieces → hard vetoes ("no grey"). Finishes first — floors, ceilings, kitchen, bathrooms, doors
  are where the money is — not just furniture.
- **References, read honestly.** Vision extracts elements and qualities per photo; the person
  taps what they actually like; Wright keeps what is *consistent* across photos and treats
  one-offs as noise. Aspirational references are translated to what the grade can build
  ("this look at Lux uses marble-look porcelain").
- **Households.** Each person adds references and choices; Wright shows agreements and
  conflicts and resolves them per room (the reception can be one person's, the bedroom the
  other's).
- **Lifestyle, not just looks.** Formal reception vs family living, children, guests, a
  helper's room — these change layouts.
- **Style compiler (engine).** Profile → scores every option; coherence rules (one metal family,
  wood tones that sit together, 60-30-10 palette, room roles) under grade and budget; every pick
  carries its *why*, traced to the references. Looks become named starting profiles.
- **Catalog tagging** with the same vocabulary, offline, mostly free from IKEA product data.
- **Gate:** Wright predicts which of two designs a person prefers; ≥ 7/10 real buyers say the
  first design "feels like me".

## 4. Your plan (draw first, upload later)

- **General plans:** the engine's `Plan` becomes arbitrary rooms, walls and openings.
- **Draw:** a phone-first 2D editor — rooms by outline, snapping walls, typed dimensions, doors
  and windows. It is also the confirm step of upload.
- **Auto-furnish:** layout generators per room type, parameterised by walls, doors and windows
  and lifestyle (§3), checked by the validator; kitchens from the cabinet-run generator.
- **Upload (later):** vector PDF → line work directly; raster → one vision call for semantics
  only (room labels + a point per room, OCR'd dimensions/areas, door/window boxes), geometry
  solved deterministically (segmentation, Manhattan snap, least-squares scale against every
  dimension and area), then confirmed in the editor. Target: areas within ~3%.
- **Gate:** a buyer draws their unit in < 5 minutes on a phone; every generated layout validates.

## 5. The Wright package

1. **Design Book** — the decisions with visuals.
2. **مقايسة (bill of quantities)** in the trade structure Egyptian contractors use: electrical,
   plumbing, plastering, floors, paint, gypsum, aluminium, doors, kitchen, bathrooms, AC. Real
   quantities, a spec per line, real material prices, labour rates for contractors to fill so
   quotes compare like for like.
3. **Drawings** only trades use: dimensioned plan; **electrical points plan** (where most disputes
   happen); plumbing points plan; gypsum ceiling plan; tiling layouts for wet rooms (they also
   make tile waste real); kitchen elevation for the carpenter. PDF, A3, WhatsApp-shareable.
4. **Buying plan** — what to buy, from whom, when in the works sequence; dated prices and lead
   times. Real products for what the owner buys (tiles, sanitary, kitchen — IKEA METOD maps to
   our cabinet modules — lighting, AC, appliances, furniture); commodities (cement, wiring,
   pipe) as quantities with reference prices.
5. **Stage checklists** — what to check before each trade closes, so work isn't redone.

Needs a **services layer**: sockets, switches, light points, AC and plumbing points placed by
Egyptian practice and the room's furniture; schematic, stamped "engineer to certify".
**Gate:** two real contractors price from the package without calling to ask what anything is.

## 6. Realism

- **Two jobs.** The 3D gives decision confidence (true scale, real products, right colours
  together, calm light); the **render** is the emotional moment — a few faithful, beautiful shots
  per room, made automatically (needs the later testing budget).
- **What still reads as gimmicky, by impact:** unstyled rooms (no curtains, cushions, art,
  plants, bedding, lamps — styling comes from taste); flat light (light points come from the
  services layer); remaining primitive pieces (beds need a bedding layer; mirrors need
  reflections; Quiet Luxury lacks on-palette IKEA products); a grey void outside windows;
  game-like camera and dollhouse presentation.

## 7. Done so far (no spend)

**Phase 1:** real IKEA furniture at true size where it's on-palette; native kitchens;
doors/windows per look; gypsum drop ceilings; real scanned marble; level room cameras;
model-failure fallback.

**The plan, built (2026-09-27)** — every step in §2, each tested and with an e2e suite:
1. **Taste (§3)** — tagged pool, style compiler with coherence rules, looks as profiles, the
   S1–S7 flow on the live 3D (pairwise learning, 90% held-out prediction on synthetic buyers),
   households (blend / by room / tie-break), GPT-Image starting points. *Waiting:* reading
   reference photos (T5, testing budget).
2. **Your plan (§4)** — phone editor (drag, snap, typed sizes, doors/windows suggested),
   auto-furnish for any rectangular room, drawn plans carried in the design. *Waiting:* upload.
3. **The Wright package (§5)** — services layer, bill of quantities in contractor trade order,
   A3 trade drawings, buying plan, stage checklists; prints to PDF. *Waiting:* the contractor
   gate (two real contractors price from it).
4. **Realism (§6)** — archviz rendering on capable devices (AO + colour bleed, studio IBL, neutral
   tone mapping, real materials per part, photographic window backplates), styled rooms from taste, warm light from the services layer, a view out of
   the windows. *Waiting:* showcase renders (testing budget), mirror reflections.
5. **The AI designer** leads the configurator and answers from the real bill.

Next: put it in front of 5–10 real buyers (§1), then the two-contractor test. Details in
`HANDOFF.md`.
