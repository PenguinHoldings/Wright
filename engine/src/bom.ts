/**
 * Bill of materials: quantities from plan geometry, priced from the catalog, grouped by trade,
 * plus labour and services estimated per trade and grade. Every line says whether its price is
 * a real SKU or an estimate.
 */
import { buyability, type BuyStatus } from './buy'
import { pieceFor } from './resolve'
import { ARCHWAY_WIDTH, planGeometry, roomArea, roomPerimeter } from './geometry'
import type { ResolvedDesign, ResolvedRoom } from './resolve'
import { sizedFor } from './scene'
import { GRADE_LABEL, SLOT_LABEL, SURFACE_LABEL, WET_ROOMS, type CatalogEntry, type Grade, type Surface, type Unit } from './types'

export const TRADES = [
  'Flooring', 'Walls', 'Ceilings & lighting', 'Bathrooms', 'Kitchen', 'Doors',
  'Furniture', 'Services (MEP)', 'Labour',
] as const
export type Trade = (typeof TRADES)[number]

export interface BomLine {
  id: string
  trade: Trade
  description: string
  catalogId: string | null
  qty: number
  unit: Unit | 'm2 area' | 'job'
  unitPrice: number
  total: number
  /** True when the price is an estimate (unbound product or labour/services rate). */
  estimate: boolean
  retailer: string | null
  url: string | null
  rooms: string[]
  /** Furniture: buy now at a retailer, made to order by the workshop, or a quote (see buy.ts). */
  buy?: BuyStatus
  /** Days to delivery or completion, when known. */
  leadDays?: number | null
  /** Share paid when ordering (workshop deposit; retail pays in full). */
  deposit?: number
}

export interface Bom {
  lines: BomLine[]
  byTrade: Record<Trade, number>
  materials: number
  furniture: number
  labour: number
  total: number
  area: number
  perM2: number
  estimateShare: number
}

/** Tile and stone waste allowance. */
const WASTE: Partial<Record<Surface, number>> = { floor: 1.07, bedroom_floor: 1.07, bath_floor: 1.1, bath_walls: 1.1, kitchen_backsplash: 1.1 }

/** Labour and services rates in EGP per m² of apartment (or of tiled/painted area), by grade. */
export const RATES: Record<string, Record<Grade, number>> = {
  electrical: { lux: 550, super_lux: 800, ultra_super_lux: 1200 },
  plumbing: { lux: 300, super_lux: 450, ultra_super_lux: 700 },
  ac: { lux: 250, super_lux: 350, ultra_super_lux: 500 },
  plaster: { lux: 450, super_lux: 500, ultra_super_lux: 550 },
  tiling: { lux: 180, super_lux: 250, ultra_super_lux: 400 },
  painting: { lux: 60, super_lux: 85, ultra_super_lux: 130 },
  joinery: { lux: 1500, super_lux: 2500, ultra_super_lux: 4000 },
}

const ENTRY_DOOR: Record<Grade, number> = { lux: 28000, super_lux: 48000, ultra_super_lux: 90000 }

const r2 = (n: number) => Math.round(n * 100) / 100

const TRADE_OF: Record<Surface, Trade> = {
  floor: 'Flooring', bedroom_floor: 'Flooring', bath_floor: 'Bathrooms', walls: 'Walls', ceiling: 'Ceilings & lighting',
  bath_walls: 'Bathrooms', bath_fittings: 'Bathrooms', kitchen_fronts: 'Kitchen', kitchen_counter: 'Kitchen',
  kitchen_backsplash: 'Kitchen', doors: 'Doors',
}

interface Qty { m2Floor: number; m2Walls: number; m2Ceiling: number; kitchenLm: number; splashM2: number }

/** Geometric quantities for one room. */
export function roomQuantities(r: ResolvedDesign, x: ResolvedRoom): Qty {
  const { plan } = r
  const { walls, openings } = planGeometry(plan)
  const openingArea = openings
    .filter((o) => walls.find((w) => w.id === o.wallId)?.rooms.includes(x.room.id))
    .reduce((s, o) => s + o.width * o.height, 0)
  const kitchenLm = x.layout.fixtures.filter((f) => f.kind === 'kitchen_base').reduce((s, f) => s + f.w, 0)
  return {
    m2Floor: roomArea(x.room),
    m2Walls: Math.max(0, roomPerimeter(x.room) * plan.wallHeight - openingArea),
    m2Ceiling: roomArea(x.room),
    kitchenLm,
    splashM2: kitchenLm * 0.6,
  }
}

function qtyFor(surface: Surface, q: Qty): number {
  switch (surface) {
    case 'floor': case 'bedroom_floor': case 'bath_floor': return q.m2Floor
    case 'walls': case 'bath_walls': return q.m2Walls
    case 'ceiling': return q.m2Ceiling
    case 'kitchen_fronts': case 'kitchen_counter': return q.kitchenLm
    case 'kitchen_backsplash': return q.splashM2
    case 'bath_fittings': return 1
    case 'doors': return 0
  }
}

export function computeBom(r: ResolvedDesign): Bom {
  const lines = new Map<string, BomLine>()
  const add = (key: string, make: () => Omit<BomLine, 'qty' | 'total' | 'rooms'>, qty: number, room: string) => {
    if (qty <= 0) return
    const existing = lines.get(key)
    if (existing) {
      existing.qty = r2(existing.qty + qty)
      existing.total = Math.round(existing.qty * existing.unitPrice)
      if (!existing.rooms.includes(room)) existing.rooms.push(room)
      return
    }
    const base = make()
    lines.set(key, { ...base, qty: r2(qty), total: Math.round(qty * base.unitPrice), rooms: [room] })
  }
  const fromEntry = (e: CatalogEntry, trade: Trade, description: string, unitPrice = e.price_egp) => ({
    id: e.id, trade, description, catalogId: e.id, unit: e.unit, unitPrice, estimate: e.unbound,
    retailer: e.retailer, url: e.url,
  })

  let paintedM2 = 0
  let tiledM2 = 0
  const labourArea: Record<Grade, number> = { lux: 0, super_lux: 0, ultra_super_lux: 0 }

  for (const x of r.rooms) {
    const q = roomQuantities(r, x)
    labourArea[x.grade] += q.m2Floor
    for (const [surface, e] of Object.entries(x.finishes) as [Surface, CatalogEntry][]) {
      const qty = qtyFor(surface, q) * (WASTE[surface] ?? 1)
      add(e.id, () => fromEntry(e, TRADE_OF[surface], `${SURFACE_LABEL[surface]} — ${e.name}`), qty, x.room.id)
      if (surface === 'walls') paintedM2 += q.m2Walls
      if (['floor', 'bedroom_floor', 'bath_floor', 'bath_walls', 'kitchen_backsplash'].includes(surface)) tiledM2 += qtyFor(surface, q)
    }
    for (const p of x.layout.placements) {
      const e = pieceFor(x, p)
      if (!e) continue
      const { dims, factor } = sizedFor(e, p.slot, p.envelope)
      const sized = factor !== 1
      const key = sized ? `${e.id}@${dims.w.toFixed(2)}x${dims.d.toFixed(2)}` : e.id
      const size = sized ? ` (${Math.round(dims.w * 100)}×${Math.round(dims.d * 100)} cm)` : ''
      const b = buyability(e)
      add(key, () => ({ ...fromEntry(e, 'Furniture', `${SLOT_LABEL[p.slot]} — ${e.name}${size}`, Math.round(e.price_egp * factor)), id: key, buy: b.status, leadDays: b.leadDays, deposit: b.deposit }), 1, x.room.id)
    }
  }

  // Doors: every interior door leaf (archways excluded) plus the apartment entrance door.
  const { walls, openings } = planGeometry(r.plan)
  const leaves = openings.filter((o) => o.type === 'door' && o.width < ARCHWAY_WIDTH && walls.find((w) => w.id === o.wallId)!.rooms.length === 2)
  add(r.doors.id, () => fromEntry(r.doors, 'Doors', `Interior doors — ${r.doors.name}`), leaves.length, 'home')
  const grade = r.design.grade
  add('entry-door', () => ({
    id: 'entry-door', trade: 'Doors', description: `Apartment entrance door, security grade (${GRADE_LABEL[grade]})`,
    catalogId: null, unit: 'door', unitPrice: ENTRY_DOOR[grade], estimate: true, retailer: null, url: null,
  }), 1, 'home')

  // Services and labour (estimates).
  const area = r.plan.rooms.reduce((s, x) => s + roomArea(x), 0)
  const perArea = (key: keyof typeof RATES, trade: Trade, description: string) => {
    for (const g of Object.keys(labourArea) as Grade[]) {
      if (!labourArea[g]) continue
      add(`${key}.${g}`, () => ({
        id: `${key}.${g}`, trade, description: `${description} (${GRADE_LABEL[g]})`, catalogId: null,
        unit: 'm2 area', unitPrice: RATES[key]![g], estimate: true, retailer: null, url: null,
      }), labourArea[g], 'home')
    }
  }
  perArea('electrical', 'Services (MEP)', 'Electrical: wiring, panels, points, switches')
  perArea('plumbing', 'Services (MEP)', 'Plumbing: supply, drainage, pressure testing')
  perArea('ac', 'Services (MEP)', 'Air-conditioning: points, copper piping, drains')
  perArea('plaster', 'Labour', 'Plaster and floor screed')
  add(`tiling.${grade}`, () => ({
    id: `tiling.${grade}`, trade: 'Labour', description: 'Tiling and stone installation', catalogId: null,
    unit: 'm2', unitPrice: RATES.tiling![grade], estimate: true, retailer: null, url: null,
  }), tiledM2, 'home')
  add(`painting.${grade}`, () => ({
    id: `painting.${grade}`, trade: 'Labour', description: 'Painting and decorative finishes', catalogId: null,
    unit: 'm2', unitPrice: RATES.painting![grade], estimate: true, retailer: null, url: null,
  }), paintedM2, 'home')
  const kitchenLm = r.rooms.reduce((s, x) => s + roomQuantities(r, x).kitchenLm, 0)
  add(`joinery.${grade}`, () => ({
    id: `joinery.${grade}`, trade: 'Labour', description: 'Kitchen, wardrobe and door installation', catalogId: null,
    unit: 'lm', unitPrice: RATES.joinery![grade], estimate: true, retailer: null, url: null,
  }), kitchenLm + leaves.length * 0.9, 'home')

  const all = [...lines.values()].sort((a, b) => TRADES.indexOf(a.trade) - TRADES.indexOf(b.trade) || b.total - a.total)
  const byTrade = Object.fromEntries(TRADES.map((t) => [t, all.filter((l) => l.trade === t).reduce((s, l) => s + l.total, 0)])) as Record<Trade, number>
  const furniture = byTrade.Furniture
  const labour = byTrade.Labour + byTrade['Services (MEP)']
  const total = all.reduce((s, l) => s + l.total, 0)
  const materials = total - furniture - labour
  const estimated = all.filter((l) => l.estimate).reduce((s, l) => s + l.total, 0)
  return {
    lines: all, byTrade, materials, furniture, labour, total, area,
    perM2: Math.round(total / area),
    estimateShare: total ? estimated / total : 0,
  }
}

export const isWet = (x: ResolvedRoom) => WET_ROOMS.includes(x.room.type)
