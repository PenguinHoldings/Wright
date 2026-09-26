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
import { LOOKS_SRC, type FinishSpec, type FurnitureStyle } from '../src/authoring/looks-src'
import { PLANS_SRC } from '../src/authoring/plans-src'
import { RECIPES } from '../src/recipes'
import { CatalogEntry, GRADES, Look, Plan, SLOTS, SURFACES, type Grade, type Slot } from '../src/types'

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
  availability?: string
}

const rows = (file: string): PriceRow[] =>
  (JSON.parse(readFileSync(resolve(pricesDir, file), 'utf8')) as { rows: PriceRow[] }).rows
    .filter((r) => r.price_egp > 0)

const ariika = rows('ariika.json')
const cleopatra = rows('cleopatra_store.json')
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

/** Titles that disqualify a row for a slot (sets, sofa beds, kids' items …). */
const EXCLUDE: Partial<Record<Slot, RegExp>> = {
  sofa: /\+|sofa bed|kids|corner|l-shape|u-shape/i,
  lounge_chair: /\+|kids|nursing|footstool|loveseat|pouf/i,
  armchair: /\+|kids|nursing|footstool|loveseat|pouf/i,
  bed: /kids|crib|sofa bed/i,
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

const round = (n: number, to = 50) => Math.round(n / to) * to

/**
 * Calibration of unbound finish estimates so a whole-apartment fit-out lands inside the published
 * 2026 Egyptian turnkey ranges per m² (Lux ≈ 6k, Super Lux ≈ 8–11k, Ultra Super Lux ≈ 12–20k+;
 * Art Build, Kaya, Royal Home price guides — see LOOKS.md sources). Bound SKUs keep real prices.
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
  return { ...m, texture: lum < 0.45 ? 'dark-marble' : 'veined-marble', tile: 2.4 }
}

// ─── Build ─────────────────────────────────────────────────────────────────

const catalog: CatalogEntry[] = []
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
        catalog.push(CatalogEntry.parse(entry))
        lookFinishes[surface][grade].push(id)
      })
    }
  }

  for (const slot of SLOTS) {
    lookFurniture[slot] = { lux: [], super_lux: [], ultra_super_lux: [] }
    const pool = ariika.filter((r) => ARIIKA_CATEGORIES[slot].includes(r.raw_category ?? '') && r.price_egp >= (MIN_PRICE[slot] ?? 0) && !EXCLUDE[slot]?.test(r.title))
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
            s: score(r.title, style.keywords) * 10 - score(r.title, avoid) * 12 - (used.has(r.retailer_sku) ? 5 : 0) + (hash(src.id + slot + i + r.retailer_sku) % 97) / 100,
          }))
          .sort((a, b) => b.s - a.s || a.r.retailer_sku.localeCompare(b.r.retailer_sku))[0]?.r

        const model = { recipe: style.recipe, params, colors: style.colors }
        let entry: CatalogEntry
        if (pick) {
          taken.add(pick.retailer_sku)
          used.add(pick.retailer_sku)
          entry = {
            id, kind: 'furniture', category: slot, name: pick.title,
            description: `${pick.title} by Ariika. Shown in the look's colours.`,
            brand: 'Ariika', retailer: 'Ariika', url: pick.url, image: pick.image, price_egp: pick.price_egp,
            unit: 'piece', grade, unbound: false, source: { retailer: 'ariika', sku: pick.retailer_sku },
            dims, model, material: null,
          }
        } else {
          const bandPrices = band.map((r) => r.price_egp).sort((a, b) => a - b)
          const median = bandPrices[Math.floor(bandPrices.length / 2)]
          const estimate = median ? median * (i === 0 ? 1 : 1.25) : SLOT_BASE_ESTIMATE[slot] * FALLBACK[grade] * (i === 0 ? 1 : 1.15)
          entry = {
            id, kind: 'furniture', category: slot, name: style.name,
            description: 'Placeholder — price is an estimate until a real product is sourced.',
            brand: null, retailer: null, url: null, image: null, price_egp: round(estimate),
            unit: 'piece', grade, unbound: true, source: null, dims, model, material: null,
          }
        }
        catalog.push(CatalogEntry.parse(entry))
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

const json = (v: unknown) => `${JSON.stringify(v, null, 1)}\n`
writeFileSync(resolve(root, 'data', 'looks.json'), json(looks))
writeFileSync(resolve(root, 'data', 'catalog.json'), json({ snapshot: snapshotDate, entries: catalog }))
writeFileSync(resolve(root, 'data', 'plans.json'), json(plans))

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
