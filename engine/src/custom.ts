/**
 * Made-to-measure pieces (Design.custom): what a Cairo workshop builds to a designer's drawing.
 * Each becomes a catalog entry at runtime — the slot's parametric model at the asked size and
 * colours, priced as an estimate (the slot's median at that grade, scaled by size) and marked
 * unbound, so the bill is honest that it is a quote to confirm.
 */
import { CATALOG, maybeEntry, registerEntry } from './data'
import { registerTags } from './taste/pool'
import { colourTags, mainColour, mergeTags, wordTags } from './taste/tagger'
import { workshopPrice, WORKSHOP } from './buy'
import { LIBRARY, libraryAsset } from './library'
import type { AssetRef, CatalogEntry, CustomPiece, Design, Grade, Slot } from './types'

/** The slot's parametric model to build from: a procedural entry, else any entry's fallback recipe. */
function template(slot: Slot): CatalogEntry | undefined {
  const all = CATALOG.filter((e) => e.kind === 'furniture' && e.category === slot && e.model)
  return all.find((e) => !e.asset) ?? all[0]
}

/**
 * Hero models (scripts/hero.mjs) for the shapes curated rooms are built on: a custom piece whose
 * slot and words match is drawn with the real shape and material instead of the slot's box.
 */
const HEROES: { slot: Slot; words: RegExp; id: string }[] = [
  { slot: 'sofa', words: /curv|boucl/, id: 'wright_curved_sofa' },
  { slot: 'armchair', words: /rattan|cane|woven|rush/, id: 'wright_woven_chair' },
  { slot: 'lounge_chair', words: /rattan|cane|woven|rush/, id: 'wright_woven_chair' },
  { slot: 'armchair', words: /gilt|carved|berg[eè]re|louis|baroque|wingback/, id: 'ArmChair_01' },
  { slot: 'pendant', words: /chandelier|crystal/, id: 'Chandelier_01' },
  { slot: 'armchair', words: /tub|barrel|boucl/, id: 'wright_tub_chair' },
  { slot: 'lounge_chair', words: /tub|barrel|boucl/, id: 'wright_tub_chair' },
  { slot: 'coffee_table', words: /octagon/, id: 'wright_octagon_table' },
  { slot: 'coffee_table', words: /plinth|travertin/, id: 'wright_plinth_table' },
  { slot: 'side_table', words: /drum/, id: 'wright_drum_table' },
  { slot: 'sideboard', words: /floating.*oak|oak.*floating/, id: 'wright_floating_sideboard' },
]
export function heroFor(c: Pick<CustomPiece, 'slot' | 'name' | 'material'>): AssetRef | null {
  const words = `${c.name} ${c.material}`.toLowerCase()
  const h = HEROES.find((x) => x.slot === c.slot && x.words.test(words) && LIBRARY[x.id])
  return h ? libraryAsset(h.id) : null
}

const median =(xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0 }

/** A workshop estimate: the slot's median price at the grade, scaled by footprint (area^0.7). */
export function estimate(slot: Slot, grade: Grade, dims: { w: number; d: number }): number {
  const pool = CATALOG.filter((e) => e.kind === 'furniture' && e.category === slot && e.grade === grade && e.dims)
  if (!pool.length) return 0
  const price = median(pool.map((e) => e.price_egp))
  const area = median(pool.map((e) => e.dims!.w * e.dims!.d))
  // Custom work carries a premium over mass-market pieces of the same size.
  return Math.round((price * Math.pow(Math.max(0.05, dims.w * dims.d) / Math.max(0.05, area), 0.7) * 1.15) / 100) * 100
}

/** The catalog entry for a custom piece. */
export function customEntry(c: CustomPiece): CatalogEntry {
  const t = template(c.slot)
  const params = { ...(t?.model?.params ?? {}), width: c.dims.w, depth: c.dims.d, height: c.dims.h }
  // Rounder corners for a curved piece, within what the recipe accepts.
  if (c.curved && 'round' in params) params.round = Math.min(0.2, Math.min(c.dims.w, c.dims.d) / 2 - 0.02)
  const keys = Object.keys(t?.model?.colors ?? {})
  const given = Object.values(c.colors)
  const colors = Object.fromEntries(keys.map((k, i) => [k, c.colors[k] ?? given[i % Math.max(1, given.length)] ?? t!.model!.colors[k]!]))
  // Taste tags from what it is: its main colour, the words of its name and material, its curves.
  const main = t?.model ? mainColour({ recipe: t.model.recipe, colors }) : undefined
  registerTags(c.id, mergeTags(main ? colourTags(main, 'parsed') : {}, wordTags(`${c.name} ${c.material}`), c.curved ? { line: { v: 0.8, src: 'parsed' } } : {}))
  // A hero piece has the workshop's fixed rate-card price; anything else is an estimate to quote.
  const hero = heroFor(c)
  const fixed = c.owned ? null : workshopPrice(hero, c.dims, c.slot)
  return {
    id: c.id, kind: 'furniture', category: c.slot, name: c.name, description: `Made to measure${c.material ? ` in ${c.material}` : ''}, ${c.dims.w.toFixed(2)} × ${c.dims.d.toFixed(2)} m.${fixed !== null ? ` Fixed price from ${WORKSHOP.workshop}.` : ''}`,
    brand: null, retailer: c.owned ? 'Already yours' : fixed !== null ? WORKSHOP.workshop : 'Workshop (custom)', url: null, image: null,
    price_egp: c.owned ? 0 : fixed ?? estimate(c.slot, c.grade, c.dims), unit: 'piece', grade: c.grade, unbound: fixed === null, source: null,
    dims: c.dims, model: t?.model ? { recipe: t.model.recipe, params, colors } : null, asset: hero, material: null,
  }
}

/** Make a design's custom pieces known to the engine (idempotent). */
export function ensureCustom(d: Pick<Design, 'custom'>): void {
  for (const c of d.custom ?? []) {
    const cur = maybeEntry(c.id)
    if (!cur || cur.name !== c.name || JSON.stringify(cur.dims) !== JSON.stringify(c.dims) || JSON.stringify(cur.model?.colors) !== JSON.stringify(c.colors)) registerEntry(customEntry(c))
  }
}
