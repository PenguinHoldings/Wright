/**
 * Expand the authoring sources into the data the engine and app load:
 *   data/looks.json, data/catalog.json, data/plans.json, data/UNBOUND.md
 *
 * Real SKUs are bound from the offline price snapshots in backend/data/prices/:
 *  - furniture from Ariika (upper-mid Egyptian brand), banded into grades by price tercile
 *    within each category, preferring titles that match the look's style keywords;
 *  - Lux tiles from Ceramica Cleopatra, matched by title keywords and price.
 * Anything that can't be bound becomes an explicit `unbound` placeholder with an estimate.
 *
 * Run: npm run data   (deterministic — the committed JSON must equal a fresh build)
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LOOKS_SRC, type FinishSpec, type FurnitureStyle, type LookSrc } from '../src/authoring/looks-src'
import { PLANS_SRC } from '../src/authoring/plans-src'
import { RECIPES } from '../src/recipes'
import { familyForm } from '../src/authoring/ikea-families'
import { COLOUR_HEX, colourTags, colourWords, finishTags, lab, mainColour, mergeTags, metalOf, woodToneOf, wordTags } from '../src/taste/tagger'
import { clamp1, Tags as TagsSchema, type Tags } from '../src/taste/vocabulary'
import { CatalogEntry, GRADES, Look, Plan, SIZED_SLOTS, SLOTS, SURFACES, type Grade, type Slot } from '../src/types'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const pricesDir = resolve(root, 'backend', 'data', 'prices')

interface PriceRow {
  retailer: string
  retailer_sku: string
  title: string
  url: string
  price_egp: number
  unit: string
  brand: string | null
  image: string | null
  raw_category: string | null
  availability?: string | null
  /** The day this row's price was read again, when later than the snapshot (link audit). */
  checked?: string
  variants?: { label: string; price_egp: number | null; available: boolean; size: [number, number] | null }[] | null
}

/**
 * Products a person can buy today: priced, and not marked sold out (unknown stock stays in). The
 * Cleopatra snapshot predates the adapter learning that a tile's own stock flag reads "out" while
 * its First and Second Choice versions sell, so its flag is not trusted.
 */
const UNTRUSTED_STOCK = new Set(['cleopatra_store'])
const rows = (file: string): PriceRow[] =>
  (JSON.parse(readFileSync(resolve(pricesDir, file), 'utf8')) as { rows: PriceRow[] }).rows
    .filter((r) => r.price_egp > 0 && (r.availability !== 'out_of_stock' || UNTRUSTED_STOCK.has(r.retailer)))

/** A product's sizes in stock (a rug sold in four), smallest first; none when it comes in one size. */
const sizesOf = (r: PriceRow) => (r.variants ?? [])
  .filter((v) => v.available && v.size && v.price_egp)
  .map((v) => ({ label: v.label.replace(/\s+/g, ' ').trim(), w: v.size![0], d: v.size![1], price: v.price_egp! }))
  .sort((a, b) => a.w * a.d - b.w * b.d)

const ariika = rows('ariika.json')

/**
 * IKEA Egypt rows that have IKEA's own 3D model and real measurements
 * (backend/sourcing/ikea_models.py). These are preferred for furniture: the viewer shows the
 * actual product at its true size.
 */
type IkeaModel = { model_url: string | null; dims: { w: number; d: number; h: number | null } | null; raw?: Record<string, number>; /** The model's own bounding box (sourcing/ikea_bounds.py): what the room actually shows. */ bounds?: { w: number; d: number; h: number; centre: [number, number]; floor: number } | null }
const ikeaModels = (() => {
  try {
    return (JSON.parse(readFileSync(resolve(pricesDir, 'ikea_eg_models.json'), 'utf8')) as { items: Record<string, IkeaModel> }).items
  } catch { return {} as Record<string, IkeaModel> }
})()
/**
 * The looks were tuned on the products that had a size under the first, narrower reading of IKEA's
 * measurements (plain width / length / depth / diameter and a height). Sizes are now read for more
 * product types; those extra products go to the open pool only, so the shipped looks don't shift.
 */
const LEGACY_HEIGHT = ['height', 'height incl back cshns', 'max height', 'total height', 'height backrest', 'thickness', 'pile thickness']
const legacyFootprint = (raw: Record<string, number> = {}) => {
  const has = (k: string) => k in raw
  return (has('depth') && (has('width') || has('bed width') || has('length'))) || ((has('width') || has('bed width')) && (has('length') || has('bed length'))) || has('diameter')
}
const ikeaAll = rows('ikea_eg.json').filter((r) => { const m = ikeaModels[r.retailer_sku]; return !!m?.model_url && !!m.dims && m.dims.w > 0.1 })
/**
 * Every model's size for the open pool: the MODEL's own bounds where measured — IKEA's published
 * measurements describe the product, and differ from what is drawn for one model in four (width and
 * depth swapped, an arched lamp's reach, a day-bed's length) — else the published size. A model that
 * sits off its origin, or isn't the product as it stands in a room (a rug shown rolled up), is left out.
 */
const ikeaOpenRows = rows('ikea_eg.json').filter((r) => {
  const m = ikeaModels[r.retailer_sku]
  if (!m?.model_url || !(m.bounds || m.dims)) return false
  if (m.bounds && (Math.abs(m.bounds.centre[0]) > 0.06 || Math.abs(m.bounds.centre[1]) > 0.06)) return false
  return !(m.bounds && /\brug\b/i.test(r.title) && m.bounds.h > 0.12)
})
const openDims = new Map(ikeaOpenRows.map((r) => { const m = ikeaModels[r.retailer_sku]!; return [r.retailer_sku, m.bounds ? { w: m.bounds.w, d: m.bounds.d, h: m.bounds.h as number | null } : { ...m.dims! }] }))
const ikea = ikeaAll.filter((r) => {
  const m = ikeaModels[r.retailer_sku]!
  if (!legacyFootprint(m.raw)) return false
  const tall = LEGACY_HEIGHT.some((k) => (m.raw?.[k] ?? 0) > 0) && !!m.dims!.h
  if (!tall) m.dims!.h = null
  // Bed frames often list no height (the headboard's): their width and length are what matter.
  return tall || /bed frame/i.test(r.title)
})
const cleopatra = rows('cleopatra_store.json')
const shabana = (() => { try { return rows('shabana.json') } catch { return [] as PriceRow[] } })()

/**
 * Lux doors → a real interior door (Shabana Stores), matched on colour/material words. Armoured
 * entrance doors are a different product; floor-to-ceiling and lacquered doors stay estimates.
 */
const DOOR_WORDS: [RegExp, string[]][] = [
  [/walnut|dark/i, ['dark brown', 'walnut', 'brown']],
  [/oak/i, ['beige', 'oak', 'natural', 'light']],
  [/grey|greige/i, ['grey', 'gray', 'beige']],
  [/paint|lacquer|white|ivory/i, ['white', 'ivory', 'cream']],
]
function bindDoor(spec: FinishSpec, used: Set<string>): PriceRow | undefined {
  const words = DOOR_WORDS.find(([re]) => re.test(`${spec.name} ${spec.description}`))?.[1] ?? []
  return shabana
    .filter((r) => r.category === 'doors' && r.price_egp > 3000 && !/armou?red/i.test(r.title) && !used.has(r.retailer_sku))
    .map((r) => ({ r, s: score(r.title, words) }))
    .sort((a, b) => b.s - a.s || Math.abs(a.r.price_egp - spec.price) - Math.abs(b.r.price_egp - spec.price) || a.r.retailer_sku.localeCompare(b.r.retailer_sku))[0]?.r
}

/**
 * Lux emulsion walls → real Jotun paint, priced per m²: a can covers ~10 m²/L per coat, and the
 * spec is two coats (the painter's labour is a separate line). Decorative finishes stay estimates.
 */
const PAINT_COVERAGE = 10 / 2
function bindPaint(spec: FinishSpec): { r: PriceRow; litres: number; perM2: number } | undefined {
  const matte = /matt/i.test(spec.name)
  return shabana
    .filter((r) => r.category === 'paint' && /jotun/i.test(r.title) && /fenomastic/i.test(r.title) && r.price_egp > 0)
    .map((r) => ({ r, litres: Number(/(\d+(?:\.\d+)?)\s*(?:liter|litre|l)\b/i.exec(r.title)?.[1] ?? 0) }))
    .filter((x) => x.litres >= 2.5)
    .map((x) => ({ ...x, perM2: Math.round(x.r.price_egp / (x.litres * PAINT_COVERAGE)) }))
    .sort((a, b) => (matte ? score(b.r.title, ['matt']) - score(a.r.title, ['matt']) : score(b.r.title, ['silk']) - score(a.r.title, ['silk'])) || b.litres - a.litres || a.r.retailer_sku.localeCompare(b.r.retailer_sku))[0]
}
const snapshotDate = (JSON.parse(readFileSync(resolve(pricesDir, 'ariika.json'), 'utf8')) as { scraped_at: string }).scraped_at.slice(0, 10)

/** Ariika raw categories per slot. Slots with no match are always unbound. */
const ARIIKA_CATEGORIES: Record<Slot, string[]> = {
  sofa: ['Indoor 3 Seater Sofa', 'Indoor Sofas'],
  lounge_chair: ['Indoor Armchair'],
  armchair: ['Indoor Armchair'],
  coffee_table: ['Coffee Tables'],
  side_table: ['Side Tables'],
  rug: ['Rugs'],
  dining_table: ['Dining Tables'],
  dining_chair: ['Dining Chairs'],
  sideboard: ['Buffets'],
  pendant: ['Pendants', 'Chandeliers', 'Chandliers'],
  wall_art: ['Paintings', 'Mirrors'],
  media_unit: ['Tv Unit'],
  floor_lamp: ['Floor Lamps'],
  bed: ['Beds & Bed Frames'],
  nightstand: ['Nightstands'],
  wardrobe: ['Wardrobes'],
  dresser: ['Dressers'],
  desk: ['Desks'],
  vanity: [],
  bath_mirror: ['Mirrors', 'Mirror'],
  console: ['Consoles'],
}

/** IKEA raw categories per slot (the snapshot's search queries). */
const IKEA_CATEGORIES: Partial<Record<Slot, string[]>> = {
  sofa: ['sofa'], lounge_chair: ['armchair'], armchair: ['armchair'], coffee_table: ['coffee table'],
  side_table: ['side table'], nightstand: ['side table'], rug: ['rug'], dining_table: ['dining table'], dining_chair: ['dining chair'],
  sideboard: ['sideboard'], pendant: ['pendant lamp'], media_unit: ['tv bench'], floor_lamp: ['floor lamp'],
  wardrobe: ['wardrobe'], desk: ['desk'],
  // IKEA sells frames without mattresses: the scene makes the bed on them (decor 'bedding').
  bed: ['bed frame'],
  // bath_mirror: IKEA's mirror glass renders black without scene reflections — revisit with mirrors.
}

/**
 * IKEA category searches return near-misses (glass-door cabinets under "sideboard", outdoor
 * stools under "side table"). A row must name the right product type for its slot.
 */
const IKEA_TYPE: Partial<Record<Slot, RegExp>> = {
  sofa: /\b[34]-seat sofa\b/i,
  lounge_chair: /armchair|wing chair|easy chair/i,
  armchair: /armchair|wing chair|easy chair/i,
  coffee_table: /coffee table/i,
  side_table: /(?<!bed)side table/i,
  nightstand: /bedside table/i,
  rug: /\brug\b/i,
  dining_table: /\btable\b/i,
  dining_chair: /\bchair\b/i,
  sideboard: /sideboard|buffet|storage combination/i,
  pendant: /pendant lamp/i,
  media_unit: /tv bench|tv storage|tv unit/i,
  floor_lamp: /floor lamp/i,
  bed: /bed frame/i,
  wardrobe: /wardrobe/i,
  desk: /\bdesk\b/i,
  bath_mirror: /\bmirror\b/i,
}
const IKEA_EXCLUDE = /outdoor|in\/outdoor|children|kids|junior|baby|toddler|bunk|loft bed|day-bed|bar stool|bar table|gaming|cabinet|\bstool\b|armchair cover|cover for/i
const IKEA_SLOT_EXCLUDE: Partial<Record<Slot, RegExp>> = { dining_chair: /armchair|swivel|office/i, bath_mirror: /cabinet/i }

/**
 * The tightest footprint each slot must fit, across every layout of every plan. A real product
 * has one real size, so IKEA options are only offered where they fit everywhere they may go.
 */
const TIGHTEST = (() => {
  const t = new Map<Slot, { w: number; d: number }>()
  for (const plan of PLANS_SRC) {
    for (const variants of Object.values(plan.layouts) as { placements: { slot: Slot; envelope: { w: number; d: number } }[] }[][]) {
      for (const v of variants) {
        for (const p of v.placements) {
          const cur = t.get(p.slot)
          t.set(p.slot, cur ? { w: Math.min(cur.w, p.envelope.w), d: Math.min(cur.d, p.envelope.d) } : { ...p.envelope })
        }
      }
    }
  }
  return t
})()
const fitsEverywhere = (slot: Slot, sku: string) => {
  const dims = ikeaModels[sku]?.dims
  if (dims?.h && dims.h > (MAX_HEIGHT[slot] ?? Infinity)) return false
  if (dims && dims.w < (MIN_WIDTH[slot] ?? 0)) return false
  const env = TIGHTEST.get(slot)
  if (!dims || !env || SIZED_SLOTS.includes(slot)) return !!dims
  const wallMounted = slot === 'wall_art' || slot === 'bath_mirror'
  return dims.w <= env.w + 1e-6 && (wallMounted || dims.d <= env.d + 1e-6)
}

/**
 * Colour is what you see first in 3D, so it decides IKEA picks. IKEA URLs end with the
 * colourway ("…-vissle-dark-grey-…"); each look accepts a set of colour words and rejects the
 * rest (`colourWords` matches two-word colours before single words: "dark-grey" is not "grey").
 */
const LOOK_COLOURS: Record<string, string[]> = {
  'sand-linen': ['beige', 'off-white', 'white', 'cream', 'natural', 'oak', 'birch', 'ash', 'grey-beige', 'light-brown', 'olive', 'light-grey'],
  'quiet-luxury': ['beige', 'grey-beige', 'dark-brown', 'brown', 'walnut', 'dark-green', 'off-white', 'cream', 'brass', 'oak', 'natural'],
  'neo-classic': ['white', 'off-white', 'beige', 'cream', 'dark-blue', 'gold', 'brass', 'walnut', 'grey-beige', 'light-grey', 'oak'],
  boho: ['natural', 'rattan', 'bamboo', 'off-white', 'white', 'beige', 'light-brown', 'brown', 'oak', 'terracotta', 'olive', 'green', 'cream'],
}
const colourScore = (look: string, r: PriceRow) => {
  const ok = LOOK_COLOURS[look] ?? []
  // A wrong colour must outweigh any keyword match: you see colour before anything else.
  return colourWords(r.url).reduce((s, c) => s + (ok.includes(c) ? 4 : -40), 0)
}

/** …and big enough: no single beds in a master bedroom, no 1.2 m rugs under a sofa. */
const MIN_WIDTH: Partial<Record<Slot, number>> = {
  bed: 1.55, sofa: 1.9, rug: 1.6, wardrobe: 1.0, dining_table: 1.2, sideboard: 1.0, media_unit: 1.2, desk: 0.9,
}

/** Real products must also be the right height for the slot (no 2 m "sideboards"). */
const MAX_HEIGHT: Partial<Record<Slot, number>> = {
  sideboard: 1.0, media_unit: 0.75, side_table: 0.7, nightstand: 0.75, coffee_table: 0.55, console: 1.0,
  desk: 0.8, dining_table: 0.8, sofa: 1.0, lounge_chair: 1.15, armchair: 1.15,
}

/** Titles that disqualify a row for a slot (sets, sofa beds, kids' items …). */
const EXCLUDE: Partial<Record<Slot, RegExp>> = {
  sofa: /\+|sofa bed|kids|corner|l-shape|u-shape/i,
  lounge_chair: /\+|kids|nursing|footstool|loveseat|pouf/i,
  armchair: /\+|kids|nursing|footstool|loveseat|pouf/i,
  bed: /kids|crib|sofa bed|mattress|trundle|four-poster|slatted bed base/i,
  rug: /kids|little|baby/i,
}

/** Signature keywords: a look is penalised for picking another look's signature pieces. */
const SIGNATURE: Record<string, string[]> = {
  boho: ['rattan', 'bamboo', 'cane', 'jute', 'woven', 'wicker', 'macrame', 'seagrass', 'kilim', 'raffia', 'rope', 'bali'],
  'neo-classic': ['classic', 'tufted', 'chester', 'crystal', 'gold', 'baroque', 'louis', 'royal', 'carved', 'wing'],
  'quiet-luxury': ['marble', 'boucle', 'bouclé', 'fluted', 'leather', 'travertine', 'sculpt'],
}

/** Minimum price for this segment (drops kids' rugs, tiny mirrors …). */
const MIN_PRICE: Partial<Record<Slot, number>> = { rug: 2500, wall_art: 3000, bath_mirror: 1500, pendant: 2500 }

/** Estimates (EGP) for slots with no real pool, per grade. */
const FALLBACK: Record<Grade, number> = { lux: 1, super_lux: 1.8, ultra_super_lux: 3.2 }
const SLOT_BASE_ESTIMATE: Record<Slot, number> = {
  sofa: 45000, lounge_chair: 14000, armchair: 14000, coffee_table: 12000, side_table: 6000, rug: 9000,
  dining_table: 30000, dining_chair: 8000, sideboard: 25000, pendant: 8000, wall_art: 9000,
  media_unit: 15000, floor_lamp: 8000, bed: 22000, nightstand: 7000, wardrobe: 45000, dresser: 18000,
  desk: 9000, vanity: 16000, bath_mirror: 4000, console: 12000,
}

const hash = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** "GLOSTAD 3-seat sofa" → "Glostad 3-seat sofa". */
const titleCase = (t: string) =>
  t.replace(/(?<!\p{L})\p{Lu}{2,}(?!\p{L})/gu, (w) => (/^(TV|LED|USB)$/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).replace(/\s+/g, ' ').trim()

const round = (n: number, to = 50) => Math.round(n / to) * to

/**
 * Calibration of unbound finish estimates so a whole-apartment fit-out lands inside the published
 * 2026 Egyptian turnkey ranges per m² (Lux ≈ 6k, Super Lux ≈ 8–11k, Ultra Super Lux ≈ 12–20k+;
 * Art Build, Kaya, Royal Home price guides — see docs/archive/LOOKS.md sources). Bound SKUs keep real prices.
 */
const ESTIMATE_CALIBRATION: Record<Grade, number> = { lux: 1, super_lux: 0.75, ultra_super_lux: 0.6 }

function bands(pool: PriceRow[]): Record<Grade, PriceRow[]> {
  const sorted = [...pool].sort((a, b) => a.price_egp - b.price_egp || a.retailer_sku.localeCompare(b.retailer_sku))
  const n = sorted.length
  const a = Math.round(n / 3)
  const b = Math.round((2 * n) / 3)
  return { lux: sorted.slice(0, a), super_lux: sorted.slice(a, b), ultra_super_lux: sorted.slice(b) }
}

const score = (title: string, keywords: string[]) => {
  const t = title.toLowerCase()
  return keywords.reduce((s, k) => s + (t.includes(k.toLowerCase()) ? 1 : 0), 0)
}

function defaults(recipe: keyof typeof RECIPES): Record<string, number> {
  return Object.fromEntries(RECIPES[recipe].parameters.map((p) => [p.id, p.default]))
}

function dimsFor(style: FurnitureStyle) {
  const params = { ...defaults(style.recipe), ...style.params }
  return { params, dims: { w: params.width!, d: params.depth!, h: params.height! } }
}

/** Untextured stone-like finishes get the procedural veined marble (light or dark by colour). */
const VEINED = /marble|calacatta|veined|book-matched|onix|statuario|sintered|quartz|stone slab/i
function withVeins(spec: FinishSpec, surface: string): FinishSpec['material'] {
  const m = spec.material
  // Painted/plastered walls keep their own finish even when the description mentions a stone feature.
  if (surface === 'walls' || m.texture || !VEINED.test(`${spec.name} ${spec.description}`) || (m.metalness ?? 0) > 0.3) return m
  const n = parseInt(m.color.slice(1), 16)
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
  return { ...m, texture: lum < 0.45 ? 'dark-marble' : 'veined-marble', tile: 1.6 }
}

const eligibleFor = (slot: Slot, r: PriceRow) => r.price_egp >= (MIN_PRICE[slot] ?? 0) && !EXCLUDE[slot]?.test(r.title)

/** IKEA products that are the right type for a slot and fit everywhere it may go (any colour). */
const ikeaFor = (slot: Slot) => ikea.filter((r) => (IKEA_CATEGORIES[slot] ?? []).includes(r.raw_category ?? '') && eligibleFor(slot, r)
  && !!IKEA_TYPE[slot]?.test(r.title) && !IKEA_EXCLUDE.test(`${r.title} ${r.url}`) && !IKEA_SLOT_EXCLUDE[slot]?.test(r.title)
  && fitsEverywhere(slot, r.retailer_sku))

// ─── Taste tags (docs/archive/taste-design.md §4) ──────────────────────────────────

/**
 * A procedural piece as shown: its main colour, and wood / metal where its slots use the look's
 * wood or metal. Authored — these are the colours we chose for it.
 */
function recipeTags(model: { recipe: string; params: Record<string, number>; colors: Record<string, string> }, palette: LookSrc['palette']): Tags {
  const hexes = Object.values(model.colors).map((c) => c.toLowerCase())
  const role = (r: string) => palette.find((p) => p.role === r)?.hex.toLowerCase()
  const wood = role('wood')
  const metal = role('metal')
  const t: Tags = { ...colourTags(mainColour(model) ?? hexes[0]!, 'authored') }
  const woodShare = wood ? hexes.filter((h) => h === wood).length / hexes.length : 0
  t.wood_tone = { v: woodShare > 0 ? woodToneOf(wood!) : 'none', src: 'authored' }
  t.wood_presence = { v: woodShare > 0 ? Math.round((0.2 + 0.8 * woodShare) * 100) / 100 : -0.4, src: 'authored' }
  if (metal && hexes.includes(metal)) t.metal = { v: metalOf(metal), src: 'authored' }
  // Sofas and chairs: the corner radius reads as rectilinear ↔ curved.
  if (model.params.round !== undefined) t.line = { v: clamp1(Math.round(((model.params.round - 0.06) / 0.05) * 100) / 100), src: 'authored' }
  if (model.recipe === 'round_table') t.line = { v: 0.8, src: 'authored' }
  return t
}

// ─── Generated models: a product as it really is ───────────────────────────

interface Generated { colours?: string[]; shares?: number[] }
/** The products that have a generated model, with the colours measured from it (scripts/mesh/colours.py). */
const generated = (() => {
  try { return JSON.parse(readFileSync(resolve(root, 'data', 'generated.json'), 'utf8')) as Record<string, Generated> } catch { return {} as Record<string, Generated> }
})()

/** A wood colour: warm, brown to honey, neither grey nor vivid. */
const woody = (hex: string) => { const c = lab(hex); const chroma = Math.hypot(c.a, c.b); return c.L > 16 && c.L < 84 && c.a > 1 && c.b > 9 && chroma > 13 && chroma < 52 }
const UPHOLSTERED: readonly Slot[] = ['sofa', 'armchair', 'lounge_chair', 'bed', 'dining_chair', 'floor_lamp', 'pendant']

/** The second colour of a model, when it is enough of the piece to matter (legs, a frame, a top). */
const second = (g: Generated) => ((g.shares?.[1] ?? 0) >= 0.1 ? g.colours?.[1] : undefined)

/** The wood of a generated model: its main colour for case goods and tables; a frame or legs for upholstery. */
function woodOf(g: Generated, slot: Slot): { hex: string; share: number } | null {
  const main = g.colours![0]!, other = second(g)
  if (!UPHOLSTERED.includes(slot) && woody(main)) return { hex: main, share: g.shares?.[0] ?? 1 }
  if (other && woody(other)) return { hex: other, share: g.shares![1]! }
  return null
}

/** Taste tags of a product with a generated model: colour and wood from the model, form and material from its name. */
function generatedTags(g: Generated, slot: Slot, title: string): Tags {
  const t: Tags = { ...wordTags(title), ...colourTags(g.colours![0]!, 'vision') }
  const wood = woodOf(g, slot)
  t.wood_tone = { v: wood ? woodToneOf(wood.hex) : 'none', src: 'vision' }
  t.wood_presence = { v: wood ? Math.round((0.2 + 0.8 * wood.share) * 100) / 100 : -0.4, src: 'vision' }
  return t
}

/**
 * The entry's recipe colours (what shows while the model loads, and what the bill and scorecard read)
 * in the product's own colours: the look's wood and metal parts take the model's second colour when
 * it has one, everything else its main colour.
 */
function realColours(colors: Record<string, string>, g: Generated, palette: LookSrc['palette']): Record<string, string> {
  const main = g.colours![0]!, other = second(g) ?? main
  const frame = new Set(palette.filter((p) => p.role === 'wood' || p.role === 'metal').map((p) => p.hex.toLowerCase()))
  return Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, k === 'linen' || k === 'panel' ? v : frame.has(v.toLowerCase()) ? other : main]))
}

/** An IKEA product: colour from its colourway, materials from its words, form from its family. */
function ikeaTags(r: PriceRow, shown?: Tags): Tags {
  const slug = (r.url ?? '').toLowerCase().replace(/\/$/, '').split('/').pop() ?? ''
  const words = colourWords(r.url)
  const t = wordTags(`${r.title} ${slug.replace(/-/g, ' ')}`)
  const main = words.find((w) => !['glass', 'bright'].includes(w)) ?? words[0]
  // Materials that name a colour but aren't look colourway words (so look picks stay unchanged).
  const materialHex = /acacia/.test(slug) ? '#9a6b43' : /transparent/.test(slug) ? COLOUR_HEX.glass : undefined
  const hex = main ? COLOUR_HEX[main] : materialHex
  if (hex) Object.assign(t, colourTags(hex, 'parsed'))
  else if (shown) {
    // No colour in the name: fall back to the colours it is shown in, as a weak tag.
    for (const dim of ['lightness', 'temperature', 'saturation', 'neutral', 'accent'] as const) if (shown[dim]) t[dim] = { ...shown[dim], src: 'parsed' }
  } else Object.assign(t, colourTags(COLOUR_HEX.white!, 'parsed'))
  if (/acacia/.test(slug) && !t.wood_tone) t.wood_tone = { v: 'mid', src: 'parsed' }
  const wood = words.find((w) => ['oak', 'walnut', 'birch', 'ash', 'bamboo', 'natural', 'light-brown', 'dark-brown'].includes(w))
  if (wood && !t.wood_tone) t.wood_tone = { v: woodToneOf(COLOUR_HEX[wood]!), src: 'parsed' }
  if (wood) t.wood_presence ??= { v: 0.6, src: 'parsed' }
  t.wood_tone ??= { v: 'none', src: 'parsed' }
  const fam = familyForm(r.title)
  if (fam) {
    const [line, weight, ornament, formality] = fam.form
    Object.assign(t, mergeTags(t, {
      line: { v: line, src: 'hand' }, weight: { v: weight, src: 'hand' },
      ornament: { v: ornament, src: 'hand' }, formality: { v: formality, src: 'hand' },
    }))
  }
  return t
}

// ─── Build ─────────────────────────────────────────────────────────────────

const catalog: CatalogEntry[] = []
const tags: Record<string, Tags> = {}
const looks: Look[] = []
const usedFurniture = new Map<string, Set<string>>() // slot → skus already used by an earlier look

for (const src of LOOKS_SRC) {
  const ownKeywords = new Set(src.furniture.sofa[0]!.keywords.map((k) => k.toLowerCase()))
  const avoid = Object.entries(SIGNATURE).filter(([id]) => id !== src.id).flatMap(([, ks]) => ks).filter((k) => !ownKeywords.has(k))
  const lookFinishes = {} as Look['finishes']
  const lookFurniture = {} as Look['furniture']

  for (const surface of SURFACES) {
    lookFinishes[surface] = { lux: [], super_lux: [], ultra_super_lux: [] }
    const usedTiles = new Set<string>()
    for (const grade of GRADES) {
      src.finishes[surface][grade].forEach((spec: FinishSpec, i: number) => {
        const id = `${src.id}.${surface}.${grade}.${i + 1}`
        let entry: CatalogEntry = {
          id, kind: 'finish', category: surface, name: spec.name, description: spec.description,
          brand: null, retailer: null, url: null, image: null, price_egp: round(spec.price * ESTIMATE_CALIBRATION[grade], 10), unit: spec.unit, grade,
          unbound: true, source: null, dims: null, model: null, material: withVeins(spec, surface),
        }
        if (spec.bindTile && grade === 'lux') {
          const candidates = cleopatra
            .filter((r) => r.unit === 'm2' && r.price_egp >= 250 && r.price_egp <= 1500 && !usedTiles.has(r.retailer_sku))
            .map((r) => ({ r, s: score(r.title, spec.bindTile!) }))
            .filter((c) => c.s > 0)
            .sort((a, b) => b.s - a.s || Math.abs(a.r.price_egp - spec.price) - Math.abs(b.r.price_egp - spec.price) || a.r.retailer_sku.localeCompare(b.r.retailer_sku))
          const hit = candidates[0]?.r
          if (hit) {
            usedTiles.add(hit.retailer_sku)
            entry = {
              ...entry,
              description: `${hit.title} by Ceramica Cleopatra — ${spec.description}`,
              brand: 'Ceramica Cleopatra', retailer: 'Ceramica Cleopatra', url: hit.url, image: hit.image,
              price_egp: hit.price_egp, unbound: false, source: { retailer: hit.retailer, sku: hit.retailer_sku },
            }
          }
        }
        if (surface === 'doors' && grade === 'lux') {
          const hit = bindDoor(spec, usedTiles)
          if (hit) {
            usedTiles.add(hit.retailer_sku)
            const brand = /barry wood/i.test(hit.title) ? 'Barry Wood' : null
            entry = {
              ...entry,
              description: `${hit.title} — ${spec.description}`,
              brand, retailer: 'Shabana Stores', url: hit.url, image: hit.image,
              price_egp: hit.price_egp, unbound: false, source: { retailer: hit.retailer, sku: hit.retailer_sku },
            }
          }
        }
        if (surface === 'walls' && grade === 'lux' && /emulsion/i.test(spec.name)) {
          const hit = bindPaint(spec)
          if (hit) {
            entry = {
              ...entry,
              description: `${hit.r.title} (${hit.litres} L at EGP ${Math.round(hit.r.price_egp).toLocaleString('en')}, about EGP ${hit.perM2}/m² for two coats) — ${spec.description}`,
              brand: 'Jotun', retailer: 'Shabana Stores', url: hit.r.url, image: hit.r.image,
              price_egp: hit.perM2, unbound: false, source: { retailer: hit.r.retailer, sku: hit.r.retailer_sku },
            }
          }
        }
        catalog.push(CatalogEntry.parse(entry))
        tags[id] = finishTags(surface, entry.name, entry.description, entry.material!, spec.tags)
        lookFinishes[surface][grade].push(id)
      })
    }
  }

  for (const slot of SLOTS) {
    lookFurniture[slot] = { lux: [], super_lux: [], ultra_super_lux: [] }
    const eligible = (r: PriceRow) => eligibleFor(slot, r)
    // Only on-palette products: a wrong colour in 3D is worse than a recipe in the look's colours.
    const ikeaPool = ikeaFor(slot).filter((r) => colourScore(src.id, r) >= 0)
    // IKEA (real 3D) when it has enough choice for three grades; otherwise Ariika.
    const fromIkea = ikeaPool.length >= 6
    const pool = fromIkea ? ikeaPool : ariika.filter((r) => ARIIKA_CATEGORIES[slot].includes(r.raw_category ?? '') && eligible(r))
    const byGrade = bands(pool)
    const used = usedFurniture.get(slot) ?? new Set<string>()
    usedFurniture.set(slot, used)
    const styles = src.furniture[slot]

    for (const grade of GRADES) {
      const taken = new Set<string>()
      styles.forEach((style, i) => {
        const id = `${src.id}.${slot}.${grade}.${i + 1}`
        const { params, dims } = dimsFor(style)
        const band = byGrade[grade]
        const pick = band
          .filter((r) => !taken.has(r.retailer_sku))
          .map((r) => ({
            r,
            s: score(`${r.title} ${r.url}`, style.keywords) * 10 - score(`${r.title} ${r.url}`, avoid) * 12 + (fromIkea ? colourScore(src.id, r) : 0)
              - (used.has(r.retailer_sku) ? 5 : 0) + (hash(src.id + slot + i + r.retailer_sku) % 97) / 100,
          }))
          .sort((a, b) => b.s - a.s || a.r.retailer_sku.localeCompare(b.r.retailer_sku))[0]?.r

        const model = { recipe: style.recipe, params, colors: style.colors }
        let entry: CatalogEntry
        if (pick) {
          taken.add(pick.retailer_sku)
          used.add(pick.retailer_sku)
          const real = fromIkea ? ikeaModels[pick.retailer_sku]!.dims! : null
          entry = fromIkea ? {
            id, kind: 'furniture', category: slot, name: titleCase(pick.title),
            description: `${titleCase(pick.title)} by IKEA — shown as the real product, at its real size.`,
            brand: 'IKEA', retailer: 'IKEA', url: pick.url, image: pick.image, price_egp: pick.price_egp,
            unit: 'piece', grade, unbound: false, source: { retailer: 'ikea_eg', sku: pick.retailer_sku },
            dims: { w: real.w, d: real.d, h: real.h ?? dims.h }, model, asset: { kind: 'ikea', id: pick.retailer_sku }, material: null,
          } : {
            id, kind: 'furniture', category: slot, name: pick.title,
            description: `${pick.title} by Ariika. Shown in the look's colours.`,
            brand: 'Ariika', retailer: 'Ariika', url: pick.url, image: pick.image, price_egp: pick.price_egp,
            unit: 'piece', grade, unbound: false, source: { retailer: 'ariika', sku: pick.retailer_sku },
            dims: slot === 'rug' && sizesOf(pick).length ? { ...dims, w: sizesOf(pick).at(-1)!.w, d: sizesOf(pick).at(-1)!.d } : dims,
            model, asset: null, material: null,
            ...(sizesOf(pick).length > 1 ? { sizes: sizesOf(pick) } : {}),
          }
        } else {
          const bandPrices = band.map((r) => r.price_egp).sort((a, b) => a - b)
          const median = bandPrices[Math.floor(bandPrices.length / 2)]
          const estimate = median ? median * (i === 0 ? 1 : 1.25) : SLOT_BASE_ESTIMATE[slot] * FALLBACK[grade] * (i === 0 ? 1 : 1.15)
          entry = {
            id, kind: 'furniture', category: slot, name: style.name,
            description: 'Placeholder — price is an estimate until a real product is sourced.',
            brand: null, retailer: null, url: null, image: null, price_egp: round(estimate),
            unit: 'piece', grade, unbound: true, source: null, dims, model, asset: null, material: null,
          }
        }
        catalog.push(CatalogEntry.parse(entry))
        tags[id] = pick && fromIkea ? ikeaTags(pick, recipeTags(model, src.palette)) : mergeTags(recipeTags(model, src.palette), wordTags(pick ? `${style.name} ${pick.title}` : style.name))
        lookFurniture[slot][grade].push(id)
      })
    }
  }

  looks.push(Look.parse({
    id: src.id, name: src.name, subtitle: src.subtitle, story: src.story, audience: src.audience,
    palette: src.palette, finishes: lookFinishes, furniture: lookFurniture,
    rules: src.rules, references: [], render_style: src.render_style,
  }))
}

const plans = PLANS_SRC.map((p) => Plan.parse(p))

// ─── The shared taste pool: the catalog + every other fitting IKEA product ─

/**
 * Every IKEA product with a model that fits a slot, in any colour, joins the pool (the style
 * compiler picks by taste, not by look). Grades are price terciles within the slot, as for looks.
 * The recipe is the fallback while the model loads, in the product's own colour.
 */
const extra: CatalogEntry[] = []
for (const slot of SLOTS) {
  const pool = ikeaFor(slot)
  if (!pool.length) continue
  const inCatalog = new Set(catalog.filter((e) => e.category === slot && e.source?.retailer === 'ikea_eg').map((e) => e.source!.sku))
  const byGrade = bands(pool)
  const archetype = LOOKS_SRC[0]!.furniture[slot][0]!
  const { params } = dimsFor(archetype)
  for (const grade of GRADES) {
    for (const r of byGrade[grade]) {
      if (inCatalog.has(r.retailer_sku)) continue
      const id = `ikea.${slot}.${r.retailer_sku}`
      const real = ikeaModels[r.retailer_sku]!.dims!
      const hex = COLOUR_HEX[colourWords(r.url).find((w) => !['glass', 'bright'].includes(w)) ?? 'natural']!
      const colors = Object.fromEntries(Object.entries(archetype.colors).map(([k, v]) => [k, ['linen', 'panel'].includes(k) ? v : hex]))
      extra.push(CatalogEntry.parse({
        id, kind: 'furniture', category: slot, name: titleCase(r.title),
        description: `${titleCase(r.title)} by IKEA — shown as the real product, at its real size.`,
        brand: 'IKEA', retailer: 'IKEA', url: r.url, image: r.image, price_egp: r.price_egp,
        unit: 'piece', grade, unbound: false, source: { retailer: 'ikea_eg', sku: r.retailer_sku },
        dims: { w: real.w, d: real.d, h: real.h ?? params.height! }, model: { recipe: archetype.recipe, params, colors },
        asset: { kind: 'ikea', id: r.retailer_sku }, material: null,
      }))
      tags[id] = ikeaTags(r)
    }
  }
}
// ─── The open pool: every sized IKEA model of the right type, for the designer ─

/**
 * The designer (docs/archive/designer-agent.md) places each piece in one real room and the arranger checks
 * that it fits there — so it can choose from every IKEA product with a 3D model and a size, not only
 * those that fit every layout of every plan: two-seat sofas, long tables, lamps, any colour. These
 * live beside the catalog (data/open.json), out of the looks and the style compiler.
 */
// Bookcases, shelving units and tall cabinets are the designer's "sideboard" too (storage against a
// wall — a record wall, a library, a display cabinet): there is no slot of their own, and the
// designer already asks for them under this one.
const SHELVING = ['bookcase', 'shelving unit']
const OPEN_TYPE: Partial<Record<Slot, RegExp>> = { ...IKEA_TYPE, sofa: /\bsofa\b/i, lounge_chair: /armchair|wing chair|easy chair|rocking-chair|chaise/i, console: /console table/i,
  sideboard: new RegExp(`${IKEA_TYPE.sideboard!.source}|bookcase|shelving unit|shelf unit|cabinet`, 'i') }
const OPEN_CATEGORIES: Partial<Record<Slot, string[]>> = { ...IKEA_CATEGORIES, console: ['side table', 'sideboard', 'desk'], sideboard: ['sideboard', ...SHELVING] }
const OPEN_EXCLUDE = /and \d+ chairs?|table and|with \d+ chairs?|\+|\bcover\b|\bslipcover\b/i
// Not furniture on its own: doors, extensions and inserts sold in the same categories; wall shelves.
const SHELVING_EXCLUDE = /\bdoors?\b|extension|insert|plinth|\bwall\b|kids|children|trolley|\bbox\b|drawer front|clothes|shoe/i
const OPEN_MAX_HEIGHT: Partial<Record<Slot, number>> = { ...MAX_HEIGHT, sideboard: 2.45 }
const open: CatalogEntry[] = []
const known = new Set([...catalog, ...extra].map((e) => e.id))
for (const slot of SLOTS) {
  const type = OPEN_TYPE[slot]
  if (!type) continue
  const pool = ikeaOpenRows.filter((r) => (OPEN_CATEGORIES[slot] ?? []).includes(r.raw_category ?? '') && type.test(r.title) && eligibleFor(slot, r)
    && !IKEA_EXCLUDE.test(`${r.title} ${r.url}`) && !IKEA_SLOT_EXCLUDE[slot]?.test(r.title) && !OPEN_EXCLUDE.test(r.title)
    && (openDims.get(r.retailer_sku)!.h ?? 0) <= ((SHELVING.includes(r.raw_category ?? '') ? OPEN_MAX_HEIGHT : MAX_HEIGHT)[slot] ?? Infinity)
    && (!SHELVING.includes(r.raw_category ?? '') || (!SHELVING_EXCLUDE.test(r.title) && (openDims.get(r.retailer_sku)!.h ?? 0) >= 0.6 && openDims.get(r.retailer_sku)!.w >= 0.4 && openDims.get(r.retailer_sku)!.d >= 0.2 && openDims.get(r.retailer_sku)!.d <= 0.7)))
  if (!pool.length) continue
  const byGrade = bands(pool)
  const archetype = LOOKS_SRC[0]!.furniture[slot][0]!
  const { params } = dimsFor(archetype)
  for (const grade of GRADES) {
    for (const r of byGrade[grade]) {
      const id = `ikea.${slot}.${r.retailer_sku}`
      if (known.has(id)) continue
      known.add(id)
      const real = openDims.get(r.retailer_sku)!
      const hex = COLOUR_HEX[colourWords(r.url).find((w) => !['glass', 'bright'].includes(w)) ?? 'natural']!
      const colors = Object.fromEntries(Object.entries(archetype.colors).map(([k, v]) => [k, ['linen', 'panel'].includes(k) ? v : hex]))
      // The colourway is in IKEA's URL ("…-sofa-gunnared-dark-green-…"): searchable words for the designer.
      const colourway = (r.url ?? '').replace(/\/$/, '').split('/').pop()!.replace(/-\d{8}$/, '').replace(/-/g, ' ')
      open.push(CatalogEntry.parse({
        id, kind: 'furniture', category: slot, name: titleCase(r.title),
        description: `${titleCase(r.title)} by IKEA (${colourway}) — shown as the real product, at its real size.`,
        brand: 'IKEA', retailer: 'IKEA', url: r.url, image: r.image, price_egp: r.price_egp,
        unit: 'piece', grade, unbound: false, source: { retailer: 'ikea_eg', sku: r.retailer_sku },
        dims: { w: real.w, d: real.d, h: real.h ?? params.height! }, model: { recipe: archetype.recipe, params, colors },
        asset: { kind: 'ikea', id: r.retailer_sku }, material: null,
      }))
      tags[id] = ikeaTags(r)
    }
  }
}
// Products with a model generated from their retailer photograph (scripts/mesh): real products the
// designer can choose, shown as themselves — their own shape, colours and size. They join the open pool
// only: the looks' catalogue entries for the same products stay procedural and recolourable, which is
// what the taste compiler was tuned on (HANDOFF 2026-10-03 has the numbers behind that split).
const ariikaBySku = new Map(ariika.map((r) => [r.retailer_sku.toLowerCase().replace(/[^a-z0-9]/g, ''), r]))
const TWIN: Partial<Record<Slot, Slot>> = { armchair: 'lounge_chair', lounge_chair: 'armchair' }
const colourName = (hex: string) => Object.entries(COLOUR_HEX).map(([w, h]) => { const a = lab(hex), b = lab(h); return [w, Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b)] as const }).sort((x, y) => x[1] - y[1])[0]![0].replace('-', ' ')
const generatedPool: { slot: Slot; r: PriceRow; key: string; g: Generated & { dims: { w: number; d: number; h: number } } }[] = []
for (const [key, g] of Object.entries(generated) as [string, Generated & { dims: { w: number; d: number; h: number }; slot: string }][]) {
  const r = ariikaBySku.get(key.replace(/^gen_ariika_/, ''))
  if (!r || !g.colours?.length || !SLOTS.includes(g.slot as Slot)) continue
  for (const slot of [g.slot as Slot, ...(TWIN[g.slot as Slot] ? [TWIN[g.slot as Slot]!] : [])]) generatedPool.push({ slot, r, key, g })
}
for (const slot of SLOTS) {
  const pool = generatedPool.filter((x) => x.slot === slot)
  if (!pool.length) continue
  const byGrade = bands(pool.map((x) => x.r))
  const archetype = LOOKS_SRC[0]!.furniture[slot][0]!
  const { params } = dimsFor(archetype)
  for (const grade of GRADES) {
    for (const r of byGrade[grade]) {
      const { key, g } = pool.find((x) => x.r === r)!
      const id = `ariika.${slot}.${key.replace(/^gen_ariika_/, '')}`
      if (known.has(id)) continue
      known.add(id)
      const also = second(g)
      open.push(CatalogEntry.parse({
        id, kind: 'furniture', category: slot, name: r.title,
        description: `${r.title} by Ariika (${colourName(g.colours![0]!)}${also ? `, ${colourName(also)} detail` : ''}) — shown as the real product, modelled from its photograph.`,
        brand: 'Ariika', retailer: 'Ariika', url: r.url, image: r.image, price_egp: r.price_egp,
        unit: 'piece', grade, unbound: false, source: { retailer: 'ariika', sku: r.retailer_sku },
        dims: g.dims, model: { recipe: archetype.recipe, params, colors: realColours(archetype.colors, g, LOOKS_SRC[0]!.palette) },
        asset: { kind: 'library', id: key }, material: null,
      }))
      tags[id] = generatedTags(g, slot, r.title)
    }
  }
}
// Every measured model's real size, for placing a piece whichever entry names it (data.ts `sized`).
writeFileSync(resolve(root, 'data', 'ikea-sizes.json'), `${JSON.stringify(Object.fromEntries(Object.entries(ikeaModels).filter(([, m]) => m.bounds).map(([sku, m]) => [sku, [m.bounds!.w, m.bounds!.d, m.bounds!.h]])))}\n`)
console.log(`open pool ${open.length}: ${SLOTS.map((s) => [s, open.filter((e) => e.category === s).length] as const).filter(([, n]) => n).map(([s, n]) => `${s} ${n}`).join(' · ')}`)

for (const [id, t] of Object.entries(tags)) {
  const ok = TagsSchema.safeParse(t)
  if (!ok.success) throw new Error(`Bad tags on ${id}: ${ok.error.message}`)
}

const json = (v: unknown) => `${JSON.stringify(v, null, 1)}\n`
writeFileSync(resolve(root, 'data', 'looks.json'), json(looks))
// The catalog is the whole taste pool: every look's options, then the other fitting IKEA products.
// A row re-read after its snapshot (the link audit) carries its own date; the rest have their file's.
const rowChecked = new Map<string, string>()
for (const [file, retailer] of [['ikea_eg.json', 'ikea_eg'], ['ariika.json', 'ariika']] as const) {
  const d = JSON.parse(readFileSync(resolve(pricesDir, file), 'utf8')) as { scraped_at: string; rows: PriceRow[] }
  for (const r of d.rows) rowChecked.set(`${retailer}:${r.retailer_sku}`, r.checked ?? d.scraped_at.slice(0, 10))
}
const dated = (e: CatalogEntry): CatalogEntry => (e.source ? { ...e, source: { ...e.source, checked: rowChecked.get(`${e.source.retailer}:${e.source.sku}`) ?? e.source.checked } } : e)
writeFileSync(resolve(root, 'data', 'catalog.json'), json({ snapshot: snapshotDate, entries: [...catalog, ...extra].map(dated) }))
writeFileSync(resolve(root, 'data', 'open.json'), `${JSON.stringify({ entries: open.map(dated) })}\n`)
writeFileSync(resolve(root, 'data', 'plans.json'), json(plans))

/**
 * Wiring devices for the bill of quantities (engine/src/package/boq.ts): a real module per point
 * type from one range (Schneider New Unica, Shabana Stores) and a frame per grade. The rough-in
 * (box, conduit, cable) stays a reference estimate; the device is what the owner picks and buys.
 */
const device = (re: RegExp, not: RegExp = /$^/) => {
  const r = shabana.filter((x) => x.category === 'electrical' && x.price_egp > 0 && re.test(x.title) && !not.test(x.title))
    .sort((a, b) => a.price_egp - b.price_egp || a.retailer_sku.localeCompare(b.retailer_sku))[0]
  return r ? { title: r.title.replace(/\s+/g, ' ').trim(), price: r.price_egp, url: r.url, sku: r.retailer_sku } : null
}
const devices = {
  snapshot: snapshotDate,
  retailer: 'Shabana Stores',
  modules: {
    socket: device(/socket.*new unica.*16 ?amp|new unica.*socket.*16/i, /usb|extension|telephone|tv|data/i),
    switch: device(/switch.*new unica|new unica.*switch/i, /curtain|blind|breaker/i),
    data: device(/cat ?6.*data socket|data socket.*cat ?6/i),
    tv: device(/tv socket.*new unica|new unica.*tv socket/i),
  },
  frames: {
    lux: device(/1 hole frame.*new unica|new unica.*1 hole/i),
    super_lux: device(/frame.*studio collection/i, /chassis/i),
    ultra_super_lux: device(/glass electric frame/i),
  },
}
writeFileSync(resolve(root, 'data', 'devices.json'), json(devices))
// Tags are compact: one line per entry.
writeFileSync(resolve(root, 'data', 'tags.json'), `{\n${Object.entries(tags).map(([id, t]) => `${JSON.stringify(id)}:${JSON.stringify(t)}`).join(',\n')}\n}\n`)

// ─── UNBOUND.md ────────────────────────────────────────────────────────────

const unbound = catalog.filter((e) => e.unbound)
const lines = [
  '# Unbound catalog entries',
  '',
  `Generated by \`npm run data\` from price snapshots dated ${snapshotDate}. ${catalog.length - unbound.length} of ${catalog.length} options are bound to real SKUs; the ${unbound.length} below still need a real product (brand, retailer, price, link). Prices shown are estimates.`,
  '',
  '| id | kind | name | grade | estimate (EGP) | unit |',
  '|---|---|---|---|---:|---|',
  ...unbound.map((e) => `| \`${e.id}\` | ${e.kind} | ${e.name} | ${e.grade} | ${e.price_egp.toLocaleString('en-US')} | ${e.unit} |`),
  '',
]
writeFileSync(resolve(root, 'data', 'UNBOUND.md'), lines.join('\n'))

console.log(`looks ${looks.length} · plans ${plans.length} · catalog ${catalog.length} (${catalog.length - unbound.length} bound, ${unbound.length} unbound)`)
