# Wright — YC demo, scripted flow (2026-07-26)

Supersedes `research/demo-script.md`, which is stale (old floor plan, old arc, no drawings,
no build beat). This is the shooting script: every beat has the exact line to type, what the
app does, and what to say over it.

**The claim being proved:** you describe an apartment fit-out in plain language, and Wright
compiles it — drawings, quantities, prices, programme — into something you can buy and
someone can build. Coding agents for architecture and design.

**Runtime:** ~2:15. The old 60–90s target is dead; the drawing set alone is worth 30 seconds
and it is the strongest thing in the product.

---

## The spine

```
plan in → demolish → MEP → finish → furnish → price → drawings → render → build
   A-101    A-102     E-201/202/P-301   —      A-103    —        6 sheets    —      job
```

The drawing register is the running scoreboard. It sits in the tab bar and climbs
**1 → 2 → 4 → 5 → 6** as you talk. Never announce it. Let the viewer notice.

### Sheet triggers (`frontend/src/drawings/sheets.ts:55`)

| Sheet | Trigger |
|---|---|
| A-101 General Arrangement | always |
| A-102 Demolition Plan | any `remove_wall` |
| A-103 Furniture Layout | ≥1 placed item |
| E-201 Power & Small Power | `add_outlet` / `add_switch` / `ac_unit` |
| E-202 Reflected Ceiling | `light_point` |
| P-301 Plumbing & Drainage | `plumbing_point` / `drainage_point` |

⚠️ **The trap:** a single "sort out the electrical" turn usually yields sockets only — that's
E-201 and no E-202. Ceiling is its own trigger. The script names light points explicitly.

---

## Pre-flight

- Reset the project (clears scene, chat, renders, and any build reservation).
- No `?dev` — product surface, not developer chrome.
- Model picker on a fast resolver. Rehearse the exact one; a slow turn kills the pacing.
- Mouse **off** the viewport before each cut — hovering draws the gold SelectionRing on the
  floor and it looks like a bug.
- Have the floor-plan image ready to drop.
- Hard reload (Ctrl+Shift+R) before the take. HMR-damaged canvas is the classic false alarm.

---

## Beat 1 — Floor plan in (0:00–0:20)

**Do:** Home screen → *Import floor plan* → drop the plan image. Scan pass runs, extraction
steps tick, rooms and areas land, confirm gate. → *Open in Wright*.

**Lands on:** Unit 402, New Cairo. 88 m², six rooms, bare shell. Kitchen **closed** — which is
how these units are actually handed over, and the reason the next beat exists.

**Say:** *"This is a core-and-shell apartment in New Cairo. Bare walls, bare floors, closed
kitchen — the way millions of units are handed over across the region. I give Wright the
developer's floor plan."*

> ⚠️ **Honesty line.** The extractor is staged — it imports exactly one apartment
> (`floorplan/extract.ts` says so at the top). Never say "works on any plan." If asked:
> "the extractor is the part we're finishing; the plan semantics are a vision-model read
> and the geometry is deterministic."

**Register: 1 sheet.**

---

## Beat 2 — Demolition (0:20–0:40)

**Type:** `Knock down the wall between the living room and the kitchen.`

**Watch:** the wall is marked in the viewport, flagged for structural verification. The tab
register ticks **1 → 2**.

**Say:** *"Opening the kitchen into the living space is the single most common fit-out move
here. Notice it didn't just delete a wall — it flagged it for a structural engineer. Wright
specifies. A licensed human certifies."*

---

## Beat 3 — MEP, in one breath (0:40–1:05)

**Type:** `Add sockets and switches through the flat, ceiling lights in every room, and a
water and drainage point for the kitchen sink.`

**Watch:** register **2 → 4 → 5** (power, then ceiling, then plumbing). This is the beat that
proves the set is generated from intent, not a template.

**Say:** *"Now the services. Sockets, switches, lighting, water. I'm describing what I want,
not drafting anything."*

> ✅ **Dry-run 2026-07-26, DeepSeek V4 Flash:** this exact line landed all three triggers in a
> single turn — 19 annotations, register 2 → 5. One sample, so still rehearse it, but the
> phrasing works. Naming all four services explicitly ("sockets and switches", "ceiling
> lights in every room", "water and drainage") is what does it; don't shorten to
> "sort out the electrical".
>
> ⏱️ It took ~20 s. That is a long silence on camera — **cut on the wait.**

> ⚠️ If a trigger misses, follow up narrowly rather than repeating the whole line:
> `Add a ceiling light in each bedroom.` / `Add a drain for the kitchen sink.`

---

## Beat 4 — Finish and furnish (1:05–1:30)

**Type:** `Design and furnish the whole apartment — warm minimal, sage and cream, under
EGP 250,000.`

**Watch:** one `design_apartment` call. Scheme cards, one line per room — not twenty tool
rows. Rooms fill in. The bill in the header climbs to its total. Register **5 → 6**.

**Say:** *"One instruction. It didn't place furniture piece by piece — it compiled a scheme:
layout, materials, and a priced bill of real products, against a budget."*

---

## Beat 5 — The drawing set (1:30–1:55) — **the centrepiece**

**Do:** *Now* click **Drawings**. Page through A-102 demolition → E-201 power → P-301
plumbing → A-103 furniture.

**Say:** *"Everything I just said in plain English came out as this. Six sheets. Hatched
demolition with keynotes and a method schedule. Circuits P-1 to P-4, homerun arrows, mounting
heights, and a panel schedule for DB-1. Pipe sizes. A furniture schedule tagged F-01 against
real SKUs and real prices. Nobody drew these. They recompile every time I change the model,
so they cannot drift from the design or the bill."*

**This is the moment the pitch lands.** Slow down. Let a sheet sit on screen.

---

## Beat 6 — Photoreal (1:55–2:05)

**Do:** Drop to **Walk**, frame the open living/kitchen along the 11 m north elevation.
Hit **Render**.

**Say:** *"And the same model, photoreal — from this exact camera. It's re-lighting the
apartment I specified, not inventing a nicer one."*

> ⚠️ Structural fidelity is the risk here. Rehearse it. If the render drifts from the built
> room, tighten `_STRUCTURE_RULE` in `backend/render/fal.py` — that string is the lever.

---

## Beat 7 — Build (2:05–2:25) — the close

**Do:** **Build** tab. Contract value, weeks, the three tiles, documents issued, the
programme with the engineer sign-off chip. Click **Build this** → **Confirm**.

**Say:** *"Price, programme, and the documents that get issued with the contract. Demolition
needs an engineer's certificate before Wright will release it. I reserve the build — the spec
locks, a site lead is assigned, the trades are booked in sequence, and every milestone gets
verified against those drawings before it's signed off."*

**Final line:** *"Floor plan to a built apartment. Wright is the operating system for
apartment fit-out."*

---

## What to optimize, per beat

Ordered by how much each would improve the film.

1. **Beat 6 fidelity (highest value).** Unverified end-to-end on a real frame. The one beat
   with no graceful fallback on camera. Rehearse before the take; the lever is
   `_STRUCTURE_RULE` in `backend/render/fal.py`.
2. **Beat 3 reliability.** Downgraded after the dry-run above landed 3/3 triggers in one
   turn — but it's one sample and three sheets ride on it. Rehearse 5×. If it ever skips,
   the durable fix is widening the `annotate_construction` prompt so "lighting" implies a
   `light_point` per room and "sink" implies both `plumbing_point` and `drainage_point`.
3. **Beat 4 budget accuracy.** Known gap: repeated "make it cheaper" turns accumulate
   duplicate dressing pieces and the bill drops only modestly. The script asks for a budget
   **once** and never negotiates — deliberately. Don't improvise a haggling beat on camera.
4. **Register visibility.** The badge is small. If it doesn't read on video, consider a brief
   highlight when the count changes. Do NOT add a "generate drawings" button — the set being
   continuous, not exported, is the whole point.
5. **Beat 1 honesty.** Staged extractor. Fine to show, fatal to oversell.
6. **Viewport polish** (rug-on-sofa overlap, dashed lines) — cosmetic, but Beat 6 captures
   the viewport, so defects propagate into the photoreal render.

## Filming — settled against YC's own guidance (2026-07-26)

YC's application asks for **two different videos**. This script serves the second one only.

### 1. Founder video — 1 minute, required, NOT this script
Introduce the founders, what you're building, why you. YC's instructions are explicit and
unusual: **do not recite a script**, talk the way you would to a friend, and use **no
screenshots and no postproduction**. Camera on, one take, slightly rough is correct. Writing
and rehearsing this one makes it worse, which is why nothing in this document applies to it.

### 2. Product demo — this script
YC tells applicants to include a demo and treats it as carrying more weight than the written
application. Register decisions, now settled:

- **Plain screen recording with a voiceover. Not a launch video.** YC's line is: *if you're
  going to spend time making something cool, put it into the demo/product instead.* Music,
  title cards, transitions and motion graphics are the exact thing they're telling you not
  to build — and they read as compensating for a thin product. Wright's product is not thin.
- **Cutting dead resolver latency is fine** — that is respecting their time, not production
  polish. Cut *on* the wait, never film through it.
- **Record beats separately and assemble.** A single unbroken take is hostage to one slow
  turn, and Beat 3 alone is a ~20 s wait.
- **Trim to ~90 s if it costs nothing.** 2:15 is defensible because the drawing set earns it,
  but every second past ~90 s should be there because it proves something. First cuts if
  needed: Beat 6 (render) folds into Beat 5, and Beat 1's import can lose its middle.
- **Unlisted YouTube link** is the expected delivery format.

Sources: YC Startup Library, *YC Application Tips: Include a demo*; YC's application video
instructions (1 minute, no script, no postproduction).
