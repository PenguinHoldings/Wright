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

## Files

`engine/src/agent/` — `room.ts` (world, verbs, checker), `tools.ts` (the tool surface and state
text), `plan-svg.ts`, `camera.ts`, `prompt.ts`; `engine/src/custom.ts`; `engine/scripts/designer-agent.ts`
(the harness) and `agent-personas.ts` (three test clients); tests in `engine/test/agent.test.ts`.

## Evaluation

Three clients (Laila: sun-washed Zamalek warmth; Nour and Karim: bare Japandi; the Mostafas: a grand
classic salon) × the 3-bedroom reception. Compare, from the same fixed camera, today's recipe
layout against the agent's room; judge fit to brief, spatial quality and buildability. Results
are recorded in HANDOFF.md.
