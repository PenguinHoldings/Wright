# The designer agent (2026-09-29)

_From "the model picks from my menu" to "the model designs, the engine keeps it honest."_

## Why

Concepts (`engine/src/taste/concept.ts`) made designs less hard-coded — room programmes drive
generated layouts — but the model can still only choose among options we wrote. Real interior
design is open-ended: a daybed under the window, a tea corner for a mother-in-law, two sofas at
an angle to catch the view. Frontier models have the judgement for that; what they lack is
spatial reliability, exact fit, and knowledge of what exists and costs what in Cairo.

So the model gets **tools**, the way a coding agent gets a compiler: it acts, looks, is told
precisely what is wrong, and fixes it.

## The division of labour

| The model (judgement) | The engine (truth) |
|---|---|
| the idea for the room, its zones and focal wall | the room: walls, doors and their swing, windows, dimensions |
| what goes where, in words ("facing the sofa at 2.2 m") | exact positions from those words (`agent/room.ts` `locate`) |
| which product, by the brief | the real catalogue: ids, sizes, prices, how each looks (`search`) |
| when nothing fits: a made-to-measure piece | a priced, buildable custom piece (`custom.ts`: slot model + workshop estimate, marked unbound) |
| critique: balance, scale, harmony, the brief | the checker: overlaps, door swings, windows, walkways, clearances — each with the number |

The model never invents a product, a price or a coordinate. It can only place ids that `search`
or `custom` returned; the checker refuses `done` while any error remains.

## The loop (each turn)

```
state (room, pieces, problems) + last results + brief ─┐
plan from above (SVG → PNG, free)                      ├─► model ─► thought + ≤8 actions ─► tools ─► new state
viewport screenshot from the room's fixed camera ──────┘                                    (checker runs)
```

- **Eyes, at no cost:** the viewport of the app's own 3D from `/bake?…&cam=fixed`, and a dimensioned
  plan drawing (`agent/plan-svg.ts`: 50 cm grid, piece ids, heavy front edges, door swings, problems
  in red). The fixed camera (`agent/camera.ts`) comes from the room's shape alone — the corner by
  the door, looking across — so every look (before, after, any concept) is from the same place.
- **Stateless turns:** each prompt carries the current state and the last results, not the whole
  transcript, so context stays small and every turn can be cached and replayed.
- **Spatial verbs** (`agent/room.ts`): `wall + along + gap`, `facing + distance`, `in_front_of`,
  `beside`, `corner`, `under_window`, `over`, `centre`, `at`. Headings in 45° steps.
- **The checker** (`check`): out of the room · overlaps (chairs tuck under tables) · door swings ·
  tall pieces before windows · art on walls · walkways by grid search from the door (error under
  55 cm, warning under 80) · a designer's habits: coffee-table distance, chair pull-out, a spread
  seating group, access beside a bed. Errors block `done`; warnings are advice.

## Where the result lives

A session becomes design choices, so the rest of Wright (3D, bill, spec, package, share links)
just works: `rooms[id].arrangement` (placements, each with its own product), `design.custom`
(made-to-measure pieces) and room finishes (`agent/tools.ts` `applyToDesign`). A design stays a
small JSON list of choices.

## Cost

A room takes 8–14 turns. The expensive part is images; they are free here (viewport captures and
an SVG plan). With a cheap vision model a room costs cents. At scale the plan: buyers in a compound
share unit plans, so rooms are designed **offline** (on the owner's subscriptions today) in many
variants per plan × concept, then adapted to each buyer with a few live turns.

## Signature kits (2026-09-30)

A free agent filling a room from 900 unrelated products makes busy rooms: every pick fine, nobody
curating the whole. Real design quality comes from a designer's point of view, so the agent now
works **inside a signature kit** — a real designer's way of doing a home, as data
(`data/kits/index.json`, schema `engine/src/agent/kit.ts`):

- **Palette lock** — which wood tones, metals, neutrals and accents may appear. Search only offers
  what fits; anything outside is a checker ERROR. Client-owned pieces (`custom` + `owned`) cost
  nothing and are exempt (Teta's walnut sideboard).
- **Compositions** — proven room arrangements written in spatial words that fit any room: wall
  roles (`focal`, `window`, `entry`, `opposite`), zones along the focal wall (`seating` toward the
  light, `dining` toward the entry), pairs by `offset`, chairs `around` a table, fallback places
  (`alt`). `anchors()` reads the room the way a designer does on arrival.
- **Finishes, moves and rules** — the kit's finishes, how it shifts any client's taste, its piece
  cap per room ("rooms breathe"), and the designer's rules in words for the agent.

The kit's composition is laid down as a **first draft with no model** (`draftFromKit`): the right
table for the brief's seats (a workshop table when the catalogue has none long enough), only as many
chairs as fit, optional pieces left out when they clash. The agent then adapts the draft to the
client — their must-haves, their own pieces — and edits down. `Zamalek Light` is the first kit,
written by Wright as a stand-in for a Cairo designer's.

New checks from the first runs: the coffee table on the sofa's axis; seats within the group;
the brief's seat count; nothing above a window's sill in front of it; art never across a window.

## Senior designer review (2026-09-30)

Every finished room can go to a **review desk** (`/studio/reviews`, `backend/routes/reviews.py`,
table `design_reviews`): the reviewer sees the room as the client will (the app's 3D from the fixed
camera), the plan, the agent's note, the checker and the priced pieces; pins notes to pieces on the
plan or to points in the view; and approves or sends it back. The agent revises from exactly those
notes (`--review <id>`) and submits the next version (`parent_id`). Reviewers are `REVIEWER_EMAILS`
(anyone in development). Every verdict is kept — the record for judging, and later training, the agent.

## Styling

`style` places plants, vases, bowls and books by the same spatial words (on a piece with `over`);
a styled room drops the automatic corner plants (`arrangement.styling` → `decor.ts`).

## References (2026-09-30)

A designer works from precedents, not from nothing. A **reference** (`data/references/`,
`engine/src/agent/reference.ts`) is a curated room decomposed into a recipe: palette by share of
the view, the moves that make it work (in words), surfaces, and pieces as kit steps (catalogue words
or made-to-measure specs, placed by spatial words with alternatives), plus styling. Because it is
spatial words, it **translates** into any room of its type that is big enough (`referencesFor`);
`draftFromReference` lays it in with no model, and `designer-agent.ts --reference <id>` hands the
agent the draft plus `referenceBrief` (keep the moves, adapt, don't redesign). Pipeline shape:
**library → match (profile ↔ references) → translate (no model) → adapt (agent) → review → present.**
Kits and references share the step machinery (`laySteps`).

The whole pipeline, as built: **decompose** (`engine/scripts/decompose-reference.ts`, a vision model
reads the photo into a recipe; it is validated and translated into every room it claims to fit,
and each failure goes back to the model until it fits) → **match** (`matchReferences`: the taste
score on the same dimensions as products; a piece that breaks a veto costs the reference and is
named for the agent to swap) → **translate** (`draftFromReference`, no model; `laySteps` tries the
designer's place, the alternatives, then the group pulled in) → **adapt** (`designer-agent.ts
--reference auto`, tools include `paint` and `revert`) → **review** (`/studio/reviews`, the notes
stay in the agent's prompt every turn) → **present** (the photographer's three-quarter camera).

**Ceiling test** (`engine/scripts/reference-build.ts`, then `photo-shots.ts`): the reference
recreated with no model, beside its photograph. The composition carries over; the look does not.
What's missing is all assets and rendering, not layout: curved pieces come out as boxy generic
templates, no fabric/stone/wood texture (bouclé, travertine, oak all flat colour), IKEA picks
ignore colour (a white sideboard for "oak"), no real artwork (the wall-art pick is a mirror and
doesn't show), the stone-floor query lands on a wood-look tile, no sheer curtains. Next
investment: a material library (CC0 PBR textures: bouclé, travertine, oak, linen, plaster), a
handful of hero models (curved sofa, tub chair, plinth table, drum), real art panels, and colour
as a hard filter in catalogue search.

## Designer → solver → critic (2026-10-01)

The first agent did the designer's and the draughtsman's jobs at once: every turn it pushed
coordinates, read clearance errors, and started cold with five one-line notes. The run viewer showed
the cost (most turns spent nudging chairs; requirements forgotten between turns). The restructure
gives each part the job it's good at:

- **Designer (model)** writes a **design spec** (`engine/src/agent/spec.ts`): concept, reasons, groups
  (`focal_wall`, `conversation` — sofa_and_pair / facing_sofas, `dining` with seats, `reading_corner`),
  pieces by role as catalogue words or made-to-measure specs, surfaces, paint, soft goods, styling. No
  coordinates. The spec is the memory: every round reads and edits the whole document.
- **Solver (code)** `solveSpec` lays each group the way designers arrange it (templates over the
  step layer, with fallbacks and the group pulled in), seats the table, finishes, styles, then
  repairs (drops optional pieces that cause errors) and reports what it couldn't do as decisions in
  design words ("dining for 12 doesn't fit with two sofas").
- **Critic (model)** sees the photographs (photo preset, photographer's and corner views) beside the
  reference and the brief, plus the solver's report and the validity scorecard, and returns up to six
  notes against the rubric — issue as seen, change in spec terms.
- Loop: design → solve → photograph + score → critique → revise, up to 3 rounds, stop when the critic
  says ready and every gate passes. `engine/scripts/dsc.ts`; traced like the agent.

## The solver as a framework (2026-10-02)

The first solver knew four group kinds in code and placed pieces one at a time with a short list of
fallbacks; on 34 saved designer specs it placed 85% of what was asked and completed 3 rooms. It is
now three parts, and only one of them is code:

- **Relations** (`agent/pattern.ts` `Rel`): the vocabulary — against a wall (focal / opposite /
  window / entry / side / any, along the group's zone or anywhere free), free-standing in the zone,
  `facing`, `in_front_of`, `beside`, `by` (close, any free side, never in front), `flank` (at its
  side, turned to it), `above` (hung over it), `over`, `corner`, `under_window`, `around` (seats
  round a table), `near`, `toward`. Each relation stands for many candidate places. An anchor is a
  member's role, a slot, `@focal` (what the room looks at) or `@group` (the group's pieces so far).
- **Patterns** (`data/patterns/index.json`): how designers arrange a kind of group, as data — members
  (which slots, how many, optional) each with relations in order of preference. A relation whose
  anchor isn't in the room is skipped, so one pattern covers "with a focal wall" and "without".
  Eleven so far: focal_wall, conversation, facing_sofas, dining, reading_corner, games_table,
  storage_wall, entry_console, bed_wall, desk_nook, free. `defaults` gives every slot a natural
  place, so a piece no member takes stays with its group instead of vanishing. **A new room type or
  way of arranging is a new pattern — no solver code.** The designer's prompt lists the patterns from
  this file (`patternGuide`), and a spec piece may carry its own `place` relations.
- **The arranger** (`agent/arrange.ts`): search. Floor groups get zones along the room in every
  order (each pattern says which end it prefers: the light, the way in); pieces go in by beam
  search (anchors keep all their options open, a table shifts to seat everyone); after each group
  the full checker prunes rooms that block the way; at the end an accessory in an error is moved,
  then left out, least important first. Hard rules for one piece are `fits` in `room.ts` (the
  checker's rules plus a clear zone inside every door and arch). Soft: relation preference, zone
  preference, warnings, groups under 40 cm apart (reported to the designer as advice). Product
  choice: the designer's made-to-measure piece, the best catalogue match with smaller fallbacks, or
  — when the catalogue has nothing for the words — the workshop makes it at the usual size.
- **What couldn't be done is said in design words**: "10 of 14 seats: the table is 2.8 m — a longer
  table seats more", "left out — in front of a window".

**Iterating on it:** `data/eval/specs/` holds designer specs from past runs; `npx tsx
engine/scripts/solver-bench.ts [--why] [--warnings] [--plans dir]` replays them with no model
(¼ s each) and prints placed / complete / valid / seats and why each piece was dropped; plans as
PNGs to look at. `engine/test/arrange.test.ts` holds the floor (≥ 97% placed, every room valid, a
bedroom and a games table from patterns alone). Now: **99% placed, 32/34 complete, 34/34 valid**.
Add a saved spec whenever a run shows a room the solver got wrong; fix the pattern or the relation;
the bench says whether anything else moved.

## The evals as they stand (2026-10-03)

Four instruments. Each answers one question; each has a known blind spot. Numbers are from 2026-10-03.

| # | Question | Instrument | Model calls | Trust |
|---|---|---|---|---|
| 1 | Can the solver build what the designer wrote? | `solver-bench.ts` — replay saved specs | none | high, on the untuned blocks |
| 2 | Does the designer follow the client? | `eval-spec.ts` — change one line, whose room is this | ~30 | a floor, not a ranking |
| 3 | Is the room a client could accept? | `scorecard.ts` — gates from code | none | high for what it checks |
| 4 | Does it look better than the alternative? | `eval-compare.ts` — blind pairwise judge | ~4 a pair | **not yet usable** |

**1. Solver bench.** 49 specs in `data/eval/specs/`, in four blocks: the 34 the solver was tuned on,
and 15 written afterwards (`v2-*`, never tuned on); each in the room it was written for and in a
smaller room no spec was written for. Per block: *placed* (asked pieces present), *complete* rooms,
*valid* (no checker error), *seats met*, *first choice* (pieces where their first relation puts them —
the only number about WHERE, not whether), *tight* (groups under 40 cm apart), and *shown as* (each
distinct product once: IKEA's model / generated from a photo / hero / plain shape; rugs and art aside).
Tuned block: 99% placed, 33/34 complete. Fresh specs: 96%, 10/15. Fresh specs, unseen room: 87%, 3/15.
Every room in every block is valid. **Read the fresh blocks; the tuned one flatters.** Blind spots: it
cannot say an arrangement is good, only that it is what the pattern prefers — look at `--plans`. And
once a fresh block is used to fix the solver it is no longer fresh: add new specs after each round.

**2. Designer evals.** *Change one line*: one brief, eight single edits (a piano, fourteen seats,
nothing curved, a tea corner, toddlers, no dining, no rug, an owned painting); code checks the spec
answered it, the solved room has it, and that the unedited design did not already (the control), against
the noise of two unedited runs. Sonnet: 8/8 answered, 8/8 built, 7/8 valid. *Whose room is this*: six
clients designed from the brief alone; a blind judge picks the client from the room's contents among
three briefs: 6/6 for both judges. Blind spots: both are easy — Haiku also answers 8/8, and a judge can
match the room's words to the brief's. They show the designer is not ignoring the client; they do not
separate a good designer from an adequate one.

**3. Scorecard.** Gates: buildable, brief met (seats, owned pieces), vetoes, budget. Metrics: palette
match, buyable share, focal feature, rug under seats, density. Deterministic. Blind spot: taste.

**4. Pairwise looks.** Built (blind X/Y, both side orders, several judges, Wilson intervals, an owner
calibration page) and run once — and that run measured nothing, because both systems started from the
same reference and the same eight hero meshes. It did show why the side swap exists (one judge chose
whichever room came first, every time). It needs: systems that genuinely differ, renders worth judging
(real models), and the owner's calibration picks, which have not been made.

**What no instrument measures yet:** whether a finished, rendered room looks good to a buyer.

## Real sizes, and choosing from photographs (2026-10-02, later)

Looking at rendered rooms (not the numbers) showed four faults; each has a fix in code.

- **Sizes.** IKEA's published measurements are not its models': `backend/sourcing/ikea_bounds.py` reads
  every model's own bounds (48 had width and depth swapped, 203 were off by over 10%, 83 had none) into
  `data/ikea-sizes.json`; `sized(e)` in `data.ts` is what anything that *places* a piece uses. The looks'
  catalogue keeps the published sizes (the taste gates were tuned on them).
- **The shortlist.** Plan → search → choose only works if the search offers something worth choosing.
  It didn't: word hits counted equally ("three" as much as "linen"), a product's name hides its material
  ("Seglora natural" is cognac leather), and one product was listed once per look that carries it. Now
  (`realMatches` in `agent/tools.ts`): every real product's main colour is measured from its own
  photograph (`engine/scripts/photo-colours.ts` → `data/photo-colours.json`, 889 products; used for
  ranking only, never for taste tags); the colours the designer named (the shops' words plus a
  designer's: ivory, stone, cognac, sage…) rank products by distance in Lab; part and filler words don't
  count; a product is listed once; eight candidates, the last two by the client's taste alone.
- **Photographs.** The choose call gets a contact sheet (`contactSheets` in `dsc.ts`, thumbnails cached
  in `.eval/thumbs`): a row per piece, each candidate's photo under the code its line carries. `--no-photos`
  is the control; `--plan-spec <spec-plan.json>` re-runs search and choose on a saved plan (one call).
- **Passed on means passed on.** A piece the designer left without a product used to get the top-ranked
  shop product anyway — the very one it had just declined (a recliner for "low oak lounge chair"). The
  choose step now marks it `workshop: true`, and the solver makes it from the designer's words.
- **The photographer.** `photoCameras` took a place along the wall opposite the focal wall, so a group
  that stood elsewhere was shot from behind or cut off. Given where the groups stand (`Group`: centre,
  pieces, which way the sofa faces), it walks the room's edge and takes the spot that sees the whole group
  from 2–5 m, nothing tall in front of the lens, from the seats' front quarter.
- **Checker.** A seat is reached by walking to within a step and sidling the last of it; pieces up to
  1.1 m may stand at a window; pruning keeps each distinct standing of a group's anchors.

**Measured on a fresh set** (`v4-*`, six clients designed with the photo shortlist, never tuned on):
whose-room 6/6 for both judges; solver 99% placed, 6/6 valid, 6/6 seats in the room written for and
100% / 6/6 / 6/6 in the unseen room. Distinct products shown as a real model: 54% (v3 said 75%, but a
third of those were products the designer had passed on and the solver put there anyway — that number
was flattering, this one is what the designer actually chose). What the designer chose a real product
for, by role: side table 6/6, pendant 5/5, armchair 5/6, floor lamp 7/10, coffee table 4/7, dining
table 3/6, dining chair 3/6, sofa 2/6, rug 2/8, **sideboard 0/8**. That is the asset to-do list, and
batch 2 (42 sofas, 6 sideboards, 17 media units, 10 dining tables, 11 dining chairs) is aimed at it.

Still open, seen in the same renders: rooms fuller than the brief wants (a shelf behind a sofa, a lamp
mid-room), a dining table placed in front of the entry door, and the designer preferring its own
made-to-measure piece over a close real one (a judgment call the prompt leaves to it).

## Evaluation — the method (2026-10-01)

Two instruments, because "valid" and "looks good" are different questions.

- **Valid — from code** (`scorecard.ts`): gates buildable (no checker errors), brief met (seats,
  owned pieces kept), vetoes respected, on budget (≤ +10%); metrics palette (share of pieces within
  CIE76 ΔE 20 of the reference palette), buyable share, focal feature, rug under the seats' front legs,
  density. Gates are pass/fail; a regression rejects a change regardless of looks.
- **Looks — the blind pairwise critic** (`eval-judge.ts`, rubric `data/eval/rubric.json` with written
  anchors): A vs B vs tie per criterion on the same room and cameras; blind (X/Y); asked in both side
  orders, a flip counts as a tie (measures and cancels position bias); repeated samples; several
  judge models with agreement reported; the judge should not be the designing model.
- **Calibration** (`eval-compare.ts` writes `calibration.html`; `eval-calibrate.ts`): the owner's blind
  picks on the same pairs; a criterion is trusted at ≥ 75% agreement over ≥ 5 picks, otherwise its
  anchors are rewritten or it's left out of the ship decision. Re-checked with fresh pairs over time.
- **Set** `data/eval/set.json`: 3 clients × 2 apartments; the second apartment is held out from tuning.
- **Ship rule**: no gate regresses, and the new system's win rate (wins + ½ ties) over the old is
  clearly above 50% (Wilson 95% interval reported). `eval-run.ts --system draft|agent|dsc`, then
  `eval-compare.ts A B`.

## Files

`engine/src/agent/` — `room.ts` (world, verbs, checker), `tools.ts` (the tool surface and state
text), `plan-svg.ts`, `camera.ts`, `prompt.ts`; `engine/src/custom.ts`; `engine/scripts/designer-agent.ts`
(the harness) and `agent-personas.ts` (three test clients); tests in `engine/test/agent.test.ts`.

Clients (`agent-personas.ts`): Laila (sun-washed Zamalek warmth, Teta's sideboard, lunch for 12),
Nour and Karim (bare Japandi), the Mostafas (a grand classic salon). Eval scripts:
`eval-run.ts`, `eval-judge.ts`, `eval-compare.ts`, `eval-calibrate.ts`; run viewer `run-report.ts`.
