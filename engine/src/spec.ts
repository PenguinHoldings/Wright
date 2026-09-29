/**
 * The written specification: per-room schedules, the sequence of works, and a contractor quote
 * sheet (labour lines with blank rates) — the "document they can't argue with".
 */
import { pieceFor } from './resolve'
import { computeBom, roomQuantities, type Bom } from './bom'
import { roomArea } from './geometry'
import type { ResolvedDesign } from './resolve'
import { sizedFor } from './scene'
import { GRADE_LABEL, SLOT_LABEL, SURFACE_LABEL, WET_ROOMS, type Grade, type Slot, type Surface } from './types'

export interface RoomSchedule {
  roomId: string
  name: string
  area: number
  grade: Grade
  gradeLabel: string
  finishes: { surface: Surface; label: string; catalogId: string; name: string; description: string; qty: number; unit: string; estimate: boolean }[]
  furniture: { slot: Slot; label: string; catalogId: string; name: string; count: number; size: string; price: number; estimate: boolean; retailer: string | null; url: string | null }[]
}

export interface WorkStage {
  step: number
  title: string
  scope: string[]
  /** What must be checked (and photographed) before the stage is closed. */
  checks: string[]
}

export interface QuoteLine {
  trade: string
  scope: string
  qty: number
  unit: string
}

export interface Spec {
  title: string
  planSummary: string
  lookName: string
  gradeLabel: string
  area: number
  rooms: RoomSchedule[]
  sequence: WorkStage[]
  quoteSheet: QuoteLine[]
  bom: Bom
  notes: string[]
}

export function roomSchedules(r: ResolvedDesign): RoomSchedule[] {
  return r.rooms.map((x) => {
    const q = roomQuantities(r, x)
    const finishes = (Object.entries(x.finishes) as [Surface, NonNullable<(typeof x.finishes)[Surface]>][]).map(([surface, e]) => {
      const qty = surface === 'walls' || surface === 'bath_walls' ? q.m2Walls
        : surface === 'kitchen_fronts' || surface === 'kitchen_counter' ? q.kitchenLm
          : surface === 'kitchen_backsplash' ? q.splashM2
            : surface === 'bath_fittings' ? 1 : q.m2Floor
      return {
        surface, label: SURFACE_LABEL[surface], catalogId: e.id, name: e.name, description: e.description,
        qty: Math.round(qty * 10) / 10, unit: e.unit, estimate: e.unbound,
      }
    })
    const counts = new Map<string, RoomSchedule['furniture'][number]>()
    for (const p of x.layout.placements) {
      const e = pieceFor(x, p)
      if (!e) continue
      const { dims, factor } = sizedFor(e, p.slot, p.envelope)
      const key = `${p.slot}:${e.id}`
      const existing = counts.get(key)
      if (existing) { existing.count += 1; continue }
      counts.set(key, {
        slot: p.slot, label: SLOT_LABEL[p.slot], catalogId: e.id, name: e.name, count: 1,
        size: `${Math.round(dims.w * 100)} × ${Math.round(dims.d * 100)} cm`, price: Math.round(e.price_egp * factor),
        estimate: e.unbound, retailer: e.retailer, url: e.url,
      })
    }
    return {
      roomId: x.room.id, name: x.room.name, area: roomArea(x.room), grade: x.grade, gradeLabel: GRADE_LABEL[x.grade],
      finishes, furniture: [...counts.values()],
    }
  })
}

export function sequenceOfWorks(r: ResolvedDesign): WorkStage[] {
  const wet = r.rooms.filter((x) => WET_ROOMS.includes(x.room.type)).length
  const bedrooms = r.rooms.filter((x) => x.room.type === 'master' || x.room.type === 'bedroom').length
  const hasKitchen = r.rooms.some((x) => x.room.type === 'kitchen')
  return [
    { step: 1, title: 'Survey and set-out', scope: ['Measure every room against this plan', 'Mark partitions, door openings and fixture positions on site'], checks: ['Dimensions within 2 cm of the plan', 'Slab levels recorded'] },
    { step: 2, title: 'Electrical and plumbing rough-in', scope: [`Conduits, boxes and circuits for ${r.rooms.length} rooms`, `Supply and drainage for ${wet} wet rooms${hasKitchen ? ' and the kitchen' : ''}`, `AC points and copper piping for the reception, living and ${bedrooms} bedrooms`], checks: ['Plumbing pressure-tested before closing walls', 'Photos of every wall with open conduits and pipes', 'Drain falls checked in wet rooms'] },
    { step: 3, title: 'Plaster and screed', scope: ['Wall plaster to a flat, plumb finish', 'Floor screed to level for large-format tiles'], checks: ['Walls within 3 mm over 2 m', 'Screed level and cured before tiling'] },
    { step: 4, title: 'Waterproofing', scope: [`Membrane in ${wet} wet rooms, 1.8 m up shower walls`], checks: ['24-hour flood test in every wet room, photographed'] },
    { step: 5, title: 'Gypsum ceilings and lighting routes', scope: ['Gypsum ceilings, coves and light positions as specified per room'], checks: ['Cove and spot positions match the design before boarding'] },
    { step: 6, title: 'Tiling and stone', scope: ['Floors, bathroom walls and kitchen splash per the finish schedule'], checks: ['Tile batch numbers match across each room', 'Joints aligned, levelled, no hollow tiles'] },
    { step: 7, title: 'Joinery first fix', scope: ['Door frames, kitchen carcasses, wardrobe carcasses'], checks: ['Frames plumb, carcasses level'] },
    { step: 8, title: 'Painting and decorative finishes', scope: ['Walls and ceilings per the finish schedule'], checks: ['Colour sample approved on site before full application'] },
    { step: 9, title: 'Fixtures and second fix', scope: ['Sanitaryware and fittings', 'Kitchen fronts and counters', 'Doors, handles, switches, light fittings'], checks: ['Every fitting matches the specified product', 'No leaks after 24 h of use'] },
    { step: 10, title: 'Furniture and styling', scope: ['Deliver and place furniture per the room layouts'], checks: ['Sizes as ordered; placements per the plan'] },
    { step: 11, title: 'Snagging and handover', scope: ['Walk-through against this document'], checks: ['Snag list closed and signed'] },
  ]
}

export function quoteSheet(bom: Bom): QuoteLine[] {
  const labour = bom.lines.filter((l) => l.trade === 'Labour' || l.trade === 'Services (MEP)')
  const install = bom.lines
    .filter((l) => ['Flooring', 'Walls', 'Ceilings & lighting', 'Bathrooms', 'Kitchen', 'Doors'].includes(l.trade))
    .map((l) => ({ trade: l.trade, scope: `Install: ${l.description}`, qty: l.qty, unit: l.unit }))
  return [...labour.map((l) => ({ trade: l.trade, scope: l.description, qty: l.qty, unit: l.unit })), ...install]
}

export function buildSpec(r: ResolvedDesign, bom: Bom = computeBom(r)): Spec {
  return {
    title: `${r.look.name} · ${r.plan.name}`,
    planSummary: r.plan.summary,
    lookName: r.look.name,
    gradeLabel: GRADE_LABEL[r.design.grade],
    area: bom.area,
    rooms: roomSchedules(r),
    sequence: sequenceOfWorks(r),
    quoteSheet: quoteSheet(bom),
    bom,
    notes: [
      'Prices marked “estimate” are not yet tied to a specific product; everything else links to a real product and price.',
      'Quantities include a tile waste allowance. Labour and services are estimates for comparison — use the quote sheet to get contractor prices.',
    ],
  }
}
