/**
 * A room of the unit book in 3D (docs/goal-unit-3d.md): the scene the light viewer draws, built from
 * the same resolved design as the book, with one look per option of every decision. The 3D shows
 * what the receipt prices and nothing else; rooms the book leaves out stand bare.
 */
import looksJson from '../../../data/unit-looks.json'
import { ARCHWAY_WIDTH, footprint, planGeometry, type PlacedOpening, type WallSegment } from '../geometry'
import { maybeEntry, sized } from '../data'
import { styleRooms } from '../decor'
import { GENERATED, generatedKey } from '../library'
import { resolveDesign, type ResolvedDesign, type ResolvedRoom } from '../resolve'
import { compileScene, roomItems, type SceneModel } from '../scene'
import { WET_ROOMS, type CatalogEntry, type MaterialSpec, type Room, type Vec2 } from '../types'
import { chosenOption, type Choices, type Decision, type Option, type RoomBook, type UnitBook } from './book-types'
import { bookDesign, FINISHES } from './book'
import type { Tier } from './finish-types'
import type { CeilingStyle, OptionLook, RoomScene, SpotStyle, WallFace } from './scene-types'

/** Colours measured from the store photos (engine/scripts/unit-looks.ts). */
const MEASURED = looksJson as Record<string, string>
/** What core and shell looks like: grey plaster walls and ceiling, a screed floor. */
const BARE_WALL: MaterialSpec = { color: '#B7B2A9', roughness: 0.95, metalness: 0 }
const BARE_FLOOR: MaterialSpec = { color: '#8F8B84', roughness: 0.95, metalness: 0 }
const CEILINGS: Record<string, CeilingStyle> = { painted: 'slab', 'ceiling-essential': 'flat', 'ceiling-comfort': 'cove', 'ceiling-premium': 'stepped' }
/** A split unit's indoor head is about this wide, by capacity. */
const AC_WIDTH: Record<number, number> = { 1.5: 0.8, 2.25: 0.95, 3: 1.05 }

const r2 = (n: number) => Math.round(n * 100) / 100
const finish = (product: string) => FINISHES.products.find((f) => f.product === product)

/** The room's scene for the unit page: the shell dressed as chosen elsewhere, this room's options as looks. */
export function unitRoomScene(book: UnitBook, roomId: string, choices: Choices = {}): RoomScene {
  const rb = book.rooms.find((r) => r.id === roomId)
  if (!rb) throw new Error(`Room ${roomId} is not in the book`)
  const r = resolveDesign(bookDesign(book.planId, book.tier as Tier))
  const x = r.rooms.find((y) => y.room.id === roomId)!
  const room = x.room
  const full = compileScene(r)
  const { walls, openings } = planGeometry(r.plan)

  // The other rooms: dressed in their chosen floor and colour, or bare when the book leaves them out.
  const booked = new Map(book.rooms.map((b) => [b.id, b]))
  const dressOf = (id: string) => {
    const b = booked.get(id)
    if (!b) return { floor: BARE_FLOOR, wall: BARE_WALL }
    const pick = (kind: string) => { const d = b.decisions.find((y) => y.kind === kind); return d ? chosenOption(d, choices) : undefined }
    const floor = pick('floor'), colour = pick('colour'), paint = pick('walls')
    return {
      floor: floor ? floorLook(floor).material : null,
      wall: colour?.swatch ? { color: colour.swatch, roughness: paint ? paintRoughness(paint) : 0.9, metalness: 0 } : null,
    }
  }
  const dressed = (ref: SceneModel['walls'][number]['left']) => {
    if (!ref || ref.roomId === roomId) return ref
    const w = dressOf(ref.roomId).wall
    return w ? { ...ref, material: { ...ref.material, ...w } } : ref
  }
  const base: SceneModel = {
    ...full,
    walls: full.walls.map((w) => ({ ...w, left: dressed(w.left), right: dressed(w.right) })),
    zones: full.zones.map((z) => {
      if (z.roomId === roomId) return z
      const d = dressOf(z.roomId)
      return { ...z, floor: d.floor ? { ...z.floor, material: d.floor } : z.floor, ...(booked.has(z.roomId) ? {} : { ceiling: { ...z.ceiling, material: BARE_WALL } }) }
    }),
    items: [], fixtures: [], lights: [],
    // The view out of the windows stays; the styling the book doesn't price goes.
    decor: full.decor.filter((d) => d.roomId === 'outside'),
  }

  const faces: WallFace[] = full.walls.flatMap((w) => [
    ...(w.left?.roomId === roomId ? [{ wallId: w.id, side: 'left' as const }] : []),
    ...(w.right?.roomId === roomId ? [{ wallId: w.id, side: 'right' as const }] : []),
  ])
  const mine = openings.filter((o) => walls.find((w) => w.id === o.wallId)?.rooms.includes(roomId))
  const looks: Record<string, OptionLook[]> = {}
  const defaults: Record<string, number> = {}
  for (const d of rb.decisions) {
    defaults[d.key] = d.chosen
    looks[d.key] = d.options.map((o) => lookFor(d, o, { r, x, room, mine, walls, pieces: rb.footprints }))
  }

  const door = doorLeaf(room, mine, walls, r)
  return {
    roomId, base, looks, defaults, faces,
    feature: featureFaces(x, faces, full),
    curtains: full.decor.filter((d) => d.roomId === roomId && d.kind === 'curtain'),
    door: rb.decisions.some((d) => d.kind === 'door') ? door : null,
    skirting: skirtingRuns(room, walls, openings),
    box: { x: room.x, y: room.y, w: room.w, h: room.h },
  }
}

interface Ctx { r: ResolvedDesign; x: ResolvedRoom; room: Room; mine: PlacedOpening[]; walls: WallSegment[]; pieces: RoomBook['footprints'] }

function lookFor(d: Decision, o: Option, c: Ctx): OptionLook {
  const qty = o.lines[0]?.qty ?? 0
  switch (d.kind) {
    case 'floor': return { kind: 'floor', ...floorLook(o) }
    case 'walls': return { kind: 'paint', roughness: paintRoughness(o) }
    case 'colour': return { kind: 'colour', color: o.swatch! }
    case 'feature': return { kind: 'feature', on: o.id !== 'none' }
    case 'accent': return { kind: 'accent', color: o.swatch! }
    case 'ceiling': return { kind: 'ceiling', style: CEILINGS[o.id] ?? 'slab' }
    case 'spots': {
      const frame = o.id.includes('+') ? finish(o.id.split('+')[0]!) : undefined
      const style: SpotStyle = !frame ? 'down' : (frame.pieces ?? 1) > 1 ? 'frame2' : 'frame1'
      return { kind: 'spots', style, at: grid(c.room, qty) }
    }
    case 'ac': {
      const hp = finish(o.id.replace(/x\d+$/, ''))?.hp ?? 1.5
      return { kind: 'ac', units: acUnits(c.room, c.mine, c.walls, qty, AC_WIDTH[hp] ?? 0.9) }
    }
    case 'curtains': return { kind: 'curtains', color: MEASURED[o.id] ?? '#e9e2d6', sheer: /sheer|net/i.test(o.label) }
    case 'door': return { kind: 'door', color: MEASURED[o.id] ?? '#e8e4dc' }
    case 'plants': return { kind: 'plants', at: plantSpots(c, qty) }
  }
  if (d.group === 'furniture' || d.group === 'lighting' || d.group === 'touches') {
    const e = maybeEntry(o.id)
    if (!e) return { kind: 'none' }
    const piece = meshed(sized(e))
    const items = roomItems(c.r, c.x, (p) => (p.slot === d.kind ? piece : undefined))
    // A real bed frame comes bare: the bedding the scene makes for it (styling, but part of how a bed reads).
    const decor = d.kind === 'bed' ? styleRooms(c.r, items).filter((s) => s.kind === 'bedding') : []
    return { kind: 'items', slot: d.kind, items, decor }
  }
  return { kind: 'none' }
}

/**
 * A product with no store model takes the mesh made from its own photo (scripts/mesh/generate.py, only
 * those passed on review are in data/generated.json): its shape and colours rather than a plain shape.
 */
function meshed(e: CatalogEntry): CatalogEntry {
  if (e.asset) return e
  const k = generatedKey(e)
  return k && GENERATED[k] ? { ...e, asset: { kind: 'library', id: k } } : e
}

function floorLook(o: Option): { material: MaterialSpec; tile: { w: number; h: number } } {
  const f = finish(o.id)
  const [a = 60, b = 60] = (f?.size ?? '60×60').split(/[×x]/).map(Number)
  return {
    material: { color: MEASURED[o.id] ?? '#cfc8bc', roughness: /gloss/i.test(o.label) ? 0.15 : 0.55, metalness: 0 },
    tile: { w: a / 100, h: b / 100 },
  }
}

const paintRoughness = (o: Option) => (/semi gloss|gloss/i.test(o.label) ? 0.45 : 0.9)

/** `n` fittings evenly over the room, kept 70 cm off the walls (clear of a cove band). */
function grid(room: Room, n: number): Vec2[] {
  if (n <= 0) return []
  const inset = Math.min(0.7, room.w / 4, room.h / 4)
  const w = room.w - inset * 2, h = room.h - inset * 2
  const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * w) / Math.max(h, 0.1)))))
  const rows = Math.ceil(n / cols)
  const out: Vec2[] = []
  for (let i = 0; i < rows; i++) {
    const inRow = i < rows - 1 ? cols : n - cols * (rows - 1)
    const y = rows === 1 ? room.y + room.h / 2 : room.y + inset + (h * i) / (rows - 1)
    for (let j = 0; j < inRow; j++) out.push([r2(inRow === 1 ? room.x + room.w / 2 : room.x + inset + (w * j) / (inRow - 1)), r2(y)])
  }
  return out
}

interface Side { name: 'S' | 'N' | 'W' | 'E'; a: Vec2; b: Vec2; horizontal: boolean; at: number; inward: Vec2; rot: number }

function sides(room: Room): Side[] {
  const { x, y, w, h } = room
  return [
    { name: 'S', a: [x, y], b: [x + w, y], horizontal: true, at: y, inward: [0, 1], rot: 0 },
    { name: 'N', a: [x, y + h], b: [x + w, y + h], horizontal: true, at: y + h, inward: [0, -1], rot: 180 },
    { name: 'W', a: [x, y], b: [x, y + h], horizontal: false, at: x, inward: [1, 0], rot: 90 },
    { name: 'E', a: [x + w, y], b: [x + w, y + h], horizontal: false, at: x + w, inward: [-1, 0], rot: 270 },
  ]
}

const onSide = (s: Side, p: Vec2) => Math.abs((s.horizontal ? p[1] : p[0]) - s.at) < 0.02
const along = (s: Side, p: Vec2) => (s.horizontal ? p[0] : p[1])
const thickness = (s: Side, walls: WallSegment[], t: number) =>
  walls.find((w) => onSide(s, w.start) && onSide(s, w.end) && Math.min(along(s, w.start), along(s, w.end)) <= t + 0.01 && Math.max(along(s, w.start), along(s, w.end)) >= t - 0.01)?.thickness ?? 0.12

/** Split units high on the longest wall without a window, spaced along it and clear of the doors. */
function acUnits(room: Room, mine: PlacedOpening[], walls: WallSegment[], n: number, w: number): { at: Vec2; rot: number; w: number }[] {
  if (n <= 0) return []
  const len = (s: Side) => (s.horizontal ? room.w : room.h)
  const ranked = sides(room).filter((s) => !mine.some((o) => o.type === 'window' && onSide(s, o.at))).sort((a, b) => len(b) - len(a))
  const s = ranked[0] ?? sides(room).sort((a, b) => len(b) - len(a))[0]!
  const lo = along(s, s.a), L = len(s)
  const doors = mine.filter((o) => o.type === 'door' && onSide(s, o.at)).map((o) => [along(s, o.at) - o.width / 2 - 0.15, along(s, o.at) + o.width / 2 + 0.15] as const)
  const out: { at: Vec2; rot: number; w: number }[] = []
  for (let i = 0; i < n; i++) {
    let t = lo + (L * (i + 1)) / (n + 1)
    const hit = doors.find(([a, b]) => t + w / 2 > a && t - w / 2 < b)
    if (hit) t = hit[1] + w / 2 <= lo + L - 0.1 ? hit[1] + w / 2 : hit[0] - w / 2
    const off = thickness(s, walls, t) / 2 + 0.11
    const p: Vec2 = s.horizontal ? [t, s.at + s.inward[1] * off] : [s.at + s.inward[0] * off, t]
    out.push({ at: [r2(p[0]), r2(p[1])], rot: s.rot, w })
  }
  return out
}

/** Floor plants in the room's free corners first, then along its walls, clear of the doors and of each other. */
function plantSpots(c: Ctx, n: number): Vec2[] {
  if (n <= 0) return []
  const { room } = c
  // Each placement at its largest (the envelope), so a swap to a bigger piece never lands on a plant;
  // a room too full for that takes the pieces as chosen.
  const largest = c.x.layout.placements.filter((p) => p.elevation === 0 && p.slot !== 'rug').map((p) => footprint(p.at, p.rot, p.envelope.w + 0.05, p.envelope.d + 0.05))
  const chosen = c.pieces.filter((f) => !['rug', 'wall_art', 'pendant'].includes(f.slot)).map((f) => footprint([f.x, f.y], f.rot, f.w + 0.05, f.d + 0.05))
  // A door's swing: the square its leaf sweeps, on both sides of the wall, and a little beyond.
  const swings = c.mine.filter((o) => o.type === 'door').map((o) => {
    const w = c.walls.find((y) => y.id === o.wallId)!
    const reach = Math.min(o.width, 1) + 0.1
    return w.start[1] === w.end[1]
      ? { x0: o.at[0] - o.width / 2 - 0.05, x1: o.at[0] + o.width / 2 + 0.05, y0: o.at[1] - reach, y1: o.at[1] + reach }
      : { x0: o.at[0] - reach, x1: o.at[0] + reach, y0: o.at[1] - o.width / 2 - 0.05, y1: o.at[1] + o.width / 2 + 0.05 }
  })
  const i = 0.35
  const corners: Vec2[] = [[room.x + i, room.y + i], [room.x + room.w - i, room.y + i], [room.x + i, room.y + room.h - i], [room.x + room.w - i, room.y + room.h - i]]
  const ring: Vec2[] = []
  for (let t = i + 0.3; t < room.w - i - 0.2; t += 0.3) ring.push([room.x + t, room.y + i], [room.x + t, room.y + room.h - i])
  for (let t = i + 0.3; t < room.h - i - 0.2; t += 0.3) ring.push([room.x + i, room.y + t], [room.x + room.w - i, room.y + t])
  const out: Vec2[] = []
  for (const boxes of [largest, chosen]) {
    for (const p of [...corners, ...ring]) {
      if (out.length >= n) return out
      const b = footprint(p, 0, 0.5, 0.5)
      const blocked = [...boxes, ...swings].some((x) => Math.min(x.x1, b.x1) - Math.max(x.x0, b.x0) > 0 && Math.min(x.y1, b.y1) - Math.max(x.y0, b.y0) > 0)
      if (blocked || out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.9)) continue
      out.push([r2(p[0]), r2(p[1])])
    }
  }
  return out
}

/** The wall that takes the feature paint: a long side, the one behind the sofa or bed if that is one. */
function featureFaces(x: ResolvedRoom, faces: WallFace[], scene: SceneModel): WallFace[] {
  const room = x.room
  const long = sides(room).filter((s) => (room.w >= room.h ? s.horizontal : !s.horizontal))
  const hero = x.layout.placements.find((p) => p.slot === 'sofa') ?? x.layout.placements.find((p) => p.slot === 'bed')
  const back = hero ? ({ 0: 'S', 90: 'W', 180: 'N', 270: 'E' } as Record<number, string>)[((Math.round(hero.rot / 90) * 90) % 360 + 360) % 360] : undefined
  const solid = (s: Side) => {
    const ws = scene.walls.filter((w) => onSide(s, w.start) && onSide(s, w.end))
    const holes = scene.openings.filter((o) => ws.some((w) => w.id === o.wallId)).reduce((n, o) => n + o.width, 0)
    return (s.horizontal ? room.w : room.h) - holes
  }
  const side = long.find((s) => s.name === back) ?? long.sort((a, b) => solid(b) - solid(a))[0]!
  const lo = Math.min(along(side, side.a), along(side, side.b)), hi = Math.max(along(side, side.a), along(side, side.b))
  return faces.filter((f) => {
    const w = scene.walls.find((y) => y.id === f.wallId)!
    if (!onSide(side, w.start) || !onSide(side, w.end)) return false
    const a = Math.min(along(side, w.start), along(side, w.end)), b = Math.max(along(side, w.start), along(side, w.end))
    return Math.min(b, hi) - Math.max(a, lo) > 0.05
  })
}

/** The bedroom's own door: the leaf in its door opening (the one not into a bathroom), closed. */
function doorLeaf(room: Room, mine: PlacedOpening[], walls: WallSegment[], r: ResolvedDesign): RoomScene['door'] {
  const typeOf = (id: string) => r.plan.rooms.find((y) => y.id === id)?.type
  const leaves = mine.filter((o) => o.type === 'door' && o.width < ARCHWAY_WIDTH)
  const o = leaves.find((d) => !walls.find((w) => w.id === d.wallId)!.rooms.some((id) => id !== room.id && WET_ROOMS.includes(typeOf(id)!))) ?? leaves[0]
  if (!o) return null
  const w = walls.find((y) => y.id === o.wallId)!
  const horizontal = w.start[1] === w.end[1]
  return { at: o.at, rot: horizontal ? 0 : 90, w: r2(o.width - 0.06), h: Math.min(o.height, 2.15) }
}

/** Skirting along every wall face of the room, broken at its doors. */
function skirtingRuns(room: Room, walls: WallSegment[], openings: PlacedOpening[]): { a: Vec2; b: Vec2 }[] {
  const out: { a: Vec2; b: Vec2 }[] = []
  for (const s of sides(room)) {
    const segs = walls.filter((w) => w.rooms.includes(room.id) && onSide(s, w.start) && onSide(s, w.end))
    for (const w of segs) {
      const a0 = Math.max(Math.min(along(s, w.start), along(s, w.end)), along(s, s.a)), a1 = Math.min(Math.max(along(s, w.start), along(s, w.end)), along(s, s.b))
      if (a1 - a0 < 0.05) continue
      const cuts = openings.filter((o) => o.wallId === w.id && o.type === 'door').map((o) => [along(s, o.at) - o.width / 2, along(s, o.at) + o.width / 2] as const).sort((p, q) => p[0] - q[0])
      const off = w.thickness / 2 + 0.006
      const pt = (t: number): Vec2 => (s.horizontal ? [r2(t), r2(s.at + s.inward[1] * off)] : [r2(s.at + s.inward[0] * off), r2(t)])
      let t = a0
      for (const [c0, c1] of cuts) {
        if (c0 - t > 0.05) out.push({ a: pt(t), b: pt(Math.min(c0, a1)) })
        t = Math.max(t, c1)
      }
      if (a1 - t > 0.05) out.push({ a: pt(t), b: pt(a1) })
    }
  }
  return out
}
