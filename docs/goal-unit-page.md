# Goal: the unit page (experiment build)

**What we're testing:** do owners of a real compound unit type raise their hand ("get 3 quotes for my
unit") when shown an honest, fully priced finishing plan for *their exact apartment*?
**The pain we're answering:** not knowing what to decide, fear of being scammed (on price and on
delivery), and having to go from store to store.

**Status (2026-10-22): every box checked; the evidence for each, box by box, is in
`docs/verification/unit-page/README.md`.**

Done means **every box below is checked and backed by evidence**: a test, a screenshot in
`docs/verification/unit-page/`, or a measured number. Work on `app-clean`. Commit as you go, and
**never push or deploy without asking**. No paid API spend.

---

## 1. Flow (phone first: 390×844, also 360 and 430 wide)

- [x] **Landing:** a one-line promise ("The honest plan for finishing your exact apartment", or
      better copy), one real photograph (never AI-generated), and one button: *Find your unit*.
- [x] **Unit picker:** search or browse by area (New Cairo, Sheikh Zayed, 6th of October), then
      compound, then unit type. Each unit type shows its plan, area, bedrooms, delivery finish (core
      and shell) and where the plan came from. The real compounds from §2 are the main list. The two
      mock plans are gone from the picker, or clearly labelled as samples. Adding a compound means
      adding data only, no code change. The drawing tool is not in the main flow.
- [x] **Unit page**, the heart of it:
  - [x] The plan drawing at the top, with every room tappable.
  - [x] A 3-tier budget switch (e.g. Essential / Comfort / Premium) that shows the apartment total,
        EGP per m², and a split by trade (shell work, furniture, lighting, labour).
  - [x] A card per room with its total and a strip of the real product photos.
  - [x] A sticky bottom bar with the total and the main button (*Get 3 quotes for my unit*).
- [x] **Room page:** the **complete decision list** for taking that room from core and shell to done,
      grouped:
  - Shell: floor, skirting, wall finish and paint colour, feature wall, ceiling (gypsum), lighting
    plan, AC, curtains, doors.
  - Furniture: every piece the room type needs.
  - Lighting fixtures.
  - Finishing touches: rug, art, mirror, plants.

  Each decision shows the chosen item: real product photo, name, store, unit price, quantity, line
  total and a link. **Finishes are real products too (owner, 2026-10-21):** the floor tile, the
  skirting (cut from that tile), the paint, the gypsum board, the spots, the AC units, the curtains and
  the doors, each a real product from an Egyptian store. Only labour and installation may be shown as
  a range, labelled with its basis ("market rate, Oct 2026", later "3 contractor quotes"). Progress is
  shown ("22 decisions · all priced").
- [x] **Swap sheet:** 3 or more alternatives for the same decision, all in stock, fitting the room
      (dimensions checked) and suiting the tier. Swapping updates the room, unit and bar totals at
      once (< 100 ms).
- [x] **Room board:** a moodboard of the chosen products' real photos, plus a top-down plan of the
      room to scale with the furniture footprints, and fit warnings ("sofa 230 cm leaves 70 cm
      walkway — tight").
- [x] **Shopping list:** every piece grouped by store, with store subtotals and links, and a separate
      **contractor scope** (the shell work with quantities: m² of floor, wall, ceiling, points of
      light) that a contractor can quote against.
- [x] **Lead, "Get 3 quotes for my unit":** name, phone (Egyptian format), compound, unit type,
      handover month, tier. It saves the lead with a snapshot of the plan and swaps. It shows a clear
      confirmation ("We'll send you 3 quotes within 48 h"). Reviewers can list leads with
      `backend/scripts/leads.py`. It reuses the existing leads route and quota.
- [x] **Share:** a short link to a read-only unit page with the chosen tier and swaps, with an
      OG preview image. The friend view ends with "Is this your unit too?", leading into the flow.
- [x] **Secondary only:** the swipe deck, AI-designed rooms and 3D move off the main path (at most a
      "See it in 3D" link on the room page). No AI-generated image appears anywhere in the main flow.

## 2. Real compounds and unit types

- [x] **Research list:** `docs/verification/unit-page/compounds.md` lists core-and-shell compounds
      in New Cairo, Sheikh Zayed and 6th of October. For each: developer, area, number of units if
      published, delivery finish, handover dates, and source links (developer site, brochure PDF,
      Nawy or another portal). Gathered by scripted fetching or by driving a browser, whichever
      works.
- [x] **At least 5 compounds and at least 12 unit types** are in the data, chosen for core-and-shell
      delivery and handovers in 2025–2027. They include Mountain View iCity and Palm Hills New Cairo if
      their core-and-shell units are confirmed.
- [x] **Each unit type is redrawn in our own `Plan` format** from its published floor plan: rooms,
      doors and windows. Every room dimension printed on the source is matched within ±10 cm, and the
      net room area is 55–90% of the published built-up area. (Corrected 2026-10-21: the published
      figure counts walls, terraces and a share of stairs and lobbies, so ±5% could never hold.) Each unit carries its source URL, the
      date it was retrieved, the developer, the compound and the unit code. It shows the note
      "Approximate — check against your contract plan".
- [x] **We publish our own drawings, never their images.** The source plan images and brochures are
      kept outside git, for reference only. Pages show our redrawn plan and link to the source.
- [x] ** collection:** colect all needed data keep going until you figure it out use computer use if needed or if scraping doesnt work computer use in place of me compiling the public data myself just time saving
      The method used for each source is written in `compounds.md`.
- [x] **Every unit type compiles:** all 3 tiers produce a full bill and room decision list with no
      errors, auto-furnished layouts fit (no overlaps, walkways ≥ 60 cm), and a test runs over every
      real unit.
- [x] **Unit pages are findable:** each compound and unit type has its own URL
      (`/c/<compound>/<unit>`), with a title and description in both languages. A sitemap lists them.

## 3. Arabic (this overrides the "English only" rule; CLAUDE.md and docs/archive/REWORK.md are updated to say so)

- [x] **The whole app works in Arabic and English**, with a language switch. The choice is
      remembered, and the default follows the browser. Shared links open in the sender's language,
      with the switch available.
- [x] **Right-to-left layout is correct in Arabic:** logical CSS properties (start/end), mirrored
      chevrons and sheets, the plan drawings not mirrored, and numbers, prices, dimensions and
      phone numbers kept left to right inside the Arabic text.
- [x] **IBM Plex Sans Arabic** for Arabic text and IBM Plex Sans for Latin, with no fallback-font
      flashes.
- [x] **Natural Egyptian-market Arabic copy**, not literal machine translation: the finishing terms
      people actually use (تشطيب، نص تشطيب، محارة، جبس بورد، سيراميك، بورسلين…). A glossary is in
      `docs/verification/unit-page/arabic-glossary.md`. Store product names stay as the store writes
      them.
- [x] **Prices** can be shown as "EGP 2,440,000" or "٢٬٤٤٠٬٠٠٠ ج.م". Pick one per language, use it
      everywhere, and write the decision in `HANDOFF.md`.
- [x] **A test fails if any UI string exists in one language and not the other.** Screenshots of
      every screen are saved in both languages at 390×844.

## 4. Price truth (the product *is* trust)

- [x] **Shopify variant bug fixed:** keep each variant's price and size, and price a placed item by
      the variant that matches what the room needs (rugs by size), otherwise the dearest available
      variant, never the cheapest by default. Tested with fixtures.
- [x] **Out-of-stock items** are never picked or offered as alternatives. Tested.
- [x] **Every material line is a real product** (store, URL, price, the date it was checked), finishes
      included. Only labour and installation lines may be ranges, each labelled with its basis. A test
      asserts this for every room of every real unit in all 3 tiers. No unmarked estimates anywhere in
      the UI.
- [x] **A bill per room:** floor, wall and ceiling quantities come from that room's own area and
      walls, not the whole apartment. A test checks that the rooms add up to the apartment.
- [x] **The tiers really differ:** furniture changes between tiers where the catalog allows, not just
      finishes. A test checks each tier changes at least half the furniture decisions in the living room.
- [x] **Prices are dated:** the UI says "Prices checked <date>".
- [x] **Link audit:** a script (polite, rate-limited) checks every product URL used by the sample
      units, covering status, title match and price drift. The report is saved in `docs/verification/unit-page/`.
      Broken or mismatched items are fixed or dropped.

## 5. UI quality bar (Airbnb-style)

- [x] White ground, large rounded photo cards (12–16 px), generous spacing, one primary button per
      screen, bottom sheets for detail, a sticky bottom bar, and a clear type scale in IBM Plex Sans
      (repo convention). Mono labels only where they mean something (dimensions).
- [x] Tap targets ≥ 44 px, no horizontal scroll from 360 to 430 px wide, safe areas respected, skeleton
      loading states, no layout shift as images load.
- [x] A screenshot of every screen at 390×844 is saved, and each passes a self-review against Airbnb
      listing and booking patterns (hierarchy, spacing, photo use). Anything that looks generic or
      cluttered is fixed before it's checked off.

## 6. Speed (phone profile: CPU ×4, 4G 9 Mbit/s with 150 ms latency, `e2e/app-walk.mjs --phone`)

- [x] Landing LCP < 2 s. Unit page usable < 3 s from tap. Room page < 1.5 s from tap.
      Judged on the typical run (owner, 2026-10-22): room on a first visit 0.95 s median, 21 of 22 timings
      under 1.5 s; one unexplained outlier walk (3.45 / 5.47 s) stays on record in the evidence.
- [x] Unit page JavaScript < 250 kB gzipped. Product images are responsive WebP served from R2 (or
      the store's CDN), lazy below the fold.

## 7. Measuring the experiment

- [x] Events: `landing_view`, `unit_view` (compound, unit), `tier_change`, `room_open`, `swap`,
      `list_open`, `share`, `share_open`, `lead_submit`, each tagged with compound, unit type and language.
- [x] `backend/scripts/funnel.py` prints the funnel per compound, unit type and language for a date range.

## 8. Gates

- [x] `npm run check` is green, with no dev server running.
- [x] `cd backend && python -m pytest tests -q` is green.
- [x] New tests cover variant pricing, stock, line provenance, room attribution, tier differences,
      every real unit compiling, plan area against the published area, string parity between the
      two languages, the lead with snapshot, and the share round-trip.
- [x] `e2e/app-walk.mjs` is rewritten for the new flow (landing → area → compound → unit → tier → room → swap → list →
      share → friend view → lead), once in English and once in Arabic. It passes in Chromium `--phone` and in WebKit with zero page errors.
      The timings are recorded.
- [x] `HANDOFF.md` is updated: what changed, what moved off the main path, how to add a
      compound and unit type (the redraw steps and the checks), and how to add or fix an Arabic string.

## Out of scope (don't build)

Payments, a contractor portal, group buys, the workshop-orders code (`/api/orders`, `app/app/buy`,
`engine/src/buy.ts`), paid renders, and signing in to any site to collect data. Real contractor
quotes are the owner's job; until they arrive, labour is shown as a labelled market-rate range (materials are always real products).
