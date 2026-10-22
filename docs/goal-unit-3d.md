# Goal: the room in 3D, drawn from the plan you priced

**What it is:** on the room page, the plan card gets a second view, *3D*: the same room, the same
pieces at the same places and sizes, in the products, colours and finishes the page has chosen. A
swap changes the 3D at once. The 3D shows only what the receipt prices; what isn't in the plan yet
(kitchens, baths) shows as bare core and shell.

**Why not an AI image:** every line on the page is a real product. A picture that redraws the sofa
contradicts the line under it. The light 3D costs nothing per view (the phone draws it), so the
owner's no-spend rule holds. (Owner, 2026-10-22: "do the light 3d".)

## 1. One source for the plan, the 2D and the 3D

The unit book (`engine/src/unit/book.ts`) and the 3D scene (`engine/src/scene.ts compileScene`) are
both built from the same `resolveDesign(design)`: the same rooms, walls, openings and layout
placements. The 3D for a room is therefore built *from the book*, not beside it:

- **Coordinates:** plan metres, x east, y north. The 2D plan flips y for the screen
  (`Y = room.y + room.h − y`); the 3D maps y north to −z (`toWorld`). North is up in the 2D and away
  from a camera standing south in the 3D, so neither is mirrored. A test projects the 3D top-down
  and checks it against the 2D footprints.
- **Placements:** every footprint on the 2D plan is a layout placement; every furniture item in the
  3D is the same placement (same `at`, `rot`, `elevation`). A test checks one-to-one.
- **Sizes:** a swap can change a piece's size (`sizedFor`: the largest size that fits). Today the 2D
  keeps the default piece's size after a swap; the size goes with the option instead, so the 2D and
  the 3D both redraw it.

## 2. Each decision → what the 3D draws

`engine/src/unit/scene.ts` builds, per room, the scene for the tier's defaults plus **one "look" per
option of every decision**. The page applies the looks of the options chosen (`applyChoices`, pure,
no catalogue in the browser). A swap is a lookup, not a fetch.

| Decision (`kind`) | Look in 3D | Source of the look |
|---|---|---|
| Furniture slot (sofa, bed, wardrobe, dining table, chairs, desk, rug, wall art, pendant, floor lamp, …) | Every placement of the slot (the line's quantity) as the chosen product, sized as ordered | IKEA → IKEA's own 3D model. Otherwise the product's shape recipe in its own colours, or a CC0 scan of a similar piece, labelled *similar shape* |
| Slot with no product that fits | Not drawn (the book leaves it out too) | — |
| `floor` | The room's floor in the tile: colour, gloss or matt, grout lines at the tile's size | Colour measured from the store photo (`unit-looks.json`), checked by eye; gloss/matt and size from the product name |
| `skirting` | A 10 cm strip of the same tile along the walls, broken at doors | Follows the floor (the page already ties them) |
| `walls` | The paint's sheen on the room's walls (matt / silk) | Product name |
| `colour` | The room's wall faces in the Jotun colour | The option's swatch |
| `feature` | One long wall (behind the sofa or bed when that wall is a long side; else the longest solid wall) in the accent colour | The book prices the long side's area |
| `accent` | The feature wall's colour (only when there is one) | Every Jotun colour Shabana sells; swatches measured from Shabana's photos |
| `ceiling` | Plastered slab at 2.90 m · flat gypsum at 2.80 m · a 60 cm drop band at 2.60 m with a warm cove line · two steps with a cove | The option id |
| `spots` | The line's count of fittings, evenly spaced: white downlights, or black spot frames (single or double); lights the room | Line quantity, option id |
| `ac` | The line's count of split-unit indoor heads, 2.35 m up on the longest solid wall away from the door, width by horsepower | Line quantity, `hp` |
| `curtains` | A pair at every window, ceiling to floor, the product's colour; sheer ones let light through | Colour measured from the photo, "sheer"/"net" in the name |
| `door` | The bedroom door leaf in its opening, open against the wall, in the door's colour | Colour measured from the photo |
| `plants` | The line's count of floor plants, at the room's corners by the windows | Line quantity |
| `switches`, `labour` | Not drawn: centimetres across, or not a thing. The list says so | — |
| Rooms not in the book (kitchen, baths, utility, balcony) | Bare: grey plaster walls, concrete floor, no fixtures | The page already says they're left out |
| Styling the book doesn't price (vases, books, throws, cushions, table lamps) | Not drawn. Bedding stays: it's part of how a bed reads | Rule: the 3D shows the receipt |

## 3. The page

- The plan card (*Fit*) gets two tabs: **Plan · 3D**. The 3D's code and models load only when the tab
  is opened. On a phone, nothing about the 3D is in the first load.
- Tap a piece, the floor, a wall or the ceiling in the 3D → that decision's swap sheet opens.
- In the 3D, a small line under it: *Shown: what's on your list. Kitchens and baths aren't in the plan
  yet.* Pieces drawn as a similar shape say so when tapped.
- English and Arabic. The 3D itself is never mirrored in Arabic (as the plans).

## 4. Done means

- [x] `unitRoomScene` + `applyChoices` in the engine, tested: placements and sizes match the book's
      footprints for every unit, tier and furniture option; every decision kind maps as §2; nothing
      unpriced in a booked room; top-down projection matches the 2D.
- [x] The 2D footprints redraw a swapped piece at its own size.
- [x] The light viewer needs no catalogue in the browser (sizes and scales come with the scene).
- [x] Room page: Plan · 3D tabs, swap updates the 3D, tap-to-swap, en + ar, phone first.
- [ ] Speed: opening 3D on a phone profile, measured with `e2e/app-walk.mjs` (not yet). The scene is
      fetched on opening the tab: 32–61 KB of JSON, 40–80 ms to build (dev server).
- [ ] `npm run check` green (yes, 2026-10-22); screenshots (local only) of a reception and a bedroom in 3 tiers.

## 5. Open (owner)

- ~~Accent colour~~ — done (owner OK, 2026-10-22): an *Accent colour* decision in living rooms and
  bedrooms, Bamboo 0274 first. New decision kinds go last in a link (`linkOrder`), so links already
  shared keep their meaning; a test holds it.
- **Models on R2:** IKEA's models are fetched through our free Render API (it sleeps; its cache is
  wiped on restart). Copying the models the unit books use onto R2 makes the 3D fast and reliable.
  It's free storage, but it's an upload. Ask first.
- **Ariika pieces** (about 30% of furniture picks) are shape recipes in the product's colours, not the
  product. The generated meshes from October aren't deployed.
