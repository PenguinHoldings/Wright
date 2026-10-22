/**
 * The unit book (docs/goal-unit-page.md §1, §4): a unit type at a tier, compiled into every decision
 * it takes to finish each living room and bedroom from core and shell — the shell work, the
 * furniture, the lighting and the finishing touches — each a real product with real alternatives,
 * plus labour as labelled market ranges. Furniture comes from the room's own layout and the look's
 * picks at the tier's grade; finishes from data/finishes.json.
 *
 * Kitchens and bathrooms are not in the book yet; the page says so instead of guessing.
 */
import finishesJson from '../../../data/finishes.json'
import { RATES } from '../bom'
import { CATALOG, OPEN, plan as getPlan, sized } from '../data'
import { ARCHWAY_WIDTH, footprint, planGeometry, roomArea, roomPerimeter, type Box } from '../geometry'
import { pieceFor, resolveDesign, type ResolvedRoom } from '../resolve'
import { sizedFor } from '../scene'
import { SLOT_LABEL, type CatalogEntry, type Design, type Grade, type Room, type RoomType, type Slot, type SlotPlacement } from '../types'
import { fitsEnvelope } from '../validate'
import type { Decision, FitNote, Footprint, Group, PriceLine, Option, Product, RoomBook, RoomOpening, Spend, UnitBook } from './book-types'
import { FinishFile, TIERS, type FinishDecision, type FinishProduct, type Tier } from './finish-types'

export const FINISHES = FinishFile.parse(finishesJson)
export const TIER_GRADE: Record<Tier, Grade> = { essential: 'lux', comfort: 'super_lux', premium: 'ultra_super_lux' }
const LOOK = 'sand-linen'
const WALL_HEIGHT = 2.9
const BOOKED: readonly RoomType[] = ['reception', 'living', 'master', 'bedroom', 'entrance', 'corridor']
const LIVING: readonly RoomType[] = ['reception', 'living', 'master', 'bedroom']
const LABOUR_BASIS = 'Market rate, Oct 2026 — to be replaced by 3 contractor quotes for this unit.'

const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100

// ─── Products ─────────────────────────────────────────────────────────────

const fromFinish = (f: FinishProduct): Product => ({
  id: f.product, name: f.name, brand: f.brand, store: f.store, url: f.url, image: f.image, price: f.price ?? 0, stock: f.stock, checked: f.checked,
})

const STORE_OF: Record<string, string> = { IKEA: 'IKEA', Ariika: 'Ariika' }
const fromEntry = (e: CatalogEntry): Product => ({
  id: e.id, name: e.name, brand: e.brand, store: STORE_OF[e.retailer ?? ''] ?? e.retailer ?? 'Store', url: e.url!, image: e.image,
  price: e.price_egp, stock: 'in', checked: e.source?.checked ?? FINISHES.checked[e.retailer ?? ''] ?? FINISHES.checked.IKEA!,
})

/** A decision's products: the tier's own first (its order is the default), then the other tiers'. */
function finishOptions(decision: FinishDecision, tier: Tier, keep: (f: FinishProduct) => boolean = () => true): FinishProduct[] {
  const all = FINISHES.products.filter((f) => f.decision === decision && keep(f))
  const own = all.filter((f) => f.tier === tier)
  const seen = new Set(own.map((f) => f.product))
  const others = TIERS.filter((t) => t !== tier).flatMap((t) => all.filter((f) => f.tier === t && !seen.has(f.product) && seen.add(f.product)))
  return [...own, ...others]
}

/** A priced line whose total is exactly the quantity and unit price it shows. */
const line = (label: string, product: Product | null, qty: number, unit: PriceLine['unit'], unitPrice: number, note?: string): PriceLine => {
  const q = r2(qty), p = Math.round(unitPrice)
  return { label, product, qty: q, unit, unitPrice: p, total: Math.round(q * p), ...(note ? { note } : {}) }
}

const range = (label: string, qty: number, unit: PriceLine['unit'], low: number, high: number, basis: string, product: Product | null = null): PriceLine => {
  const lo = Math.round(qty * low), hi = Math.round(qty * high)
  return { label, product, qty: r2(qty), unit, unitPrice: Math.round((low + high) / 2), total: Math.round((lo + hi) / 2), range: { low: lo, high: hi, basis } }
}

const option = (id: string, label: string, image: string | null, lines: PriceLine[], swatch?: string): Option =>
  ({ id, label, image, lines, total: lines.reduce((s, l) => s + l.total, 0), ...(swatch ? { swatch } : {}) })

const SHOWROOM = 'Order at a Cleopatra showroom: the online shop shows it out of stock for Cairo.'

// ─── Geometry ─────────────────────────────────────────────────────────────

interface Shape { area: number; perimeter: number; walls: number; longestWall: number; windows: number[]; doorWidths: number; leaves: number; openings: RoomOpening[] }

function shape(planId: string, room: Room): Shape {
  const plan = getPlan(planId)
  const { walls, openings } = planGeometry(plan)
  const mine = openings.filter((o) => walls.find((w) => w.id === o.wallId)?.rooms.includes(room.id))
  const area = roomArea(room)
  const perimeter = roomPerimeter(room)
  const openingArea = mine.reduce((s, o) => s + o.width * o.height, 0)
  const doors = mine.filter((o) => o.type === 'door')
  const out: RoomOpening[] = mine.map((o) => {
    const w = walls.find((x) => x.id === o.wallId)!
    const horizontal = w.start[1] === w.end[1]
    const c = horizontal ? w.start[0] + o.offset : w.start[1] + o.offset
    return horizontal
      ? { type: o.type, x0: r2(c - o.width / 2), y0: w.start[1], x1: r2(c + o.width / 2), y1: w.start[1] }
      : { type: o.type, x0: w.start[0], y0: r2(c - o.width / 2), x1: w.start[0], y1: r2(c + o.width / 2) }
  })
  return {
    area, perimeter, walls: Math.max(0, perimeter * WALL_HEIGHT - openingArea), longestWall: Math.max(room.w, room.h) * WALL_HEIGHT,
    windows: mine.filter((o) => o.type === 'window').map((o) => o.width),
    doorWidths: doors.reduce((s, o) => s + o.width, 0),
    leaves: doors.filter((o) => o.width < ARCHWAY_WIDTH).length,
    openings: out,
  }
}

// ─── Shell decisions ──────────────────────────────────────────────────────

/**
 * Real Jotun colours (Fenomastic, every one Shabana sells, checked 2026-10-22). The swatch is the median
 * of the colour square on Shabana's own product photo. Shabana's links use 552 for Breeze.
 */
const JOTUN = {
  milkyway: { id: 'milkyway-1832', name: 'Jotun Milkyway 1832', hex: '#E7DFCD', url: 'https://www.shabanastores.com/en/shop/paints/jotun-fenomastic-milkyway-1832-matte/' },
  limestone: { id: 'limestone-10341', name: 'Jotun Limestone 10341', hex: '#DAD2C7', url: 'https://www.shabanastores.com/en/shop/paints/jotun-fenomastic-limestone-10341-matte/' },
  vanilla: { id: 'vanilla-latte-1519', name: 'Jotun Vanilla Latte 1519', hex: '#E5DAC8', url: 'https://www.shabanastores.com/en/shop/paints/jotun-fenomastic-vanilla-latte-1519-matte/' },
  breeze: { id: 'breeze-0552', name: 'Jotun Breeze 0552', hex: '#E2DBD1', url: 'https://www.shabanastores.com/en/shop/paints/jotun-fenomastic-breeze-552-matte/' },
  twilight: { id: 'twilight-9904', name: 'Jotun Twilight 9904', hex: '#E1E1DD', url: 'https://www.shabanastores.com/en/shop/paints/jotun-fenomastic-twilight-9904-matte/' },
  soul: { id: 'soul-1625', name: 'Jotun Soul 1625', hex: '#ECE8D7', url: 'https://www.shabanastores.com/en/shop/paints/jotun-fenomastic-soul-1625-silk/' },
  bamboo: { id: 'bamboo-0274', name: 'Jotun Bamboo 0274', hex: '#D7C088', url: 'https://www.shabanastores.com/en/shop/paints/jotun-fenomastic-bamboo-0274-matte/' },
}
/** Wall colours: the light ones, in the order links have always numbered them (new ones go last). */
const COLOURS = [JOTUN.milkyway, JOTUN.limestone, JOTUN.vanilla, JOTUN.breeze, JOTUN.twilight, JOTUN.soul]
/** The feature wall's colour: the one deep colour first, then the light ones as a quieter contrast. */
const ACCENTS = [JOTUN.bamboo, JOTUN.twilight, JOTUN.breeze, JOTUN.limestone, JOTUN.vanilla, JOTUN.milkyway, JOTUN.soul]

function shellDecisions(room: Room, s: Shape, tier: Tier): Decision[] {
  const out: Decision[] = []
  const k = (name: string) => `${room.id}.${name}`
  const push = (key: string, group: Group, trade: Spend, label: string, detail: [string, Record<string, number>], options: Option[], chosen = 0) => {
    if (options.length) out.push({ key: k(key), kind: key, group, trade, label, detail: { key: detail[0], vars: detail[1] }, chosen: Math.min(chosen, options.length - 1), options })
  }

  // Floor, and skirting cut from a tile (10 cm strips, 10% for cuts).
  const tiles = finishOptions('floor', tier)
  const floorQty = s.area * 1.07
  push('floor', 'shell', 'shell', 'Floor', ['floor', { area: r1(s.area) }], tiles.map((f) =>
    option(f.product, f.name, f.image, [line('Floor tiles', fromFinish(f), floorQty, 'm²', f.price!, f.stock === 'showroom' ? SHOWROOM : undefined)])))
  const lm = Math.max(0, s.perimeter - s.doorWidths)
  push('skirting', 'shell', 'shell', 'Skirting', ['skirting', { lm: r1(lm) }], tiles.map((f) =>
    option(f.product, `${f.name}, cut 10 cm`, f.image, [line('Skirting strips', fromFinish(f), lm, 'lm', f.price! * 0.1 * 1.1, 'Cut from the same tile as the floor')])))

  // Walls: emulsion, two coats (about 10 m² per litre per coat).
  const litres = s.walls / 5
  push('walls', 'shell', 'shell', 'Wall paint', ['walls', { area: r1(s.walls) }], finishOptions('walls', tier).map((f) =>
    option(f.product, f.name, f.image, [line('Paint', fromFinish(f), litres, 'L', f.price! / f.litres!, `${f.litres} L cans`)])))
  push('colour', 'shell', 'shell', 'Wall colour', ['colour', {}], COLOURS.map((c) => option(c.id, c.name, null, [], c.hex)), tier === 'premium' ? 2 : tier === 'comfort' ? 1 : 0)

  if (LIVING.includes(room.type)) {
    const area = s.longestWall
    const features = finishOptions('feature_wall', tier)
    push('feature', 'shell', 'shell', 'Feature wall', ['feature', { area: r1(area) }], [
      option('none', 'No feature wall', null, []),
      ...features.map((f) => option(f.product, f.name, f.image, [line('Feature paint', fromFinish(f), area / (f.coverage ?? 5), 'L', f.price! / f.litres!, `${f.litres} L cans`)])),
    ], tier === 'essential' ? 0 : 1)
    push('accent', 'shell', 'shell', 'Accent colour', ['accent', {}], ACCENTS.map((c) => option(c.id, c.name, null, [], c.hex)))
  }

  // Gypsum ceiling: a specified board, priced installed (no online price exists), plus a cove strip.
  const knauf = FINISHES.products.filter((f) => f.decision === 'ceiling')
  const strip = FINISHES.products.find((f) => f.decision === 'cove')
  const ceiling = (t: Tier, label: string, cove: boolean) => {
    const f = knauf.find((x) => x.tier === t)!
    const lines = [range('Gypsum ceiling, installed', s.area, 'm²', f.installed!.low, f.installed!.high, f.installed!.basis, fromFinish(f))]
    if (cove && strip) lines.push(line('LED strip for the light cove', fromFinish(strip), s.perimeter, 'piece', strip.price!, '1 m lengths'))
    return option(`ceiling-${t}`, label, null, lines)
  }
  const ceilingPaint = finishOptions('walls', tier)[0]!
  push('ceiling', 'shell', 'shell', 'Ceiling', ['ceiling', { area: r1(s.area) }], [
    option('painted', 'No gypsum: the concrete slab, plastered and painted', null, [line('Ceiling paint', fromFinish(ceilingPaint), s.area / 5, 'L', ceilingPaint.price! / ceilingPaint.litres!, 'Plastering is in the labour')]),
    ceiling('essential', 'Flat gypsum ceiling', false),
    ceiling('comfort', 'Gypsum drop with a light cove', true),
    ceiling('premium', 'Stepped gypsum ceiling with a light cove', true),
  ], TIERS.indexOf(tier) + 1)

  // Ceiling lights: closer together as the tier rises. Downlights, or black spot frames fitted with a GU10 lamp.
  const spots = Math.max(2, Math.ceil(s.area / { essential: 4, comfort: 3, premium: 2.5 }[tier]))
  const spotProducts = finishOptions('spots', tier)
  const lamp = spotProducts.find((f) => f.role === 'lamp')
  push('spots', 'lighting', 'lighting', 'Ceiling lights', ['spots', { n: spots }], [
    ...spotProducts.filter((f) => !f.role).map((f) => option(f.product, f.name, f.image, [line('Downlights', fromFinish(f), spots, 'piece', f.price!)])),
    ...(lamp ? spotProducts.filter((f) => f.role === 'frame').map((f) => {
      const frames = Math.ceil(spots / (f.pieces ?? 1))
      return option(`${f.product}+${lamp.product}`, `${f.name} + ${lamp.brand} GU10`, f.image, [
        line('Spot frames', fromFinish(f), frames, 'piece', f.price!), line('GU10 lamps', fromFinish(lamp), frames * (f.pieces ?? 1), 'piece', lamp.price!),
      ])
    }) : []),
  ])

  // Switches and sockets: one collection, switch and socket modules.
  const points = { reception: [6, 8], living: [5, 7], master: [4, 6], bedroom: [3, 5], entrance: [2, 1], corridor: [3, 1] }[room.type as 'reception'] ?? [2, 2]
  const switches = finishOptions('switches', tier)
  const sets = [...new Set(switches.map((f) => f.set!))]
  push('switches', 'shell', 'climate', 'Switches & sockets', ['switches', { switches: points[0]!, sockets: points[1]! }], sets.map((set) => {
    const sw = switches.find((f) => f.set === set && f.role === 'switch'), so = switches.find((f) => f.set === set && f.role === 'socket')
    return sw && so ? option(set, set, sw.image, [
      line('Switches', fromFinish(sw), points[0]!, 'piece', sw.price!), line('Sockets', fromFinish(so), points[1]!, 'piece', so.price!),
    ]) : null
  }).filter((o): o is Option => !!o))

  if (LIVING.includes(room.type)) {
    // Air-conditioning: capacity by floor area; very large rooms get two units.
    const units = s.area > 45 ? 2 : 1
    const per = s.area / units
    const hp = per <= 18 ? 1.5 : per <= 28 ? 2.25 : 3
    const sizeUp = (h: number) => (h === 1.5 ? 2.25 : 3)
    const acs = [
      ...finishOptions('ac', tier, (f) => f.hp === hp).map((f) => ({ f, n: units, note: undefined as string | undefined })),
      ...(hp < 3 ? finishOptions('ac', tier, (f) => f.hp === sizeUp(hp)).map((f) => ({ f, n: units, note: 'One size up: cools faster, costs more' })) : []),
      ...(hp >= 2.25 ? finishOptions('ac', tier, (f) => f.hp === 1.5).slice(0, 3).map((f) => ({ f, n: units * 2, note: 'Two smaller units instead of one' })) : []),
    ]
    push('ac', 'shell', 'climate', 'Air-conditioning', ['ac', { units, hp }], acs.map(({ f, n, note }) =>
      option(`${f.product}x${n}`, n !== units ? `${n} × ${f.name}` : f.name, f.image, [line(`Split AC, ${f.hp} hp`, fromFinish(f), n, 'piece', f.price!, note)])))

    if (s.windows.length) {
      const width = s.windows.reduce((a, b) => a + b, 0)
      push('curtains', 'touches', 'shell', 'Curtains', ['curtains', { n: s.windows.length, width: r1(width) }], finishOptions('curtains', tier).map((f) => {
        const panels = s.windows.reduce((n, w) => n + Math.ceil((w * 2) / f.panelWidth!), 0)
        const packs = Math.ceil(panels / (f.pieces ?? 1))
        return option(f.product, f.name, f.image, [line('Curtains', fromFinish(f), packs, f.unit === 'pair' ? 'pair' : 'piece', f.price!, 'Rod not included')])
      }))
    }
  }

  if (LIVING.includes(room.type)) {
    const n = room.type === 'reception' || room.type === 'living' ? 2 : 1
    push('plants', 'touches', 'furniture', 'Plants', ['plants', { n }], finishOptions('plants', tier).map((f) =>
      option(f.product, f.name, f.image, [line('Plants', fromFinish(f), n, 'piece', f.price!, 'Artificial: no watering, no light needed')])))
  }

  if ((room.type === 'bedroom' || room.type === 'master') && s.leaves) {
    push('door', 'shell', 'shell', 'Door', ['door', {}], finishOptions('doors', tier).map((f) =>
      option(f.product, f.name, f.image, [line('Interior door', fromFinish(f), 1, 'piece', f.price!)])))
  }
  return out
}

// ─── Furniture ────────────────────────────────────────────────────────────

const GROUP_OF: Partial<Record<Slot, Group>> = { pendant: 'lighting', floor_lamp: 'lighting', rug: 'touches', wall_art: 'touches' }
const TRADE_OF: Partial<Record<Slot, Spend>> = { pendant: 'lighting', floor_lamp: 'lighting' }
const POOL = [...CATALOG, ...OPEN].filter((e) => e.kind === 'furniture' && !e.unbound && e.price_egp > 0 && !!e.url && !!e.image)

function priced(e: CatalogEntry, slot: Slot, ps: SlotPlacement[]): { unit: number; size: string } {
  const { dims, factor } = sizedFor(e, slot, ps[0]!.envelope)
  const resized = factor !== 1 || !!e.sizes
  return { unit: Math.round(e.price_egp * factor), size: resized ? ` (${Math.round(dims.w * 100)}×${Math.round(dims.d * 100)} cm)` : '' }
}

/** Real pieces that fit every placement of the slot: the tier's grade first, closest in price to the pick. */
/** Pieces that do the same job in the same place (a sideboard or chest where a dresser stands). */
const AKIN: Partial<Record<Slot, Slot[]>> = { dresser: ['sideboard'], console: ['sideboard', 'side_table'], media_unit: ['sideboard'], lounge_chair: ['armchair'], armchair: ['lounge_chair'], nightstand: ['side_table'] }

export function furnitureCandidates(slot: Slot, ps: SlotPlacement[], grade: Grade, near: number): CatalogEntry[] {
  const kinds = [slot, ...(AKIN[slot] ?? [])]
  const fits = POOL.filter((e) => kinds.includes(e.category as Slot) && ps.every((p) => fitsEnvelope(sized(e), { ...p, slot: e.category as Slot })))
  const rank = (e: CatalogEntry) => (e.category === slot ? 0 : 2) + (e.grade === grade ? 0 : 1)
  return fits.sort((a, b) => rank(a) - rank(b) || Math.abs(a.price_egp - near) - Math.abs(b.price_egp - near) || a.id.localeCompare(b.id))
}

function furnitureDecisions(x: ResolvedRoom, grade: Grade): { decisions: Decision[]; picks: Map<Slot, CatalogEntry> } {
  const bySlot = new Map<Slot, SlotPlacement[]>()
  for (const p of x.layout.placements) bySlot.set(p.slot, [...(bySlot.get(p.slot) ?? []), p])
  const decisions: Decision[] = []
  const picks = new Map<Slot, CatalogEntry>()
  for (const [slot, ps] of bySlot) {
    const look = pieceFor(x, ps[0]!)
    const usable = look && !look.unbound && look.url && look.image && ps.every((p) => fitsEnvelope(sized(look), p)) ? look : undefined
    const candidates = furnitureCandidates(slot, ps, grade, look?.price_egp ?? 0)
    const first = usable ?? candidates[0]
    if (!first) continue // no real product fits this place: left out rather than invented
    const others = candidates.filter((e) => e.id !== first.id && e.source?.sku !== first.source?.sku)
    const unique: CatalogEntry[] = []
    for (const e of others) if (!unique.some((u) => u.source?.sku === e.source?.sku) && unique.length < 5) unique.push(e)
    const options = [first, ...unique].map((e) => {
      const { unit, size } = priced(e, slot, ps)
      const { dims } = sizedFor(sized(e), slot, ps[0]!.envelope)
      return { ...option(e.id, `${e.name}${size}`, e.image, [line(SLOT_LABEL[slot], fromEntry(e), ps.length, 'piece', unit)]), size: { w: r2(dims.w), d: r2(dims.d) } }
    })
    picks.set(slot, first)
    decisions.push({
      key: `${x.room.id}.${slot}`, group: GROUP_OF[slot] ?? 'furniture', trade: TRADE_OF[slot] ?? 'furniture',
      kind: slot, label: SLOT_LABEL[slot], detail: ps.length > 1 ? { key: 'pieces', vars: { n: ps.length } } : { key: 'upto', vars: { cm: Math.round(ps[0]!.envelope.w * 100) } }, chosen: 0, options,
    })
  }
  const ORDER: Group[] = ['furniture', 'lighting', 'touches']
  decisions.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group))
  return { decisions, picks }
}

// ─── Labour ───────────────────────────────────────────────────────────────

function labourDecision(room: Room, s: Shape, grade: Grade, acUnits: number): Decision {
  const band = (n: number) => [n * 0.8, n * 1.2] as const
  const lines = [
    range('Tiling and skirting', s.area, 'm²', ...band(RATES.tiling![grade]), LABOUR_BASIS),
    range('Painting, putty and primer', s.walls, 'm²', ...band(RATES.painting![grade]), LABOUR_BASIS),
    range('Electrical: wiring, points and lights', s.area, 'm²', ...band(RATES.electrical![grade]), LABOUR_BASIS),
  ]
  if (acUnits) lines.push(range('AC installation, copper piping and drain', acUnits, 'piece', 1500, 3000, LABOUR_BASIS))
  return { key: `${room.id}.labour`, kind: 'labour', group: 'labour', trade: 'labour', label: 'Labour', detail: { key: 'labour', vars: {} }, chosen: 0, options: [option('labour', 'Labour', null, lines)] }
}

// ─── Fit ──────────────────────────────────────────────────────────────────

const gap = (a: Box, b: Box) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1)
const PAIRS_OK = new Set(['sofa|coffee_table', 'coffee_table|sofa', 'dining_chair|dining_table', 'dining_table|dining_chair', 'bed|nightstand', 'nightstand|bed', 'armchair|side_table', 'side_table|armchair', 'lounge_chair|side_table', 'side_table|lounge_chair', 'sofa|side_table', 'side_table|sofa', 'dining_chair|dining_chair', 'armchair|coffee_table', 'coffee_table|armchair', 'lounge_chair|coffee_table', 'coffee_table|lounge_chair', 'desk|dining_chair'])

const USED_FROM_FRONT = new Set(['bed', 'wardrobe', 'dresser', 'desk', 'sideboard', 'media_unit', 'console'])

function fit(room: Room, fps: Footprint[]): FitNote[] {
  const solid = fps.filter((f) => !['rug', 'wall_art', 'pendant'].includes(f.slot))
  const boxes = solid.map((f) => ({ f, b: footprint([f.x, f.y], f.rot, f.w, f.d) }))
  const notes: FitNote[] = []
  const sofa = boxes.find((x) => x.f.slot === 'sofa'), table = boxes.find((x) => x.f.slot === 'coffee_table')
  if (sofa && table) {
    const g = gap(sofa.b, table.b)
    notes.push({ level: g < 0.3 ? 'tight' : 'ok', kind: 'sofa-table', cm: Math.round(Math.max(0, g) * 100) })
  }
  // The walkway that matters: the clear space in front of each piece you stand at to use (the bed's
  // foot, a wardrobe's doors, a desk), up to the next piece or the wall. 60 cm is the comfortable least.
  let front: { g: number; a: string; b: string } | null = null
  for (const A of boxes) {
    if (!USED_FROM_FRONT.has(A.f.slot)) continue
    const k = ((Math.round(A.f.rot) % 360) + 360) % 360
    const ax = k === 90 || k === 270 // faces along x
    const sign = k === 0 || k === 90 ? 1 : -1
    const face = ax ? (sign > 0 ? A.b.x1 : A.b.x0) : (sign > 0 ? A.b.y1 : A.b.y0)
    const wall = ax ? (sign > 0 ? room.x + room.w : room.x) : (sign > 0 ? room.y + room.h : room.y)
    let best = { g: Math.abs(wall - face), b: 'wall' }
    for (const B of boxes) {
      if (B === A || PAIRS_OK.has(`${A.f.slot}|${B.f.slot}`)) continue
      const across = ax ? Math.min(A.b.y1, B.b.y1) - Math.max(A.b.y0, B.b.y0) : Math.min(A.b.x1, B.b.x1) - Math.max(A.b.x0, B.b.x0)
      if (across <= 0.1) continue // a corner clipping the edge does not block it
      const near = ax ? (sign > 0 ? B.b.x0 : B.b.x1) : (sign > 0 ? B.b.y0 : B.b.y1)
      const g = (near - face) * sign
      if (g > -0.02 && g < best.g) best = { g: Math.max(0, g), b: B.f.slot }
    }
    if (!front || best.g < front.g) front = { g: best.g, a: A.f.slot, b: best.b }
  }
  if (front) notes.push({ level: front.g < 0.6 ? 'tight' : 'ok', kind: 'walkway', cm: Math.round(front.g * 100), a: front.a, b: front.b })
  const outside = boxes.filter(({ b }) => b.x0 < room.x - 0.02 || b.x1 > room.x + room.w + 0.02 || b.y0 < room.y - 0.02 || b.y1 > room.y + room.h + 0.02)
  if (outside.length) notes.push({ level: 'blocked', kind: 'outside', n: outside.length, a: outside[0]!.f.slot })
  else if (boxes.length) notes.push({ level: 'ok', kind: 'all-fit', n: boxes.length })
  return notes
}

/** Per store, the oldest date any product in the book was checked: what "Prices checked" may claim. */
function checkedByStore(rooms: RoomBook[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const r of rooms) for (const d of r.decisions) for (const o of d.options) for (const l of o.lines) {
    const p = l.product
    if (p && (!out[p.store] || p.checked < out[p.store]!)) out[p.store] = p.checked
  }
  return out
}

// ─── The book ─────────────────────────────────────────────────────────────

/** The design a unit's book is compiled from: the room layouts and look picks its 3D shares (unit/scene.ts). */
export const bookDesign = (planId: string, tier: Tier): Design =>
  ({ version: 1, plan: planId, look: LOOK, grade: TIER_GRADE[tier], budget_egp: null, finishes: {}, rooms: {} })

export function unitBook(planId: string, tier: Tier): UnitBook {
  const plan = getPlan(planId)
  const grade = TIER_GRADE[tier]
  const resolved = resolveDesign(bookDesign(planId, tier))
  const rooms: RoomBook[] = []
  for (const x of resolved.rooms) {
    const room = x.room
    if (!BOOKED.includes(room.type)) continue
    const s = shape(planId, room)
    const shell = shellDecisions(room, s, tier)
    const { decisions: furniture, picks } = furnitureDecisions(x, grade)
    const ac = shell.find((d) => d.key.endsWith('.ac'))
    const acUnits = ac ? ac.options[0]!.lines[0]!.qty : 0
    const footprints: Footprint[] = x.layout.placements.map((p) => {
      const e = picks.get(p.slot)
      const dims = e ? sizedFor(sized(e), p.slot, p.envelope).dims : { w: p.envelope.w, d: p.envelope.d }
      return { slot: p.slot, label: SLOT_LABEL[p.slot], x: r2(p.at[0]), y: r2(p.at[1]), w: r2(dims.w), d: r2(dims.d), rot: p.rot, image: e?.image ?? null, envelope: { w: r2(p.envelope.w), d: r2(p.envelope.d) } }
    })
    rooms.push({
      id: room.id, name: room.name, type: room.type, area: r1(s.area), x: room.x, y: room.y, w: room.w, h: room.h,
      decisions: [...shell, ...furniture, labourDecision(room, s, grade, acUnits)],
      footprints, openings: s.openings, fit: fit(room, footprints),
    })
  }
  const ORDER: RoomType[] = ['reception', 'living', 'master', 'bedroom', 'entrance', 'corridor']
  rooms.sort((a, b) => ORDER.indexOf(a.type as RoomType) - ORDER.indexOf(b.type as RoomType))
  return {
    planId, tier, area: r1(plan.rooms.reduce((n, r) => n + roomArea(r), 0)), rooms,
    excluded: plan.rooms.filter((r) => !BOOKED.includes(r.type) && r.type !== 'utility').map((r) => ({ id: r.id, name: r.name, type: r.type })),
    outline: plan.rooms.map((r) => ({ id: r.id, name: r.name, type: r.type, x: r.x, y: r.y, w: r.w, h: r.h })),
    checked: checkedByStore(rooms),
  }
}
