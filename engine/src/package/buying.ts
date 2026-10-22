/**
 * The buying plan (docs/archive/REWORK.md §5.4) and stage checklists (§5.5).
 *
 * Buying: what to buy, from whom, when in the sequence of works, with dated prices and lead times.
 * Real products for what the owner buys (tiles, sanitaryware, kitchen, lighting, AC, furniture);
 * commodities (cement, sand, wiring, pipe, gypsum board) as quantities with reference prices.
 *
 * Checklists: what to check before each trade closes, tied to this design's own numbers, so work
 * isn't redone.
 */
import { pieceFor } from '../resolve'
import { roomQuantities } from '../bom'
import { PRICE_SNAPSHOT } from '../data'
import type { ResolvedDesign } from '../resolve'
import { sizedFor } from '../scene'
import { sequenceOfWorks } from '../spec'
import { SLOT_LABEL, SURFACE_LABEL, WET_ROOMS, type CatalogEntry, type Surface } from '../types'
import type { Boq } from './boq'
import type { Sheet } from './drawings'
import { countPoints, type ServicePoint } from './services'

export interface BuyItem {
  /** Stage of works it must be on site for (sequence step). */
  neededBy: number
  /** Stage at which to order, given the lead time. */
  orderAt: number
  category: 'Tiles & stone' | 'Sanitaryware' | 'Kitchen' | 'Doors & windows' | 'AC' | 'Lighting' | 'Paint' | 'Furniture' | 'Commodities'
  item: string
  qty: number
  unit: string
  from: string
  price: number
  total: number
  leadTime: string
  estimate: boolean
  url: string | null
  priceDate: string
}

export interface Checklist { step: number; title: string; items: string[] }

const r1 = (n: number) => Math.round(n * 10) / 10

/** Lead time for a product, from where it comes from. */
function lead(e: CatalogEntry | null, kind: BuyItem['category']): { text: string; weeks: number } {
  const retailer = e?.retailer ?? ''
  if (retailer === 'IKEA') return { text: '1–2 weeks (in stock at IKEA Cairo Festival City)', weeks: 2 }
  if (retailer === 'Ceramica Cleopatra') return { text: '1–2 weeks', weeks: 2 }
  if (retailer === 'Ariika') return { text: '3–6 weeks (made to order)', weeks: 6 }
  const t = `${e?.name ?? ''} ${e?.description ?? ''}`.toLowerCase()
  if (/imported|italian|spanish|grohe|hansgrohe/.test(t)) return { text: '6–10 weeks (imported)', weeks: 10 }
  if (/natural|marble|travertine|stone|onyx/.test(t)) return { text: '4–8 weeks (stone yard, templated)', weeks: 8 }
  return kind === 'Commodities' ? { text: 'Same week', weeks: 0 } : { text: '2–4 weeks', weeks: 4 }
}

/** Stage to order at: work back from when it's needed, assuming ~2 weeks per stage. */
const orderStage = (neededBy: number, weeks: number) => Math.max(1, neededBy - Math.ceil(weeks / 2))

export function buyingPlan(r: ResolvedDesign, boq: Boq, points: ServicePoint[]): BuyItem[] {
  const items: BuyItem[] = []
  const push = (e: CatalogEntry | null, category: BuyItem['category'], item: string, qty: number, unit: string, price: number, neededBy: number, from?: string, estimate?: boolean) => {
    if (qty <= 0) return
    const l = lead(e, category)
    items.push({
      neededBy, orderAt: orderStage(neededBy, l.weeks), category, item, qty: r1(qty), unit, from: from ?? e?.retailer ?? 'To source',
      price: Math.round(price), total: Math.round(price * qty), leadTime: l.text, estimate: estimate ?? e?.unbound ?? true, url: e?.url ?? null, priceDate: PRICE_SNAPSHOT,
    })
  }

  // Finishes, merged across rooms per product (quantities include waste).
  const WASTE: Partial<Record<Surface, number>> = { floor: 1.08, bedroom_floor: 1.08, bath_floor: 1.1, bath_walls: 1.1, kitchen_backsplash: 1.1 }
  const merged = new Map<string, { e: CatalogEntry; surface: Surface; qty: number }>()
  for (const x of r.rooms) {
    const q = roomQuantities(r, x)
    for (const [surface, e] of Object.entries(x.finishes) as [Surface, CatalogEntry][]) {
      const base = surface.includes('floor') ? q.m2Floor : surface === 'walls' || surface === 'bath_walls' ? q.m2Walls
        : surface === 'kitchen_backsplash' ? q.splashM2 : surface.startsWith('kitchen') ? q.kitchenLm : surface === 'bath_fittings' ? 1 : q.m2Ceiling
      const cur = merged.get(e.id) ?? { e, surface, qty: 0 }
      cur.qty += base * (WASTE[surface] ?? 1)
      merged.set(e.id, cur)
    }
  }
  for (const { e, surface, qty } of merged.values()) {
    const label = `${SURFACE_LABEL[surface]} — ${e.name}`
    if (['floor', 'bedroom_floor', 'bath_floor', 'bath_walls', 'kitchen_backsplash'].includes(surface)) push(e, 'Tiles & stone', label, qty, e.unit, e.price_egp, 6)
    else if (surface === 'bath_fittings') push(e, 'Sanitaryware', label, qty, 'set', e.price_egp, 9)
    else if (surface.startsWith('kitchen')) push(e, 'Kitchen', label, qty, e.unit, e.price_egp, surface === 'kitchen_counter' ? 9 : 7)
    else if (surface === 'walls') push(e, 'Paint', label, qty, e.unit, e.price_egp, 8)
    else if (surface === 'ceiling') push(e, 'Commodities', `${label} (boards, profiles, finishing)`, qty, e.unit, e.price_egp, 5)
  }
  const doorLine = boq.lines.find((l) => l.item.startsWith('Interior doors'))
  if (doorLine) push(r.doors, 'Doors & windows', doorLine.item, doorLine.qty, 'no.', r.doors.price_egp, 7)
  const winLine = boq.lines.find((l) => l.trade === 'Aluminium')
  if (winLine) push(null, 'Doors & windows', 'Aluminium windows (site-measured)', winLine.qty, 'm2', winLine.materialRate, 3, 'Aluminium fabricator')
  for (const l of boq.lines.filter((x) => x.trade === 'AC' && x.unit === 'no.')) push(null, 'AC', l.item, l.qty, 'no.', l.materialRate, 9, 'AC dealer (Sharp, Carrier, LG)')

  // Lighting: spots and cove before the gypsum closes; pendants at second fix.
  const count = countPoints(points)
  push(null, 'Lighting', 'Recessed spots 7 W 3000 K with drivers', count.spot ?? 0, 'no.', 450, 5, 'Lighting shop')
  const cove = points.filter((p) => p.kind === 'cove').reduce((s, p) => s + (p.meta?.length ?? 0), 0)
  push(null, 'Lighting', 'Cove LED strip + profiles + drivers', cove, 'lm', 180, 5, 'Lighting shop')

  // Furniture: every placed product.
  const furn = new Map<string, { e: CatalogEntry; label: string; qty: number; price: number }>()
  for (const x of r.rooms) for (const p of x.layout.placements) {
    const e = pieceFor(x, p)
    if (!e) continue
    const { factor } = sizedFor(e, p.slot, p.envelope)
    const cur = furn.get(e.id) ?? { e, label: `${SLOT_LABEL[p.slot]} — ${e.name}`, qty: 0, price: e.price_egp * factor }
    cur.qty += 1
    furn.set(e.id, cur)
  }
  for (const { e, label, qty, price } of furn.values()) push(e, 'Furniture', label, qty, 'no.', price, 10)

  // Commodities, from the quantities (reference prices, market).
  const plaster = boq.lines.find((l) => l.trade === 'Plastering')?.qty ?? 0
  const floorM2 = r.rooms.reduce((s, x) => s + x.room.w * x.room.h, 0)
  const elecPoints = boq.lines.filter((l) => l.trade === 'Electrical' && l.unit === 'point').reduce((s, l) => s + l.qty, 0)
  const plumbPoints = boq.lines.filter((l) => l.trade === 'Plumbing' && l.unit === 'point').reduce((s, l) => s + l.qty, 0)
  const market = 'Building-materials market'
  push(null, 'Commodities', 'Cement, 50 kg bags (plaster + screed)', Math.ceil(plaster * 0.25 + floorM2 * 0.3), 'bag', 300, 3, market)
  push(null, 'Commodities', 'Sand (plaster + screed)', r1(plaster * 0.025 + floorM2 * 0.04), 'm3', 350, 3, market)
  push(null, 'Commodities', 'Electrical cable 2.5 mm² (≈12 m per point)', Math.ceil(elecPoints * 12), 'm', 30, 2, market)
  push(null, 'Commodities', 'PVC conduit 20 mm (≈12 m per point)', Math.ceil(elecPoints * 12), 'm', 10, 2, market)
  push(null, 'Commodities', 'PPR pipe 20–25 mm (≈8 m per point)', Math.ceil(plumbPoints * 8), 'm', 45, 2, market)
  return items.sort((a, b) => a.orderAt - b.orderAt || a.neededBy - b.neededBy || b.total - a.total)
}

export function checklists(r: ResolvedDesign, boq: Boq, sheets: Sheet[], points: ServicePoint[]): Checklist[] {
  const seq = sequenceOfWorks(r)
  const count = countPoints(points)
  const wet = r.rooms.filter((x) => WET_ROOMS.includes(x.room.type)).map((x) => x.room.name)
  const coveRooms = [...new Set(points.filter((p) => p.kind === 'cove').map((p) => r.plan.rooms.find((x) => x.id === p.roomId)?.name))].filter(Boolean)
  const acs = points.filter((p) => p.kind === 'ac')
  const tiling = sheets.filter((s) => s.kind === 'tiling')
  const kitchen = sheets.find((s) => s.kind === 'kitchen')
  const extra: Record<number, string[]> = {
    1: [`${r.plan.rooms.length} rooms and ${r.plan.openings.length} openings set out against the dimensioned plan`, 'Window openings match the aluminium order before it is released'],
    2: [
      `Electrical: ${count.light ?? 0} light, ${count.pendant ?? 0} pendant, ${count.spot ?? 0} spot, ${count.socket ?? 0} socket, ${count.socket_counter ?? 0} counter-socket and ${count.switch ?? 0} switch points — each against the electrical plan`,
      'Socket heights 35 cm, counter sockets 110 cm, switches 110 cm, bedside 60 cm (measured, not guessed)',
      `${acs.length} AC points (${acs.map((a) => `${a.meta?.hp} HP`).join(', ')}): copper pair and drain in place, drains fall to a trap`,
      `Plumbing: ${count.wc ?? 0} WC, ${count.basin ?? 0} basin, ${count.shattaf ?? 0} shattaf, ${count.shower ?? 0} shower, ${count.sink ?? 0} sink points; concealed shower mixers set at 110 cm`,
      'Supply pressure test 10 bar for 24 h — gauge photographed at start and end',
      'Distribution board: one breaker per circuit, RCD on sockets and wet rooms, circuits labelled',
    ],
    3: ['Every wall checked with a 2 m straightedge (≤ 3 mm)', 'Screed levels within 3 mm over 2 m where large-format tiles go'],
    4: wet.map((n) => `${n}: 24-hour flood test, photographed, before tiling`),
    5: [
      ...(coveRooms.length ? [`Cove lines 45 cm from the walls in: ${coveRooms.join(', ')}`] : []),
      `${count.spot ?? 0} spot positions marked from the ceiling plan before boarding`,
      `Access hatches at ${acs.length} AC indoor units and every LED driver`,
    ],
    6: tiling.map((s) => `${s.title.replace('Tiling — ', '')}: ${s.legend.map((l) => `${l.count} ${l.label.toLowerCase()}`).join(', ')}; layout centred as drawn`),
    7: [
      ...(kitchen ? [`Kitchen base runs: ${kitchen.labels.map((l) => l.text).join(' + ')} — carcasses level, sink and hob positions as on the elevation`] : []),
      `${boq.lines.find((l) => l.item.startsWith('Interior doors'))?.qty ?? 0} door frames plumb and square`,
    ],
    8: ['Colour sample on site, approved by the owner in daylight', 'Two coats minimum, no roller marks under raking light'],
    9: [...wet.map((n) => `${n}: sanitaryware as specified, no leaks after 24 h`), 'Every switch and socket works; every circuit tested at the board'],
    10: ['Each piece against the buying plan (model, colour, size) before it is unwrapped'],
    11: ['Walk through every room with this package; snag list signed by owner and contractor'],
  }
  return seq.map((s) => ({ step: s.step, title: s.title, items: [...s.checks, ...(extra[s.step] ?? [])] }))
}
