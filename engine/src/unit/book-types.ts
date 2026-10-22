/**
 * The unit book's shape and its arithmetic: pure, no catalog. The page gets a book compiled on the
 * server and recomputes totals here as the person swaps (under a millisecond), so the client never
 * loads the catalog.
 */
import type { Tier } from './finish-types'

export type Group = 'shell' | 'furniture' | 'lighting' | 'touches' | 'labour'
export type Spend = 'shell' | 'furniture' | 'lighting' | 'climate' | 'labour'

/** A real product as the page shows it. */
export interface Product {
  id: string
  name: string
  brand: string | null
  store: string
  url: string
  image: string | null
  /** Store price per unit (EGP). */
  price: number
  stock: 'in' | 'showroom' | 'quote'
  /** The day its price was checked. */
  checked: string
}

/** One priced line: a product times a quantity, or a labelled labour/installed range. */
export interface PriceLine {
  label: string
  product: Product | null
  qty: number
  unit: 'm²' | 'lm' | 'L' | 'piece' | 'pair' | 'job' | 'point'
  unitPrice: number
  total: number
  /** Only labour or installation: low–high with its basis. `total` is the middle. */
  range?: { low: number; high: number; basis: string }
  note?: string
}

export interface Option {
  id: string
  label: string
  image: string | null
  lines: PriceLine[]
  total: number
  /** A plain colour swatch (wall colours). */
  swatch?: string
  /** A piece of furniture's size as ordered for its place (m): the 2D plan and the 3D draw it so. */
  size?: { w: number; d: number }
}

export interface Decision {
  key: string
  /** What is decided: a finish ("floor", "ac"…), a furniture slot ("sofa"…) or "labour" — the page's label. */
  kind: string
  group: Group
  trade: Spend
  label: string
  /** The quantities behind it, as a phrase key and its numbers (the page words it in either language). */
  detail: { key: string; vars: Record<string, number> }
  chosen: number
  options: Option[]
}

export interface Footprint {
  slot: string; label: string; x: number; y: number; w: number; d: number; rot: number; image: string | null
  /** The largest piece this place takes. */
  envelope: { w: number; d: number }
}
export interface RoomOpening { type: 'door' | 'window'; x0: number; y0: number; x1: number; y1: number }
export interface FitNote {
  level: 'ok' | 'tight' | 'blocked'
  kind: 'sofa-table' | 'walkway' | 'outside' | 'all-fit'
  /** Centimetres, a count, and the pieces it is about (slot names). */
  cm?: number
  n?: number
  a?: string
  b?: string
}

export interface RoomBook {
  id: string
  name: string
  type: string
  area: number
  /** Room rectangle in plan metres. */
  x: number; y: number; w: number; h: number
  decisions: Decision[]
  footprints: Footprint[]
  openings: RoomOpening[]
  fit: FitNote[]
}

export interface UnitBook {
  planId: string
  tier: Tier
  area: number
  rooms: RoomBook[]
  /** Rooms this plan does not finish yet (kitchen, bathrooms), said plainly on the page. */
  excluded: { id: string; name: string; type: string }[]
  /** Every room of the plan, for drawing it. */
  outline: { id: string; name: string; type: string; x: number; y: number; w: number; h: number }[]
  checked: Record<string, string>
}

export interface Totals {
  /** Finishes and fittings (real products; the gypsum ceiling at the middle of its installed range). */
  materials: number
  furniture: number
  /** Labour at the middle of its ranges. */
  labour: number
  total: number
  /** The total with every range at its low and its high end. */
  low: number
  high: number
  byTrade: Record<Spend, number>
  decided: number
  decisions: number
}

/** Swaps: decision key → chosen option index. */
export type Choices = Record<string, number>

export const chosenOption = (d: Decision, choices: Choices = {}): Option => d.options[choices[d.key] ?? d.chosen] ?? d.options[d.chosen]!

export function roomTotals(r: RoomBook, choices: Choices = {}): Totals {
  const t = empty()
  for (const d of r.decisions) {
    const o = chosenOption(d, choices)
    t.decisions++
    if (o.lines.length || o.total === 0) t.decided++
    for (const l of o.lines) {
      t.low += l.range?.low ?? l.total
      t.high += l.range?.high ?? l.total
    }
    if (d.group === 'labour') { t.byTrade.labour += o.total; t.labour += o.total }
    else {
      t.byTrade[d.trade] += o.total
      if (d.group === 'furniture' || d.group === 'touches') t.furniture += o.total
      else t.materials += o.total
    }
    t.total += o.total
  }
  return t
}

const empty = (): Totals => ({ materials: 0, furniture: 0, labour: 0, total: 0, low: 0, high: 0, byTrade: { shell: 0, furniture: 0, lighting: 0, climate: 0, labour: 0 }, decided: 0, decisions: 0 })

export function unitTotals(b: UnitBook, choices: Choices = {}): Totals {
  const sum = empty()
  for (const r of b.rooms) {
    const t = roomTotals(r, choices)
    sum.materials += t.materials; sum.furniture += t.furniture; sum.labour += t.labour; sum.low += t.low; sum.high += t.high
    sum.total += t.total; sum.decided += t.decided; sum.decisions += t.decisions
    for (const k of Object.keys(sum.byTrade) as Spend[]) sum.byTrade[k] += t.byTrade[k]
  }
  return sum
}

/** Every product line to buy, grouped by store, with store subtotals (the shopping list). */
export function shoppingList(b: UnitBook, choices: Choices = {}) {
  const stores = new Map<string, { store: string; lines: (PriceLine & { room: string; decision: string })[]; total: number }>()
  const scope: (PriceLine & { room: string; decision: string })[] = []
  for (const r of b.rooms) {
    for (const d of r.decisions) {
      for (const l of chosenOption(d, choices).lines) {
        const row = { ...l, room: r.name, decision: d.label }
        if (l.range || !l.product) { scope.push(row); continue }
        const s = stores.get(l.product.store) ?? { store: l.product.store, lines: [], total: 0 }
        s.lines.push(row)
        s.total += l.total
        stores.set(l.product.store, s)
      }
    }
  }
  return { stores: [...stores.values()].sort((a, b) => b.total - a.total), scope }
}

/** Decision kinds added after links were first shared: they go last in a link, so older links keep their meaning. */
const LATER_KINDS: readonly string[] = ['accent']

/** The decisions in the order a link numbers them: the book's order, with later kinds at the end. */
export function linkOrder(b: UnitBook): Decision[] {
  const all = b.rooms.flatMap((r) => r.decisions)
  return [...all.filter((d) => !LATER_KINDS.includes(d.kind)), ...all.filter((d) => LATER_KINDS.includes(d.kind))]
}

/** Swaps as a short string for a link: "<decision index>.<option index>" joined by "-", base 36. */
export function encodeChoices(b: UnitBook, choices: Choices): string {
  const keys = linkOrder(b)
  return keys.map((d, i) => (choices[d.key] !== undefined && choices[d.key] !== d.chosen ? `${i.toString(36)}.${choices[d.key]!.toString(36)}` : null)).filter(Boolean).join('-')
}

export function decodeChoices(b: UnitBook, s: string | null | undefined): Choices {
  const keys = linkOrder(b)
  const out: Choices = {}
  for (const part of (s ?? '').split('-')) {
    const [i, o] = part.split('.').map((x) => parseInt(x, 36))
    const d = i !== undefined && !Number.isNaN(i) ? keys[i] : undefined
    if (d && o !== undefined && !Number.isNaN(o) && d.options[o]) out[d.key] = o
  }
  return out
}
