# Wright — YC demo, shooting script (2026-07-27)

Supersedes `research/demo-script.md`, which is stale in every dimension.

**The claim being proved:** you describe an apartment fit-out in plain language, and Wright
compiles it — drawings, quantities, prices, programme — into something you can buy and
someone can build. Coding agents for architecture and design.

**Runtime target:** 2:00–2:15. The drawing reveal earns its 30 seconds; everything else is
cut to the bone.

---

## Scope decision (2026-07-27): the living room is the only room that must be beautiful

Time is short, so **only the living/dining is art-directed and rendered.** This costs less
than it sounds:

- **The drawing set is line work.** A-103 draws furniture as glyphs against a schedule, and
  the MEP sheets never reference furniture at all. The centrepiece is unaffected by mesh
  quality.
- **The agent still furnishes the whole flat.** The bill stays rich, the programme stays
  real, A-103 stays full. The camera simply never enters the bedrooms. That is framing, not
  faking — nothing false is claimed.
- **Only two beats need beauty:** the walk-through (Beat 5) and the render (Beat 6). Both are
  in the living room.

What this makes non-negotiable: the living room's rug, sofa, armchair and coffee table.
Everything else can stay as-is.

---

## The spine

```
bare shell → one brief → [Q1 demolish] → services → [Q2 palette] → furnish
                                                                      ↓
                              build ← render ← walk ← DRAWINGS (6 sheets)
```

The **drawing register** in the tab bar is the running scoreboard: it climbs
**1 → 2 → 4 → 5 → 6** as the agent works. Never announce it. Let the viewer notice.

### Sheet triggers (`frontend/src/drawings/sheets.ts:55`)

| Sheet | Trigger |
|---|---|
| A-101 General Arrangement | always |
| A-102 Demolition Plan | any `remove_wall` |
| A-103 Furniture Layout | ≥1 placed item |
| E-201 Power & Small Power | `add_outlet` / `add_switch` / `ac_unit` |
| E-202 Reflected Ceiling | `light_point` |
| P-301 Plumbing & Drainage | `plumbing_point` / `drainage_point` |

---

## Pre-flight

- **Reset** (top bar) — now also clears decisions, so both questions actually fire.
- No `?dev`. The Assets picker and replay bar must not appear on camera.
- Hard reload (Ctrl+Shift+R) before the take — HMR leaves the r3f canvas in a bad state.
- Mouse **off** the viewport before each cut — hovering draws the gold selection ring.
- Model: rehearse on whatever you'll record with. Everything verified so far ran on
  DeepSeek V4 Flash.

---

# The beats

## Beat 1 — The bare unit (0:00–0:15)

**On screen:** Orbit dollhouse. Unit 402, New Cairo. Bare walls, bare floors, **closed
kitchen**. Poché-capped cut walls read as a drawing, not a foam model.

**Say:**
> "This is a core-and-shell apartment in New Cairo. Bare walls, bare floors, a closed
> kitchen — the way millions of units are handed over across the region. Today you'd spend
> months and a lot of money getting from this to somewhere you can live."

**Why it opens here:** the "before" needs no visual quality, and the closed kitchen sets up
Beat 2. Register reads **1**.

---

## Beat 2 — One brief, and the first real question (0:15–0:40)

**Type:**
```
Design my apartment. Budget is EGP 400,000.
```

⚠️ Do **not** say "warm minimal, open plan" — that pre-answers both questions and the agent
will correctly ask nothing.

**What happens:** sets the budget, reads the plan, then stops and asks whether to open the
kitchen into the living space.

**Say, over the question:**
> "It's not guessing at this. Taking a wall out is structural and it costs real money, so
> that's my call, not its call."

**Click:** *Yes — open it up.* Register **1 → 2**.

---

## Beat 3 — It does the work it's qualified to do (0:40–1:05)

**What happens, unprompted:** demolition marked and flagged for structural verification →
`design_services` → power, lighting, cooling, water across all six rooms. Register
**2 → 5**.

**Say:**
> "And now watch what it doesn't ask me. It's not asking where the sockets go, because
> that's the job. Every habitable room gets a split unit — this is Cairo, forty degrees in
> summer. Wet rooms get supply and drainage, and no general sockets. That's a real MEP
> design, and it came from knowing what each room is *for*."

**This is the beat that separates Wright from a chat wrapper.** Don't rush it.

---

## Beat 4 — The second question, then the flat fills in (1:05–1:25)

**What happens:** it stops again and offers two named palettes drawn from the brief.

**Say:**
> "Two questions in the whole job. The wall, and how it should feel. Those are the two a
> client actually has an opinion about."

**Click:** *Warm Minimal.* The flat furnishes; the header bill climbs to its total.
Register **5 → 6**.

**Say:**
> "One instruction. It didn't place furniture piece by piece — it compiled a scheme, against
> a budget, out of real products."

---

## Beat 5 — The drawing set (1:25–1:50) — **THE CENTREPIECE**

**Do:** click **Drawings**. Page through **A-102 demolition → E-201 power → P-301 plumbing →
A-103 furniture.** Let each sheet sit. Slow down here.

**Say:**
> "Everything I just said in plain English came out as this. Six sheets. Hatched demolition
> with keynotes and a method schedule. Circuits P-1 to P-4, homerun arrows, mounting heights,
> a panel schedule for DB-1. Pipe sizes. A furniture schedule tagged against real SKUs at
> real Cairo prices. Nobody drew these. They recompile every time the model changes, so they
> can't drift from the design or the bill."

**If you cut one thing for time, do not cut this.**

---

## Beat 6 — Walk in, and make it photoreal (1:50–2:05)

**Do:** **Walk** mode → stand in the living/dining looking along the north elevation →
**Render**.

**Say:**
> "And the same model, photoreal — from this exact camera. It's re-lighting the apartment I
> specified, not inventing a nicer one."

⚠️ **The one beat with no fallback.** Rehearse it. Stay in the living room — it is the only
art-directed room.

---

## Beat 7 — Build (2:05–2:20)

**Do:** **Build** tab. Contract value, weeks, the three tiles, documents issued, the
programme with its engineer sign-off chip. **Build this → Confirm.**

**Say:**
> "Price, programme, and the documents that get issued with the contract. Demolition needs an
> engineer's certificate before Wright releases it, and every milestone is verified against
> those drawings before it's signed off."

**Closing line:**
> "Floor plan to a built apartment. Wright is the operating system for apartment fit-out."

---

## Honesty constraints — narration, not production

Fake the timing, the takes, the pre-warmed renders freely. These four sentences must not be
said, because each is a claim the product cannot support under questioning:

1. **"It reads any developer's floor plan."** The extractor is staged and imports exactly one
   apartment (`floorplan/extract.ts` says so at the top). If Beat 1 shows the import overlay
   at all, describe it as importing *this* plan.
2. **"That's the EKTORP."** The bill line is a real SKU at a real price; the mesh underneath
   is a Poly Haven CC0 model. "Real products at real Cairo prices" is true — it's a claim
   about the bill. Pointing at the screen and naming the SKU is not.
3. **"It worked out where every piece goes."** Not for a room in `CURATED` — there the
   placement is a lookup. "It furnished it" is fine; "it composed it" is not.
4. **"No payment is taken in the app"** — this one you *should* say, and it's already in the
   Build tab copy. It's true and it pre-empts the obvious question.

---

## Filming

YC asks for two videos and they are different things.

**Founder video — 1 min, required, NOT this script.** No script, no postproduction, talk like
you would to a friend. Rehearsing it makes it worse.

**Product demo — this script.** Plain screen recording with a voiceover. YC's own line is
that if you're going to spend time making something cool, put it into the product instead —
so music, title cards and transitions read as compensating for a thin demo. Cut dead resolver
latency (that's respecting their time, not production). Record beats separately and assemble;
a single take is hostage to one slow turn. Deliver as an unlisted YouTube link.

---

## Open decisions

- **Import overlay in Beat 1?** Cut for time and honesty risk, or keep as a 6-second opener.
  Currently written as cut — Beat 1 starts in the flat.
- **Replay or live?** Record a take you like, replay it for the shoot. Freeze it LAST, after
  the living room is art-directed.
- **Model for the recorded take.** Replay decouples cost from the shoot, so use the best
  model for the recording and judge it on transcript prose.
