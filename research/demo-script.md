# Wright — YC demo script (60–90s)

The arc proves the one-sentence pitch: **floor plan in → a composed, priced, buyable
apartment out, negotiable in real time.** Every beat below is a real capability shipped in
the demo overhaul (research/demo-overhaul-plan.md), not a mockup.

Open the app clean (no `?dev` — the product surface, not developer chrome). Default project
is the Hyde Park Flat with the fixed floor plan. Model picker set to a fast resolver.

---

## Beat 1 — "Here's a bare unit" (0:00–0:10)
- Land on the **Orbit** dollhouse. Poché-capped cut walls read as an architect's drawing,
  not a foam model. Sun rakes through the windows (midday default).
- Say: *"This is a core-and-shell apartment in Cairo — bare walls, bare floors. The kind of
  unit millions of people buy unfinished."*

## Beat 2 — The compile (0:10–0:30)
- Type: **"Design and furnish the whole apartment — warm minimal, sage and cream, under
  EGP 250,000."**
- One `design_apartment` call. The transcript shows **one scheme card, one line per room**
  — not twenty tool rows. Rooms fill in: seating group with the rug under it, bed walls,
  corner accents.
- Header bill ticks up to its total as it lands.
- Say: *"One instruction. It didn't place furniture one piece at a time — it compiled a
  whole scheme: layout, materials, and a priced bill of real products."*

## Beat 3 — Walk inside (0:30–0:45)
- Click **Living** (or **Hero Three-Quarter**). Drop to eye level. Baseboards, window
  trim, grounded contact shadows — reads as a room, not a diorama.
- Say: *"Every one of these is a real product you can buy in Cairo today — from IKEA Egypt,
  from Ariika — at these prices."* (Open **Catalog** / **Bill** for a beat to show SKUs +
  EGP + retailer.)

## Beat 4 — The money beat: negotiate the budget (0:45–1:05)
- Type: **"Make it cheaper — swap the priciest pieces but keep the sofa."**
- The resolver reads the **live bill total** (fed into its context every turn), swaps the
  most expensive pieces for cheaper same-category products (`swap_object`), leaves the sofa,
  and the **header bill moves down live**. Scheme card names what changed.
- Say: *"I can negotiate with it. Keep what I like, cut the rest — it re-sources around my
  constraint against the real, live bill and updates as it goes. This is the loop a real
  buyer actually wants."*
- **Rehearse the exact numbers first** (see gaps below). Frame it as "cheaper", which always
  reads true, rather than a hard "under EGP X" that depends on catalog depth in that category.

## Beat 5 — The kicker (1:05–1:20)
- (Optional, if the pathtracer visual pass has landed and is enabled) hold the camera still;
  the frame refines to ground-truth GI in a few seconds — *the same scene, no AI redraw.*
- Or press **Render** for the FAL glamour still.
- Say: *"From a floor plan to a photoreal, priced, buyable apartment — in under two minutes.
  That's the operating system for apartment fit-out."*

---

## Fallbacks / gotchas
- If a room's bed skips (tight geometry), that's honest — the agent says so. Don't hide it;
  it shows the system reasons about fit.
- Keep to Orbit + one eye-level view; don't fumble Walk-mode navigation live.
- The budget beat depends on the priced catalog (56 real products, Phase 2). If a category
  is thin, the swap may not find a cheaper option — rehearse the exact numbers first.
- Pathtracer is `enabled: DEV` until a real-browser visual signoff (Phase 4 notes). Don't
  promise Beat 5's refine unless it's been flipped on and confirmed lighting correctly.

## Known gaps found during verification (2026-07-20) — fix before the real recording
1. **`swap_object` targets the wrong item by asset-key.** Verified live: "swap the dining
   chairs" matched only the most-recently-placed matching item, and once turned an armchair
   into a dining chair. The resolver self-corrected, but it muddies the transcript. Fix:
   make swap resolve ALL matching items, or scope by region.
2. **Budget swaps don't drop the bill much, and repeated prods accumulate cruft.** Two
   causes: the catalog's cheapest option per category is often only marginally cheaper
   (SKÅLSTA 4,995 vs NÄSINGE 5,495), and the bill includes finishes the swaps don't touch.
   Also, several successive "make it cheaper" turns piled up duplicate chairs/plants. Fixes:
   (a) let the budget path DELETE surplus dressing pieces, not only swap; (b) widen the
   priced catalog's low end; (c) the live-bill-total context (shipped) already stops the
   model from *claiming* a false budget — it now iterates against the real number.
- What DOES land cleanly today: the compile beat (one `design_apartment` → whole flat, real
  products, ~EGP 223k under a 250k budget) and keep-the-sofa + live-bill-aware swapping.
