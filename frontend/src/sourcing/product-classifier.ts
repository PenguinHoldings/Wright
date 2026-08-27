/**
 * Product classifier (pillar B.2) — map a real scraped product to a 3D PROXY archetype from its
 * title, so "add this product" places a clean, category-matched proxy instantly (no per-product
 * 3D generation) while the real product is bound for the exact price/link. The scraped category
 * is only "furniture"/"tile", far too coarse, so we read the title.
 *
 * Pure and unit-tested. `proxyAssetFor` is the one function that touches the catalog: it resolves
 * an archetype to an actual placeable asset (a kitchen parametric unit, or a representative GLB
 * of the matching category).
 */
import { getAsset, allAssets, type Asset } from '../scene/asset-catalog'

export type Archetype =
  | 'sofa' | 'armchair' | 'dining_chair' | 'office_chair' | 'chair' | 'stool' | 'bench' | 'ottoman'
  | 'bed' | 'wardrobe' | 'nightstand' | 'dresser'
  | 'coffee_table' | 'dining_table' | 'side_table' | 'desk' | 'console' | 'tv_unit' | 'table'
  | 'bookshelf' | 'shelf'
  | 'rug' | 'floor_lamp' | 'lamp' | 'mirror' | 'art' | 'plant'
  | 'cabinet' | 'wall_cabinet' | 'tall_cabinet' | 'island'
  | 'fridge' | 'cooker' | 'dishwasher'
  | 'unknown'

/** Ordered, specific → general. First hit wins. Ambiguous words are handled by order: e.g.
 *  "6-seater dining table" must not read as a sofa (so no bare "seater" rule), and "table lamp"
 *  must beat the generic "table" (so lighting is classified before the table catch-all). */
const RULES: [RegExp, Archetype][] = [
  // Kitchen (most specific cabinet/appliance words first)
  [/\bkitchen island\b|\bisland\b/, 'island'],
  [/\bwall cabinet\b|\bupper cabinet\b|\bwall unit\b/, 'wall_cabinet'],
  [/\btall unit\b|\blarder\b|\bpantry\b/, 'tall_cabinet'],
  [/\bfridge\b|\brefrigerator\b|\bfreezer\b/, 'fridge'],
  [/\bdishwasher\b/, 'dishwasher'],
  [/\bcooker\b|\boven\b|\bstove\b|\bhob\b|\bcooktop\b|\brange\b/, 'cooker'],
  [/\bcabinet\b|\bcupboard\b/, 'cabinet'],

  // Seating (sofa before any chair; "seater" alone is NOT a sofa — dining tables use it too)
  [/\bsectional\b|\bcorner sofa\b|\bsofa\b|\bcouch\b|\bsettee\b/, 'sofa'],
  [/\barmchair\b|\baccent chair\b|\blounge chair\b|\brecliner\b/, 'armchair'],
  [/\bdining chairs?\b/, 'dining_chair'],
  [/\boffice chairs?\b|\bdesk chairs?\b/, 'office_chair'],
  [/\bbar stools?\b|\bcounter stools?\b|\bstools?\b/, 'stool'],
  [/\bottomans?\b|\bpouf(fe)?s?\b|\bfootstools?\b/, 'ottoman'],
  [/\bbenches?\b|\bbench\b/, 'bench'],
  [/\bchairs?\b/, 'chair'],

  // Bedroom
  [/\bbed frame\b|\bheadboard\b|\bking bed\b|\bqueen bed\b|\bbunk\b|\bbed\b|\bmattress\b/, 'bed'],
  [/\bwardrobes?\b|\bcloset\b|\barmoire\b/, 'wardrobe'],
  [/\bnightstand\b|\bbedside\b/, 'nightstand'],
  [/\bdresser\b|\bchest of drawers\b|\bdrawer chest\b/, 'dresser'],

  // Tables & storage (specific tables + console/desk before lighting + the generic table catch)
  [/\bcoffee tables?\b/, 'coffee_table'],
  [/\bdining tables?\b/, 'dining_table'],
  [/\bside tables?\b|\bend tables?\b|\bnesting tables?\b/, 'side_table'],
  [/\bconsole\b|\bsideboard\b|\bbuffet\b/, 'console'],
  [/\btv unit\b|\btv stand\b|\bmedia unit\b/, 'tv_unit'],
  [/\bdesks?\b/, 'desk'],

  // Lighting — MUST come before the generic "table" so "table lamp" reads as a lamp
  [/\bfloor lamps?\b/, 'floor_lamp'],
  [/\btable lamps?\b|\bdesk lamps?\b|\blamps?\b|\bpendant\b|\bchandelier\b/, 'lamp'],

  // Generic table catch-all (after specific tables + lamps)
  [/\btables?\b/, 'table'],

  [/\bbookcases?\b|\bbookshel(f|ves)\b/, 'bookshelf'],
  [/\bshel(f|ves)\b|\bshelving\b/, 'shelf'],

  [/\brugs?\b|\bcarpets?\b/, 'rug'],
  [/\bmirrors?\b/, 'mirror'],
  [/\bwall art\b|\bpaintings?\b|\bcanvas\b|\bart print\b|\bframed\b|\bposters?\b/, 'art'],
  [/\bplanter?s?\b|\bpots?\b/, 'plant'],
]

export function classifyProduct(title: string): Archetype {
  const t = ` ${title.toLowerCase()} `
  for (const [re, arch] of RULES) if (re.test(t)) return arch
  return 'unknown'
}

/** archetype → the placeable proxy: a fixed kitchen key, or a representative GLB category. */
const PROXY: Record<Archetype, { assetKey?: string; category?: string }> = {
  sofa: { category: 'sofa' },
  armchair: { category: 'armchair' },
  dining_chair: { category: 'dining_chair' },
  office_chair: { category: 'chair' },
  chair: { category: 'chair' },
  stool: { category: 'stool' },
  bench: { category: 'stool' },
  ottoman: { category: 'stool' },
  bed: { category: 'bed' },
  wardrobe: { category: 'wardrobe' },
  nightstand: { category: 'nightstand' },
  dresser: { category: 'console' },
  coffee_table: { category: 'table' },
  dining_table: { category: 'dining_table' },
  side_table: { category: 'table' },
  desk: { category: 'desk' },
  console: { category: 'console' },
  tv_unit: { category: 'console' },
  table: { category: 'table' },
  // A closed bookcase reads far better than the open-shelf/steel proxies for "bookcase"
  // products, so route bookshelves at the curated web bookcase directly.
  bookshelf: { assetKey: 'shelf.web_bookcase' },
  shelf: { category: 'shelf' },
  rug: { category: 'rug' },
  // floor_lamps has no other curated proxy (all SAM), and the curated table lamp is the
  // only type-correct lamp — pin both to the clean web pulls so lighting products always
  // get a guaranteed-clean, type-matched proxy. Grounded in the full audit (2026-08-27).
  floor_lamp: { assetKey: 'floor_lamps.web_modern' },
  lamp: { assetKey: 'lamp.web_table' },
  mirror: { category: 'mirror' },
  art: { category: 'art' },
  plant: { category: 'plant' },
  cabinet: { assetKey: 'cabinet.base' },
  wall_cabinet: { assetKey: 'cabinet.wall' },
  tall_cabinet: { assetKey: 'cabinet.tall' },
  island: { assetKey: 'cabinet.island' },
  fridge: { assetKey: 'appliance.fridge' },
  cooker: { assetKey: 'appliance.cooker' },
  dishwasher: { assetKey: 'appliance.dishwasher' },
  unknown: {},
}

/** Resolve an archetype to a real placeable asset, or null when no proxy fits (unknown, or the
 *  catalog has no GLB of that category yet). Chooses by LOOK: a hand-curated GLB is consistently
 *  clean, while SAM-generated ones are hit-or-miss (some are featureless boxes), so we prefer a
 *  curated (`!generated`) asset of the category and only fall back to a generated one when there
 *  is no curated proxy for that category. Grounded in the full visual proxy audit (2026-08-27). */
export function proxyAssetFor(archetype: Archetype): Asset | null {
  const m = PROXY[archetype]
  if (m.assetKey) return getAsset(m.assetKey) ?? null
  if (m.category) {
    const withGlb = allAssets().filter((a) => a.category === m.category && a.glb_url)
    return withGlb.find((a) => !a.generated) ?? withGlb[0]
      ?? allAssets().find((a) => a.category === m.category) ?? null
  }
  return null
}

/** Convenience: classify a product title straight to its proxy asset (or null). */
export function proxyForProduct(title: string): Asset | null {
  return proxyAssetFor(classifyProduct(title))
}
