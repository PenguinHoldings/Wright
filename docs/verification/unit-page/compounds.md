# Compounds — research list (2026-10-21)

Core-and-shell compounds in New Cairo, East Cairo, 6th of October and Sheikh Zayed, collected for the
unit pages (docs/goal-unit-page.md §2).

## Method, per source

| Source | How it was read | What we kept |
|---|---|---|
| Nawy search | In the in-app browser, at a person's pace, one page at a time, with the site's own filters: *Not Finished / Core Shell*, apartments, 2–3 bedrooms, delivered or handing over 2026–27, then by area or developer. Nawy listed **969** such apartments; **100** core-and-shell 2–3-bed apartments in Sheikh Zayed, **14** of them delivered or handing over by 2027. | Which compounds and listings to open |
| Nawy listings | Opened in the browser; finish, BUA, bedrooms, delivery read from the page; the floor-plan image viewed on screen | Facts in the tables below; the plan **redrawn by hand** in our `Plan` format (`engine/src/compounds/source.ts`) |
| Developer sites | Read in the browser where they publish facts (Mountain View: 8,750 units on 500 acres at iCity New Cairo; SODIC project pages) | Unit counts, links |

No scripts against Nawy, no sign-ins, no forms. The source plan images are not saved in git or shown in
the app; pages show our drawing and link to the listing, crediting Nawy. Where a plan prints room sizes
the drawing holds them within 10 cm (tested); otherwise it is scaled from its own proportions and the
published area (net rooms 55–90% of BUA, tested).

## In the app — 7 compounds, 13 unit types

| Compound | Developer | Area | Units | Finish | Handover | Unit types (source listing) | Sources |
|---|---|---|---|---|---|---|---|
| Mountain View iCity New Cairo | Mountain View | New Cairo, Fifth Settlement | 8,750 | Core & shell | Phases delivered 2023–2026 | 3-bed 155 m² (printed sizes, [127550](https://www.nawy.com/compound/195-mountain-view-icity-new-cairo/property/127550)) · 2-bed 140 m² ([135726](https://www.nawy.com/compound/195-mountain-view-icity-new-cairo/property/135726)) · 3-bed 140 m² (developer sheet with sizes, [133521](https://www.nawy.com/compound/195-mountain-view-icity-new-cairo/property/133521)) · 3-bed 170 m² ([131566](https://www.nawy.com/compound/195-mountain-view-icity-new-cairo/property/131566)) · 2-bed 120 m² ([115874](https://www.nawy.com/compound/195-mountain-view-icity-new-cairo/property/115874)) | [developer](https://www.mountainviewegypt.com/projects/icity-new-cairo) · [Nawy](https://www.nawy.com/compound/195-mountain-view-icity-new-cairo) |
| MV Park, iCity October | Mountain View | 6th of October | — | Core & shell | 2027 | 3-bed 140 m² ([133926](https://www.nawy.com/compound/1889-mv-park-icity-new-october/property/133926)) | [developer](https://www.mountainviewegypt.com/projects/icity-october) · [Nawy](https://www.nawy.com/compound/1889-mv-park-icity-new-october) |
| Botanica | Palm Hills Developments | 6th of October | — | Core & shell | 2026 | 05-3BR 140 m² (printed sizes, [123576](https://www.nawy.com/compound/67-botanica/property/123576)) | [Nawy](https://www.nawy.com/compound/67-botanica) |
| Aster Residence | Times Developments | New Cairo, Golden Square | — | Core & shell | Delivered; later phases 2026 | 3-bed 180 m² ([77394](https://www.nawy.com/compound/669-aster-residence/property/77394)) · 3-bed 205 m² (printed sizes, [62288](https://www.nawy.com/compound/669-aster-residence/property/62288)) | [Nawy](https://www.nawy.com/compound/669-aster-residence) |
| Azailya, SODIC East | SODIC | East Cairo, New Heliopolis | — | Core & shell | Delivered | 3-bed 158 m² (printed sizes, [124376](https://www.nawy.com/compound/323-azailya/property/124376)) | [developer](https://www.sodic.com/our-developments/sodic-east) · [Nawy](https://www.nawy.com/compound/323-azailya) |
| Promenade New Cairo | Wadi Degla Developments | New Cairo | — | Core & shell | Delivered | Type B 225 m² (developer sheet with sizes, [95381](https://www.nawy.com/compound/828-promenade-new-cairo/property/95381)) · 3-bed 180 m² ([127516](https://www.nawy.com/compound/828-promenade-new-cairo/property/127516)) | [Nawy](https://www.nawy.com/compound/828-promenade-new-cairo) |
| La Colina | Capital Hills Developments | Sheikh Zayed | — | Core & shell | 31 Dec 2027 | 3-bed 194 m² ([123865](https://www.nawy.com/compound/1080-la-colina/property/123865)) | [Nawy](https://www.nawy.com/compound/1080-la-colina) |

## Looked at, not in yet

| Compound | Developer | Area | Finish | Handover | Why not |
|---|---|---|---|---|---|
| Palm Hills New Cairo (Cleo) | Palm Hills Developments | New Cairo | **Fully finished** ([52614](https://www.nawy.com/compound/663-cleo-palm-hills-new-cairo/property/52614-apartment-for-sale-in-cleo-new-cairo)) | 2027–2030 | Not core and shell. None of Palm Hills' 120 core-and-shell 2–3-bed listings on Nawy's first page is in Palm Hills New Cairo (they are Botanica, Village Avenue, Capital Gardens, Village Garden Katameya, Village de la Capitale) |
| La Colina, newer phases | Capital Hills Developments | Sheikh Zayed | Core & shell | 2030 | Handover after 2027 (e.g. [128251](https://www.nawy.com/compound/1080-la-colina/property/128251)) |
| Six West | SODIC | Sheikh Zayed | Core & shell | 2026 | Listing 39386 (2-bed, 233 m²) has no floor plan attached |
| Ivoire West | PRE Group | Sheikh Zayed | Core & shell | 2026–27 | Resale listings 126130, 130129; plans not read yet |
| Belva | Karnak Real Estate | Sheikh Zayed | Core & shell | 2026–27 | The 3-bed listing (94520, 145 m²) has no floor plan; 2-bed listings 117057, 117534, 90220 not opened |
| Terrace | HDP | Sheikh Zayed | Core & shell | 2026–27 | Listing 54077; plan not read yet |
| Karmell | SODIC | New Zayed | Core & shell | — | No listing with a floor plan found |
| VYE | SODIC | New Zayed | Semi finished | Delivered | Not core and shell (listing 132239) |
| ZED West | Ora Developers | Sheikh Zayed | Fully finished | — | Not core and shell |
| Cyra, Sun Capital | Arabia Holding | 6th of October | Core & shell | 2027 | Listings 105659 and 121758 have no floor plan |
| Sun Capital (main) | Arabia Holding | 6th of October | Semi / fully finished | Delivered | Not core and shell |
| V Levels Phase 3 | — | 6th of October | Core & shell | 2027 | Listing 115516 has no floor plan |
| Mountain View Hyde Park | Mountain View | New Cairo | Core & shell | Delivered | Listings 90741, 110578, 95484, 117984, 64394, 104262 have no floor plan |
| Mountain View 1.1 | Mountain View | New Cairo | Core & shell | 2027 | Listing 129465 has no floor plan |
| Acasa | — | New Cairo | Core & shell | Delivered | The plan image is 203×404 px, too small to read |
| Capital Heights 1, Alaire, Aria, Village Avenue, Icon Residence | Various | New Capital / Mostakbal / New Cairo | Core & shell | 2026 or delivered | No floor plan on the listings checked |
| Creek View (Heights, Valleys, Islands) | Mountain View | New Cairo | Core & shell | 2030 | Handover after 2027 |

**Next:** Ivoire West and Terrace are the quickest Sheikh Zayed additions (plans not yet
opened). For Six West, Karmell and Mountain View Hyde Park, ask owners in the residents' groups or the
sales offices for the unit-type sheets.
