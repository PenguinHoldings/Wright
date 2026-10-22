/**
 * The bill of quantities (docs/archive/REWORK.md §5.2) in the trade structure Egyptian contractors price by:
 * electrical, plumbing, plastering, waterproofing, floors, paint, gypsum, aluminium, doors,
 * kitchen, bathrooms, AC. Every line has a code, a spec a contractor can price without calling,
 * a quantity from geometry or the services layer, a material price (a real product where bound,
 * otherwise an estimate, marked) and a blank labour rate for the contractor to fill — so quotes
 * compare like for like.
 */
import { ARCHWAY_WIDTH, planGeometry, roomArea, roomPerimeter } from '../geometry'
import { roomQuantities } from '../bom'
import type { ResolvedDesign } from '../resolve'
import { GRADE_LABEL, WET_ROOMS, type CatalogEntry, type Grade } from '../types'
import { acCapacity, countPoints, servicePoints, type PointKind, type ServicePoint } from './services'

export const BOQ_TRADES = [
  'Electrical', 'Plumbing', 'Plastering', 'Waterproofing', 'Floors', 'Paint', 'Gypsum', 'Aluminium',
  'Doors', 'Kitchen', 'Bathrooms', 'AC',
] as const
export type BoqTrade = (typeof BOQ_TRADES)[number]

export interface BoqLine {
  code: string
  trade: BoqTrade
  item: string
  spec: string
  qty: number
  unit: 'point' | 'm2' | 'lm' | 'no.' | 'set' | 'job'
  /** Material (supply) price per unit, EGP; labour is left for the contractor. */
  materialRate: number
  materialTotal: number
  /** Blank on purpose: the contractor's labour rate per unit. */
  labourRate: null
  estimate: boolean
  catalogId: string | null
  rooms: string[]
}

export interface Boq {
  lines: BoqLine[]
  byTrade: Record<BoqTrade, number>
  materialTotal: number
  points: ServicePoint[]
}

import devicesJson from '../../../data/devices.json'

type Device = { title: string; price: number; url: string; sku: string } | null
const DEVICES = devicesJson as { retailer: string; modules: Record<'socket' | 'switch' | 'data' | 'tv', Device>; frames: Record<Grade, Device> }
/** Point kinds whose device (module + frame) is a real product line of its own. */
const DEVICE_OF: Partial<Record<PointKind, 'socket' | 'switch' | 'data' | 'tv'>> = { socket: 'socket', socket_counter: 'socket', switch: 'switch', data: 'data', tv: 'tv' }
/** Share of a point's reference price that is the rough-in (box, conduit, cable) once the device is its own line. */
const ROUGH_IN = 0.7

const r1 = (n: number) => Math.round(n * 10) / 10
const GM: Record<Grade, number> = { lux: 1, super_lux: 1.35, ultra_super_lux: 1.9 }

/** Reference material prices (EGP, 2026) for items not tied to a catalog product. */
const REF = {
  point: { light: 420, socket: 380, switch: 300, data: 520, tv: 480, cove: 260, spot: 450, cooker: 1400, appliance: 520, panel: 9500 },
  plumbingPoint: 850,
  heater: 5200,
  plaster: 95,
  waterproof: 220,
  paintPrimer: 18,
  gypsumBoard: 420,
  coveLm: 180,
  windowM2: { lux: 3200, super_lux: 4800, ultra_super_lux: 7500 } as Record<Grade, number>,
  entryDoor: { lux: 28000, super_lux: 48000, ultra_super_lux: 90000 } as Record<Grade, number>,
  skirtingLm: 140,
  kitchenUpperLm: 5200,
  acUnit: { 1.5: 21000, 2.25: 28000, 3: 36000, 5: 62000 } as Record<number, number>,
  copperLm: 420,
  pressureTest: 2500,
}

const POINT_REF: Partial<Record<PointKind, keyof typeof REF.point>> = {
  light: 'light', pendant: 'light', wall_light: 'light', spot: 'spot', socket: 'socket', socket_counter: 'socket', shaver: 'socket',
  socket_appliance: 'appliance', cooker: 'cooker', switch: 'switch', data: 'data', tv: 'tv', panel: 'panel', heater: 'appliance',
}
const POINT_SPEC: Partial<Record<PointKind, string>> = {
  light: '2.5 mm² circuit in PVC conduit, box, ceiling rose. Lamp by owner.',
  pendant: 'As light point, positioned over the table/bed per the electrical plan; hook rated 15 kg.',
  wall_light: 'Reading light point beside the bed at 1.4 m, 2-way from the door.',
  spot: 'Recessed spot cut-out in gypsum, 1.5 mm² loop, 7 W 3000 K LED with driver.',
  socket: 'Double 13 A socket, 2.5 mm² ring, at the height on the electrical plan.',
  socket_counter: 'Double 13 A socket at 1.1 m above counter level, splash-rated plate.',
  socket_appliance: 'Single 16 A switched outlet for the appliance shown.',
  cooker: '6 mm² radial on its own 32 A breaker, cooker control unit.',
  shaver: 'Shaver/mirror socket, IP44, beside the basin.',
  switch: 'Rocker switch at 1.1 m, 20 cm from the door frame on the latch side.',
  data: 'Cat6 outlet homerun to the distribution board.',
  tv: 'Coax + Cat6 outlet at 1.1 m on the TV wall, 50 mm conduit to the ceiling void.',
  panel: 'Distribution board with RCD protection, one breaker per circuit, labelled.',
  heater: '20 A switched outlet + isolator for the water heater.',
}
const PLUMB: Partial<Record<PointKind, [string, string]>> = {
  wc: ['WC point', 'Cold supply + 110 mm soil, wall-hung carrier where specified.'],
  basin: ['Basin point', 'Hot + cold supply (PPR), 40 mm waste.'],
  shattaf: ['Shattaf point', 'Cold supply beside the WC with its own stop valve.'],
  shower: ['Shower point', 'Hot + cold concealed mixer body at 1.1 m; tray or level-access drain as specified.'],
  floor_drain: ['Floor drain', '50 mm trapped floor drain, falls 1:100 toward it.'],
  sink: ['Kitchen sink point', 'Hot + cold supply, 50 mm waste with trap.'],
  dishwasher: ['Dishwasher point', 'Cold supply with valve, waste into the sink trap.'],
  washer: ['Washing machine point', 'Cold supply with valve, 50 mm standpipe waste.'],
}

export function computeBoq(r: ResolvedDesign): Boq {
  const lines: BoqLine[] = []
  const counters: Partial<Record<BoqTrade, number>> = {}
  const PREFIX: Record<BoqTrade, string> = { Electrical: 'EL', Plumbing: 'PL', Plastering: 'PS', Waterproofing: 'WP', Floors: 'FL', Paint: 'PT', Gypsum: 'GY', Aluminium: 'AL', Doors: 'DR', Kitchen: 'KT', Bathrooms: 'BT', AC: 'AC' }
  const add = (trade: BoqTrade, item: string, spec: string, qty: number, unit: BoqLine['unit'], rate: number, estimate: boolean, rooms: string[], catalogId: string | null = null) => {
    if (qty <= 0) return
    const n = (counters[trade] = (counters[trade] ?? 0) + 1)
    // Totals come from the printed quantity and rate, so every line checks out on paper.
    const q = r1(qty)
    const rt = Math.round(rate)
    lines.push({ code: `${PREFIX[trade]}-${String(n).padStart(2, '0')}`, trade, item, spec, qty: q, unit, materialRate: rt, materialTotal: Math.round(q * rt), labourRate: null, estimate, catalogId, rooms })
  }
  const grade = r.design.grade
  const gm = GM[grade]
  const points = servicePoints(r)
  const count = countPoints(points)
  const roomsOf = (kind: PointKind) => [...new Set(points.filter((p) => p.kind === kind).map((p) => p.roomId))]

  // ── Electrical ──
  for (const kind of ['panel', 'light', 'pendant', 'wall_light', 'spot', 'socket', 'socket_counter', 'socket_appliance', 'cooker', 'shaver', 'switch', 'data', 'tv', 'heater'] as PointKind[]) {
    const n = count[kind]
    if (!n) continue
    const ref = REF.point[POINT_REF[kind] ?? 'socket']
    const dev = DEVICE_OF[kind] ? DEVICES.modules[DEVICE_OF[kind]!] : null
    const frame = DEVICES.frames[grade]
    const label = points.find((p) => p.kind === kind)!.label
    if (dev && frame) {
      // Rough-in by the electrician; the device is a named product the owner can buy.
      add('Electrical', `${label}: rough-in`, `${POINT_SPEC[kind] ?? ''} Box, conduit and cable to the point; device below.`.trim(), n, 'point', ref * gm * ROUGH_IN, true, roomsOf(kind))
      // A double socket is two modules in one frame.
      const mods = kind === 'socket' || kind === 'socket_counter' ? 2 : 1
      add('Electrical', `${label}: device`, `${mods > 1 ? `${mods} × ` : ''}${dev.title} with ${frame.title} (${DEVICES.retailer}).`, n, 'no.', mods * dev.price + frame.price, false, roomsOf(kind))
    } else {
      add('Electrical', label, POINT_SPEC[kind] ?? '', n, kind === 'panel' ? 'no.' : 'point', ref * gm, true, roomsOf(kind))
    }
  }
  const coveLm = points.filter((p) => p.kind === 'cove').reduce((s, p) => s + (p.meta?.length ?? 0), 0)
  add('Electrical', 'Cove LED strip', '24 V 3000 K LED strip in aluminium profile with diffuser, drivers in accessible positions.', coveLm, 'lm', REF.coveLm * gm, true, roomsOf('cove'))

  // ── Plumbing ──
  for (const kind of ['wc', 'basin', 'shattaf', 'shower', 'floor_drain', 'sink', 'dishwasher', 'washer'] as PointKind[]) {
    const n = count[kind]
    if (!n) continue
    const [item, spec] = PLUMB[kind]!
    add('Plumbing', item, spec, n, 'point', REF.plumbingPoint * gm, true, roomsOf(kind))
  }
  add('Plumbing', 'Water heater', 'Electric storage heater (50 L baths, 30 L kitchen), with safety valve.', count.heater ?? 0, 'no.', REF.heater * gm, true, roomsOf('heater'))
  add('Plumbing', 'Pressure test', 'Supply pipework tested at 10 bar for 24 h before walls close; certificate to owner.', 1, 'job', REF.pressureTest, true, ['home'])

  // ── Plastering, waterproofing, paint, floors, gypsum ──
  let plaster = 0
  let paint = 0
  const wetFloor: string[] = []
  let wetM2 = 0
  const floorByEntry = new Map<string, { e: CatalogEntry; m2: number; rooms: string[] }>()
  const ceilingByEntry = new Map<string, { e: CatalogEntry; m2: number; rooms: string[] }>()
  let skirting = 0
  const { walls, openings } = planGeometry(r.plan)
  for (const x of r.rooms) {
    const q = roomQuantities(r, x)
    plaster += q.m2Walls + q.m2Ceiling
    const wet = WET_ROOMS.includes(x.room.type)
    if (!wet) paint += q.m2Walls
    if (wet) { wetFloor.push(x.room.id); wetM2 += q.m2Floor + Math.min(2 * (x.room.w + x.room.h), 3.6) * 1.8 }
    const floor = x.finishes.floor ?? x.finishes.bedroom_floor ?? x.finishes.bath_floor
    if (floor) {
      const cur = floorByEntry.get(floor.id) ?? { e: floor, m2: 0, rooms: [] }
      cur.m2 += q.m2Floor
      cur.rooms.push(x.room.id)
      floorByEntry.set(floor.id, cur)
    }
    const ceiling = x.finishes.ceiling
    if (ceiling && !wet) {
      const cur = ceilingByEntry.get(ceiling.id) ?? { e: ceiling, m2: 0, rooms: [] }
      cur.m2 += q.m2Ceiling
      cur.rooms.push(x.room.id)
      ceilingByEntry.set(ceiling.id, cur)
    }
    if (!wet) {
      const doorWidths = openings.filter((o) => o.type === 'door' && walls.find((w) => w.id === o.wallId)?.rooms.includes(x.room.id)).reduce((s, o) => s + o.width, 0)
      skirting += roomPerimeter(x.room) - doorWidths
    }
  }
  add('Plastering', 'Wall and ceiling plaster', 'Cement plaster, 3 coats on mesh at junctions, flat to 3 mm over 2 m, corners with beads.', plaster, 'm2', REF.plaster, true, r.rooms.map((x) => x.room.id))
  add('Waterproofing', 'Wet-room waterproofing', 'Cementitious membrane, 2 coats with tape at corners; floors and 1.8 m up shower walls; 24 h flood test.', wetM2, 'm2', REF.waterproof, true, wetFloor)
  for (const { e, m2, rooms } of floorByEntry.values()) {
    add(WET_ROOMS.includes(r.rooms.find((x) => x.room.id === rooms[0])!.room.type) ? 'Bathrooms' : 'Floors', `Floor — ${e.name}`, `${e.description} Laid on levelled screed, 2 mm joints, 7–10% waste included.`, m2 * 1.08, 'm2', e.price_egp, e.unbound, rooms, e.id)
  }
  add('Floors', 'Skirting', 'Skirting to match the floor, 8 cm, mitred corners.', skirting, 'lm', REF.skirtingLm * gm, true, ['home'])
  const wallsFinish = r.rooms.find((x) => x.finishes.walls)?.finishes.walls
  add('Paint', `Walls — ${wallsFinish?.name ?? 'emulsion'}`, `${wallsFinish?.description ?? ''} Over 2 coats of putty and primer; sample approved on site first.`.trim(), paint, 'm2', (wallsFinish?.price_egp ?? 95) + REF.paintPrimer, wallsFinish?.unbound ?? true, ['home'], wallsFinish?.id ?? null)
  for (const { e, m2, rooms } of ceilingByEntry.values()) {
    add('Gypsum', `Ceiling — ${e.name}`, `${e.description} Moisture-resistant board in kitchens; access hatches for drivers and AC.`, m2, 'm2', e.price_egp, e.unbound, rooms, e.id)
  }

  // ── Aluminium (windows) ──
  const windows = openings.filter((o) => o.type === 'window')
  const winM2 = windows.reduce((s, o) => s + o.width * o.height, 0)
  add('Aluminium', 'Windows', `Thermal-break aluminium, double glazed, ${windows.length} openings per the dimensioned plan, sizes to be site-measured.`, winM2, 'm2', REF.windowM2[grade], true, ['home'])

  // ── Doors ──
  const leaves = openings.filter((o) => o.type === 'door' && o.width < ARCHWAY_WIDTH && walls.find((w) => w.id === o.wallId)!.rooms.length === 2)
  add('Doors', `Interior doors — ${r.doors.name}`, `${r.doors.description} Solid core, frame and architrave, 3 hinges, lever handle, magnetic stop.`, leaves.length, 'no.', r.doors.price_egp, r.doors.unbound, ['home'], r.doors.id)
  add('Doors', 'Apartment entrance door', `Security door, multi-point lock (${GRADE_LABEL[grade]}).`, 1, 'no.', REF.entryDoor[grade], true, ['home'])

  // ── Kitchen ──
  for (const x of r.rooms.filter((y) => y.room.type === 'kitchen')) {
    const q = roomQuantities(r, x)
    const upperLm = x.layout.fixtures.filter((f) => f.kind === 'kitchen_upper').reduce((s, f) => s + f.w, 0)
    const fr = x.finishes.kitchen_fronts
    const ct = x.finishes.kitchen_counter
    const sp = x.finishes.kitchen_backsplash
    if (fr) add('Kitchen', `Base units — ${fr.name}`, `${fr.description} 60 cm carcasses, soft-close, plinth, sink and hob cut-outs per the elevation.`, q.kitchenLm, 'lm', fr.price_egp, fr.unbound, [x.room.id], fr.id)
    add('Kitchen', 'Wall units', 'Matching wall units, 70 cm high, 35 cm deep, lift-up or hinged doors.', upperLm, 'lm', REF.kitchenUpperLm * gm, true, [x.room.id])
    if (ct) add('Kitchen', `Counter — ${ct.name}`, `${ct.description} 2–3 cm, sink and hob cut-outs, back upstand.`, q.kitchenLm, 'lm', ct.price_egp, ct.unbound, [x.room.id], ct.id)
    if (sp) add('Kitchen', `Splashback — ${sp.name}`, `${sp.description} Full height between counter and wall units.`, q.splashM2 * 1.1, 'm2', sp.price_egp, sp.unbound, [x.room.id], sp.id)
  }

  // ── Bathrooms ──
  const bathWalls = new Map<string, { e: CatalogEntry; m2: number; rooms: string[] }>()
  for (const x of r.rooms.filter((y) => WET_ROOMS.includes(y.room.type))) {
    const q = roomQuantities(r, x)
    const bw = x.finishes.bath_walls
    if (bw) {
      const cur = bathWalls.get(bw.id) ?? { e: bw, m2: 0, rooms: [] }
      cur.m2 += q.m2Walls
      cur.rooms.push(x.room.id)
      bathWalls.set(bw.id, cur)
    }
    const fit = x.finishes.bath_fittings
    if (fit) add('Bathrooms', `Sanitaryware — ${x.room.name}`, `${fit.name}: ${fit.description}`, 1, 'set', fit.price_egp, fit.unbound, [x.room.id], fit.id)
  }
  for (const { e, m2, rooms } of bathWalls.values()) add('Bathrooms', `Wall tiles — ${e.name}`, `${e.description} Full height, levelled, joints aligned with the floor.`, m2 * 1.1, 'm2', e.price_egp, e.unbound, rooms, e.id)

  // ── AC ──
  const acs = points.filter((p) => p.kind === 'ac')
  const byHp = new Map<number, string[]>()
  for (const p of acs) { const hp = p.meta?.hp ?? acCapacity(12); byHp.set(hp, [...(byHp.get(hp) ?? []), p.roomId]) }
  for (const [hp, rooms] of [...byHp].sort((a, b) => a[0] - b[0])) {
    add('AC', `Split unit ${hp} HP`, `Inverter split unit, ${hp} HP, indoor unit at 2.2 m opposite the window; outdoor unit on the facade bracket.`, rooms.length, 'no.', REF.acUnit[hp] ?? 30000, true, rooms)
  }
  add('AC', 'Copper piping and drains', 'Insulated copper pair, 4 m per unit average, condensate drain to the nearest waste with trap.', acs.length * 4, 'lm', REF.copperLm, true, ['home'])

  const byTrade = Object.fromEntries(BOQ_TRADES.map((t) => [t, lines.filter((l) => l.trade === t).reduce((s, l) => s + l.materialTotal, 0)])) as Record<BoqTrade, number>
  return { lines, byTrade, materialTotal: lines.reduce((s, l) => s + l.materialTotal, 0), points }
}

export const areaOf = (r: ResolvedDesign) => r.plan.rooms.reduce((s, x) => s + roomArea(x), 0)
