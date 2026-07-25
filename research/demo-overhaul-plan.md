# Demo Overhaul Plan (settled 2026-07-20)

Goal: a YC-ready demo. Three root moves + supporting fixes, replacing incremental polish.
The 60–90s arc every phase serves: floor plan in → "furnish for EGP 250k, warm minimal" →
whole apartment compiles in seconds → eye-level walk → camera rests, frame resolves photoreal
→ "bring it under 220" → items swap, bill drops → *everything is buyable in Cairo today*.

The waypoint/collision/mutator layer is NOT touched — every phase builds on it.

## Phase 0 — Ground-truth fixes (hours)
- [x] Camera never moves on agent edits (kept: named views, ask_user focus).
- [x] Floor texture bug: `'oak'` mapped to `wood_floor_deck` (outdoor decking — dark/red).
      Light species (oak/ash/maple/…) now → laminate_floor_02 (light honey oak); decking only
      via 'deck'; wood tile size 1.2→2.0 to cut repetition. Verified in viewport.
- [x] `sceneSummary()` blindness: zones now carry `size_m` + contained item keys, items carry
      `zone` — plus a prompt rule to check contents before placing (kills duplicates).
- [x] Demo floor plan: bathroom re-cut to a 2×2 corner, Bedroom 2 is a 12 m² L with two real
      bed walls (was a 4×2 corridor no bed could fit). Takes effect on project Reset.

## Phase 1 — Scheme compiler ← DONE 2026-07-20 (see frontend/src/scene/schemes.ts)
Shipped: seating_group / bed_wall / dining_set / corner_accents expanders; furnish_room +
design_apartment tools; rug/art made non-blocking in collision (the missing-rug bug); scheme
cards + quiet failures + no timings in the transcript; idempotent reuse = v1 pinning.
Verified e2e: one design_apartment call staged the flat, bill +EGP 39k, composed seating
group at eye level. Deferred: budget-driven grade swaps (needs Phase 2 priced catalog).

## (original Phase 1 spec)
The agent's public interface becomes schemes, not objects. Object tools remain for iteration.
- Layout templates (deterministic expanders over waypoints/collision): `seating_group`
  (rug mandatory, sized to seat fronts; coffee table offset; side table at arm; lamp behind
  reading chair), `bed_wall`, `dining_set`, `media_wall`, `corner_accents`, `counter_stools`.
  Seating angles toward focal (~30°); accent pieces get 2–4° jitter — never axis-perfect.
- `furnish_room(region, spec)` then `design_apartment(brief, budget_egp)` — one declarative
  document (palette + per-room templates + product picks) compiled in one pass.
- Budget-aware picking from the priced catalog; grade-tier swap for "bring it under X".
- Pinning: named items survive recompiles.
- ChatPanel: scheme cards (room, template, count, EGP) replace tool-row logs. No timings, no
  raw waypoint ids, failures resolve silently — narrate outcomes only.
- Persistent bill header: `EGP spent / budget`, live.

## Phase 2 — Real-product catalog ← DONE 2026-07-20
56 real Cairo products (IKEA Egypt / Ariika) generated via scripts/batch_gen_assets.py,
$1.06 total, QC'd (size gate; 6 rejects: dead image URLs / no-mask photos). Catalog now
carries price_egp + retailer + product_url per asset; resolver prompt shows prices; scheme
compiler prefers priced assets; bill uses exact catalog prices (no fuzzy match, no
loading state). Every category the templates need is covered (16 categories, EGP 594k
of buyable inventory). Re-run the script after a pricebook refresh — cached, ~free.

## (original Phase 2 spec)
- Batch pre-generate top ~60 pricebook products via `backend/services/asset_gen.py` (~$1.50).
- QC pass: scale normalization vs. listed dims, orientation, thumbnail; reject melts.
- Catalog the resolver sees = the pricebook (key, dims, price, retailer). Placeholder GLBs
  retired from the demo path.

## Phase 3 — Believable viewport ← DONE 2026-07-20
Most of the spec had already shipped in the UI-overhaul commit (baseboards, window/door
casings, cornices, ceilings with camera-height auto-fade, sun + soft/contact shadows,
window rect-lights, HDRI IBL, ground plane). Added this session: poché caps on every cut
wall (dark section-drawing ink line — verified in viewport, kills the foam-model read),
template default lighting soft_diffuse → midday (real sun shadows out of the box), plaster
tile 1.6 → 2.4 m (blotch cycling on 8 m walls). Eye-level-first presentation moves to the
Phase 5 demo script.

## (original Phase 3 spec)
- Eye-level is the product; orbit dollhouse demoted to minimap. Walk mode gets ceilings.
- Sun through actual window openings, sharp shadows, tightened contact AO. New default
  lighting preset (retire `soft_diffuse` as demo default).
- Procedural baseboards + door/window trim off wall-segments (scale cues).
- Poché caps on cut walls in orbit — cutaway reads as drawing convention, not foam board.
- Wall plaster tiling fix at room scale.

## Phase 4 — Path tracer ← BUILT, DEV-GATED 2026-07-20 (frontend/src/render3d/PathTracer.tsx)
`three-gpu-pathtracer` (v0.0.24, three bumped 0.169→0.180 for the peer dep) mounts beside
r3f, sharing the WebGL context. Rest-detection loop, camera-pose fingerprint, sample
accumulation to 220, EffectComposer handoff (`enabled={!tracing}`), a "developing" badge,
and self-disabling on tracer error — all built and verified via state inspection (traces,
compiles the megakernel, accumulates samples; MIS left ON for the dark-studio HDRI).
Gotchas fixed: StrictMode double-mount fought over refs (→ module-singleton state) and the
dispose-on-cleanup killed the live instance (→ no cleanup, one tracer per context).

DEFERRED (why `enabled: DEV`): could NOT get visual signoff of a lit traced frame — in the
embedded verification browser the frame comes back black/fireflies, most likely the pane
throttling rAF so the refine loop starves, but possibly an env-light transfer issue. Needs
a real-browser pass: open `?dev`, let a room settle, confirm the image lights up, then flip
the store default to `true`. Materials parity is inherent (the tracer reads the same THREE
materials); the Render-tab pathtraced-still capture seam is not built yet (FAL still owns it).

## Phase 5 — Demo assembly ← DONE 2026-07-20 (research/demo-script.md)
Scripted 60–90s arc written; verified end-to-end in the browser. Compile beat lands cleanly:
one `design_apartment` call → whole flat furnished with real IKEA-EG / Ariika products, ~EGP
223k under a 250k budget, scheme cards (not tool spam). Money beat: added the LIVE BILL TOTAL
to the resolver context (client.ts → chat route → prompt `_bill_section`) so the model stops
tallying its own picks and iterates against the real number; keeps the sofa, swaps priciest.

Two gaps found & documented (demo-script.md "Known gaps"): swap_object matches only the most
recent same-key item (should swap all / scope by region), and budget swaps drop the bill only
modestly (catalog low-end is shallow; finishes untouched; repeated prods accrue cruft — the
budget path should DELETE surplus, not only swap). Neither blocks the compile beat, which is
the demo's core. Follow-ups for the real recording, not blockers.

Execution order run: 0 → 1 → 2 → 3 → 4 → 5. All phases addressed.
