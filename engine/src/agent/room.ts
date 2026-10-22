/**
 * The designer agent's room (docs/archive/designer-agent.md): the room as walls, openings and pieces, with
 * spatial verbs so the model says WHAT goes WHERE ("against the north wall, centred", "facing the
 * sofa at 2.2 m") and never does coordinate maths, and a checker that says exactly what is wrong
 * and by how much ("the armchair blocks the door swing by 18 cm", "walkway 52 cm, needs 75").
 *
 * Conventions: plan metres; the room is a rectangle; walls are N (top, +y), S, E, W; `rot` is the
 * heading of a piece's front, 0 = facing north (+y), 90 = east, 180 = south, 270 = west.
 */
import { doorSwing, footprint, overlapArea, planGeometry, type Box } from '../geometry'
import type { Plan, Room, Slot, SlotPlacement, Vec2 } from '../types'

export type Wall = 'N' | 'S' | 'E' | 'W'
export const WALLS: Wall[] = ['N', 'E', 'S', 'W']
/** Heading of a piece standing against a wall, facing into the room. */
export const FACING: Record<Wall, number> = { S: 0, N: 180, W: 90, E: 270 }

export interface Opening { kind: 'door' | 'window'; wall: Wall; from: number; to: number; sill: number; swing: Box[] }

export interface Piece {
  id: string
  slot: Slot
  entry: string
  name: string
  w: number
  d: number
  h: number
  at: Vec2
  rot: number
  elevation: number
}

export interface RoomWorld {
  plan: Plan
  room: Room
  openings: Opening[]
  pieces: Piece[]
}

const r2 = (n: number) => Math.round(n * 100) / 100
const cm = (m: number) => `${Math.round(m * 100)} cm`

/** Wall length and the coordinate "along" a wall (from its west end for N/S, south end for E/W). */
export const wallLength = (room: Room, wall: Wall) => (wall === 'N' || wall === 'S' ? room.w : room.h)

export function worldFor(plan: Plan, room: Room): RoomWorld {
  const { walls, openings } = planGeometry(plan)
  const out: Opening[] = []
  for (const o of openings) {
    const [x, y] = o.at
    const wall: Wall | null =
      Math.abs(y - room.y) < 0.01 && x > room.x - 0.01 && x < room.x + room.w + 0.01 ? 'S'
        : Math.abs(y - room.y - room.h) < 0.01 && x > room.x - 0.01 && x < room.x + room.w + 0.01 ? 'N'
          : Math.abs(x - room.x) < 0.01 && y > room.y - 0.01 && y < room.y + room.h + 0.01 ? 'W'
            : Math.abs(x - room.x - room.w) < 0.01 && y > room.y - 0.01 && y < room.y + room.h + 0.01 ? 'E' : null
    if (!wall) continue
    const t = wall === 'N' || wall === 'S' ? x - room.x : y - room.y
    const inside: Box = { x0: room.x, x1: room.x + room.w, y0: room.y, y1: room.y + room.h }
    const swing = o.type === 'door' ? doorSwing(o, walls.find((w) => w.id === o.wallId)!).filter((b) => overlapArea(b, inside) > 0.01) : []
    out.push({ kind: o.type, wall, from: r2(t - o.width / 2), to: r2(t + o.width / 2), sill: o.sill, swing })
  }
  return { plan, room, openings: out, pieces: [] }
}

// ─── Geometry of pieces ────────────────────────────────────────────────────

const rad = (deg: number) => (deg * Math.PI) / 180
/** Unit vector a piece faces. */
export const front = (rot: number): Vec2 => [r2(Math.sin(rad(rot))), r2(Math.cos(rad(rot)))]
/** Unit vector to a piece's right (as you face it from the front… i.e. its own right). */
const rightOf = (rot: number): Vec2 => [r2(Math.cos(rad(rot))), r2(-Math.sin(rad(rot)))]

/** A piece's footprint. Diagonal pieces (45°) take a conservative square. */
export function box(p: Pick<Piece, 'at' | 'rot' | 'w' | 'd'>): Box {
  const diag = Math.round(((p.rot % 90) + 90) % 90) !== 0
  if (diag) { const s = (p.w + p.d) / Math.SQRT2 / 2; return { x0: p.at[0] - s, x1: p.at[0] + s, y0: p.at[1] - s, y1: p.at[1] + s } }
  return footprint(p.at, p.rot, p.w, p.d)
}

/** Point on a wall's inner face at distance t along it, pushed `off` into the room. */
export function onWall(room: Room, wall: Wall, t: number, off: number): Vec2 {
  const { x, y, w, h } = room
  if (wall === 'S') return [x + t, y + off]
  if (wall === 'N') return [x + t, y + h - off]
  if (wall === 'W') return [x + off, y + t]
  return [x + w - off, y + t]
}

/** Which wall a point is nearest, and where along it. */
export function nearestWall(room: Room, at: Vec2): { wall: Wall; along: number; gap: number } {
  const d: Record<Wall, number> = { S: at[1] - room.y, N: room.y + room.h - at[1], W: at[0] - room.x, E: room.x + room.w - at[0] }
  const wall = (Object.keys(d) as Wall[]).sort((a, b) => d[a] - d[b])[0]!
  return { wall, along: r2(wall === 'N' || wall === 'S' ? at[0] - room.x : at[1] - room.y), gap: r2(d[wall]) }
}

/**
 * What may stand at a window: anything up to this height — a chair, a sofa, a low sideboard, a table
 * (designers put seats by windows); taller pieces block it. Above a high sill, the sill decides.
 */
const WINDOW_CLEAR = 1.1

/** Wall- and ceiling-hung slots: no floor footprint, placed at a height. */
export const HUNG: readonly Slot[] = ['wall_art', 'bath_mirror', 'pendant']
const onFloor = (p: Piece) => !HUNG.includes(p.slot) && p.slot !== 'rug' && p.elevation < 0.3

// ─── Where: the spatial verbs ──────────────────────────────────────────────

export type Along = 'centre' | 'start' | 'end' | number

/**
 * Where to put a piece, in a designer's words. Exactly one of:
 *  wall (+ along, gap) · facing (+ distance) · in_front_of (+ distance) · beside (+ side, gap)
 *  · corner · under_window · over · centre · at.
 */
export interface Where {
  /** A wall, or its role in this room: the focal wall, the main window wall, the entry wall, the one opposite the focal. */
  wall?: Wall | WallRole; along?: Along | 'seating' | 'dining'; gap?: number
  /** Free-standing at the centre of a zone (the dining table), parallel to the focal wall. */
  in_zone?: 'seating' | 'dining'
  /** Sideways shift (m) along the anchor's width, for pairs: two chairs facing a sofa at ±0.55. */
  offset?: number
  facing?: string; in_front_of?: string; distance?: number
  beside?: string; side?: 'left' | 'right'
  corner?: 'NE' | 'NW' | 'SE' | 'SW'
  under_window?: Wall
  over?: string
  centre?: boolean
  at?: Vec2
  rot?: number
  /** Turn to face this piece's centre (in 45° steps): a chair beside the coffee table, turned to it. */
  toward?: string
  elevation?: number
}

export type WallRole = 'focal' | 'window' | 'entry' | 'opposite'

/**
 * A room read the way a designer reads it on arrival: which wall is the natural focus (the
 * longest solid one), where the light and the way in are, and — in a long room — a seating end
 * (toward the light) and a dining end (toward the entry), measured along the focal wall.
 */
export function anchors(world: RoomWorld): { focal: Wall; window: Wall; entry: Wall; opposite: Wall; seating: number; dining: number; long: boolean; length: number; light: number; door: number } {
  const { room } = world
  const solid = (w: Wall) => wallLength(room, w) - world.openings.filter((o) => o.wall === w).reduce((t, o) => t + (o.to - o.from), 0)
  const entry = world.openings.find((o) => o.kind === 'door')?.wall ?? 'S'
  const glass = (w: Wall) => world.openings.filter((o) => o.wall === w && o.kind === 'window').reduce((t, o) => t + (o.to - o.from), 0)
  const window = [...WALLS].sort((a, b) => glass(b) - glass(a))[0]!
  const focal = [...WALLS].filter((w) => w !== entry).sort((a, b) => solid(b) - solid(a) || wallLength(room, b) - wallLength(room, a))[0]!
  const opposite = ({ N: 'S', S: 'N', E: 'W', W: 'E' } as const)[focal]
  const L = wallLength(room, focal)
  // Where along the focal wall the light falls, and where the entry is, in the same coordinate.
  const alongFocal = (o: Opening): number => {
    const mid = (o.from + o.to) / 2
    if (o.wall === focal || o.wall === opposite) return mid
    // A side wall: its near or far end of the focal axis.
    const sideAtStart = (focal === 'N' || focal === 'S') ? o.wall === 'W' : o.wall === 'S'
    return sideAtStart ? 0 : L
  }
  const wins = world.openings.filter((o) => o.kind === 'window')
  const light = wins.length ? wins.reduce((t, o) => t + alongFocal(o) * (o.to - o.from), 0) / wins.reduce((t, o) => t + (o.to - o.from), 0) : L / 2
  const door = world.openings.find((o) => o.kind === 'door')
  const doorT = door ? alongFocal(door) : L - light
  const long = L >= 6.5
  // Seating toward the light unless the entry sits there too; dining at the other end.
  const seatStart = Math.abs(light - 0) + Math.abs(doorT - L) <= Math.abs(light - L) + Math.abs(doorT - 0)
  const seating = long ? (seatStart ? L * 0.28 : L * 0.72) : L / 2
  const dining = long ? (seatStart ? L * 0.74 : L * 0.26) : L / 2
  return { focal, window, entry, opposite, seating: r2(seating), dining: r2(dining), long, length: L, light: r2(light), door: r2(doorT) }
}

const ROLES: readonly string[] = ['focal', 'window', 'entry', 'opposite']

/** Resolve a Where into a position and heading for a piece of size w × d. Throws a plain-words error. */
export function locate(world: RoomWorld, size: { w: number; d: number; slot: Slot }, where: Where): { at: Vec2; rot: number; elevation: number } {
  const placed = place(world, size, where)
  if (!where.toward) return placed
  const t = world.pieces.find((x) => x.id === where.toward)
  if (!t) throw new Error(`No piece "${where.toward}". Pieces: ${world.pieces.map((x) => x.id).join(', ') || 'none yet'}`)
  const deg = (Math.atan2(t.at[0] - placed.at[0], t.at[1] - placed.at[1]) * 180) / Math.PI
  return { ...placed, rot: ((Math.round(deg / 45) * 45) % 360 + 360) % 360 }
}

function place(world: RoomWorld, size: { w: number; d: number; slot: Slot }, where: Where): { at: Vec2; rot: number; elevation: number } {
  const { room } = world
  const an = anchors(world)
  const wallOf = (w: Wall | WallRole): Wall => (ROLES.includes(w) ? an[w as WallRole] : w as Wall)
  // Zone positions are measured along the focal wall; on the wall opposite they mirror nothing (same axis).
  const zoneT = (z: 'seating' | 'dining') => an[z]
  const find = (id: string) => { const p = world.pieces.find((x) => x.id === id); if (!p) throw new Error(`No piece "${id}". Pieces: ${world.pieces.map((x) => x.id).join(', ') || 'none yet'}`); return p }
  const hung = size.slot === 'wall_art' || size.slot === 'bath_mirror'
  const elevation = where.elevation ?? (hung ? 1.45 : size.slot === 'pendant' ? 2.1 : 0)
  const along = (wall: Wall, a: Where['along'], w: number) => {
    const L = wallLength(room, wall)
    if (a === 'seating' || a === 'dining') return zoneT(a)
    if (a === undefined || a === 'centre') return L / 2
    if (a === 'start') return w / 2 + 0.05
    if (a === 'end') return L - w / 2 - 0.05
    return a
  }
  if (where.wall) {
    const wall = wallOf(where.wall)
    const t = along(wall, where.along, size.w)
    // Hung pieces stand off the plan line as the recipe layouts' art does, or the wall's plaster swallows them.
    const gap = where.gap ?? (hung ? 0.04 : 0.03)
    return { at: onWall(room, wall, t, gap + size.d / 2), rot: where.rot ?? FACING[wall], elevation }
  }
  if (where.in_zone) {
    // The zone's centre: its position along the focal wall, halfway across the room.
    const f = an.focal
    const depth = f === 'N' || f === 'S' ? room.h : room.w
    const at = onWall(room, f, zoneT(where.in_zone), depth / 2)
    // Long pieces run the way the zone has room: along the focal wall if the zone is wider than deep.
    const zoneAlong = an.long ? wallLength(room, f) * 0.46 : wallLength(room, f)
    const parallel = zoneAlong >= depth
    const horizontal = f === 'N' || f === 'S'
    return { at: [r2(at[0]), r2(at[1])], rot: where.rot ?? (parallel === horizontal ? 0 : 90), elevation }
  }
  if (where.under_window) {
    const win = world.openings.find((o) => o.kind === 'window' && o.wall === where.under_window)
    if (!win) throw new Error(`No window on the ${where.under_window} wall. Windows: ${world.openings.filter((o) => o.kind === 'window').map((o) => o.wall).join(', ') || 'none'}`)
    return { at: onWall(room, where.under_window, (win.from + win.to) / 2, 0.05 + size.d / 2), rot: where.rot ?? FACING[where.under_window], elevation }
  }
  if (where.facing) {
    const a = find(where.facing)
    const f = front(a.rot), r = rightOf(a.rot), o = where.offset ?? 0
    const dist = where.distance ?? 1.2
    const k = a.d / 2 + dist + size.d / 2
    return { at: [r2(a.at[0] + f[0] * k + r[0] * o), r2(a.at[1] + f[1] * k + r[1] * o)], rot: where.rot ?? (a.rot + 180) % 360, elevation }
  }
  if (where.in_front_of) {
    const a = find(where.in_front_of)
    const f = front(a.rot), r = rightOf(a.rot), o = where.offset ?? 0
    const k = a.d / 2 + (where.distance ?? 0.45) + size.d / 2
    return { at: [r2(a.at[0] + f[0] * k + r[0] * o), r2(a.at[1] + f[1] * k + r[1] * o)], rot: where.rot ?? a.rot, elevation }
  }
  if (where.beside) {
    const a = find(where.beside)
    const r = rightOf(a.rot)
    const sign = where.side === 'left' ? -1 : 1
    const k = a.w / 2 + (where.gap ?? 0.1) + size.w / 2
    // Align backs: pieces beside a sofa or bed stand against the same wall.
    const back = (a.d - size.d) / 2
    const f = front(a.rot)
    return { at: [r2(a.at[0] + r[0] * k * sign - f[0] * back), r2(a.at[1] + r[1] * k * sign - f[1] * back)], rot: where.rot ?? a.rot, elevation }
  }
  if (where.over) {
    const a = find(where.over)
    const f = front(a.rot), o = where.offset ?? 0
    // offset here moves toward the anchor's front (a rug under the foot of a bed: over bed, offset 0.6).
    return { at: [r2(a.at[0] + f[0] * o), r2(a.at[1] + f[1] * o)], rot: where.rot ?? a.rot, elevation }
  }
  if (where.corner) {
    const [ns, ew] = where.corner.split('') as ['N' | 'S', 'E' | 'W']
    const s = (size.w + size.d) / Math.SQRT2 / 2 + 0.1
    const x = ew === 'W' ? room.x + s : room.x + room.w - s
    const y = ns === 'S' ? room.y + s : room.y + room.h - s
    // Angled out of the corner, toward the room's centre.
    const rot = where.rot ?? ({ SW: 45, SE: 315, NW: 135, NE: 225 } as const)[where.corner]
    return { at: [r2(x), r2(y)], rot, elevation }
  }
  if (where.centre) return { at: [r2(room.x + room.w / 2), r2(room.y + room.h / 2)], rot: where.rot ?? 0, elevation }
  if (where.at) return { at: [r2(where.at[0]), r2(where.at[1])], rot: where.rot ?? 0, elevation }
  throw new Error('Say where: wall (N/S/E/W or focal/window/entry/opposite), in_zone, facing, in_front_of, beside, corner, under_window, over, centre or at.')
}

/**
 * How many sit at a table: about 60 cm a place along each long side (more for a wide chair), and one
 * at each end when the table is deep enough to sit at.
 */
export function seatsAt(table: { w: number; d: number }, chairW: number): { perSide: number; ends: number; total: number } {
  const long = Math.max(table.w, table.d), short = Math.min(table.w, table.d)
  const perSide = Math.max(1, Math.floor((long + 0.02) / Math.max(0.6, chairW + 0.08)))
  const ends = short >= 0.75 ? 2 : 0
  return { perSide, ends, total: 2 * perSide + ends }
}

/** Places for n chairs around a table: along both long sides, then one at each end. */
export function around(table: Piece, n: number, chair: { w: number; d: number }, tuck = true): { at: Vec2; rot: number }[] {
  // Dining chairs tuck 12 cm under their table; any other seat stands just clear of it.
  const under = tuck ? 0.12 : -0.08
  const f = front(table.rot), r = rightOf(table.rot)
  const long = Math.max(table.w, table.d), short = Math.min(table.w, table.d)
  // The table's long axis: its width axis (r) if w ≥ d, else its depth axis (f).
  const [ax, ac] = table.w >= table.d ? [r, f] : [f, r]
  const cap = seatsAt(table, chair.w)
  // Hosts at the ends of a big table; otherwise the ends take whoever the sides can't (or the odd one).
  const ends = Math.min(cap.ends, n >= 10 ? 2 : Math.max(n % 2, n - 2 * cap.perSide))
  const perSide = Math.min(cap.perSide, Math.ceil((n - ends) / 2))
  const pitch = Math.min(0.62, (long - 0.2) / Math.max(1, perSide))
  const out: { at: Vec2; rot: number }[] = []
  const heading = (v: Vec2) => (Math.round((Math.atan2(v[0], v[1]) * 180) / Math.PI) + 360) % 360
  for (const side of [1, -1]) {
    for (let i = 0; i < perSide && out.length < n - ends; i++) {
      const t = -((perSide - 1) * pitch) / 2 + i * pitch
      const k = short / 2 + chair.d / 2 - under
      const at: Vec2 = [r2(table.at[0] + ax[0] * t + ac[0] * k * side), r2(table.at[1] + ax[1] * t + ac[1] * k * side)]
      out.push({ at, rot: heading([-ac[0] * side, -ac[1] * side]) })
    }
  }
  for (const side of [1, -1].slice(0, ends)) {
    const k = long / 2 + chair.d / 2 - (tuck ? 0.1 : -0.08)
    out.push({ at: [r2(table.at[0] + ax[0] * k * side), r2(table.at[1] + ax[1] * k * side)], rot: heading([-ax[0] * side, -ax[1] * side]) })
  }
  return out.slice(0, n)
}

// ─── The checker ───────────────────────────────────────────────────────────

export interface Problem { severity: 'error' | 'warning'; piece?: string; message: string }

const TUCK: [Slot, Slot][] = [['dining_chair', 'dining_table'], ['side_table', 'sofa'], ['coffee_table', 'rug']]
const tucks = (a: Slot, b: Slot) => TUCK.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
const SEATS: readonly Slot[] = ['sofa', 'armchair', 'lounge_chair', 'bed', 'dining_chair', 'desk']

/**
 * Would this piece stand here? The hard rules for ONE piece against what's already in the room —
 * the same rules as `check`, cheap enough to try hundreds of places. Null if it fits, else why not,
 * in words a designer can use ("overlaps the sofa", "in front of the window").
 */
export function fits(world: RoomWorld, p: Piece): string | null {
  const { room } = world
  const b = box(p)
  const over = Math.max(room.x - b.x0, b.x1 - room.x - room.w, room.y - b.y0, b.y1 - room.y - room.h)
  if (over > 0.02) return 'no room against the walls'
  if (p.slot === 'wall_art' || p.slot === 'bath_mirror') {
    const nw = nearestWall(room, p.at)
    if (nw.gap > 0.15) return 'not on a wall'
    const o = world.openings.find((x) => x.wall === nw.wall && nw.along + p.w / 2 > x.from + 0.05 && nw.along - p.w / 2 < x.to - 0.05)
    if (o) return `across the ${o.kind}`
    // Two things hung on the same stretch of wall.
    const other = world.pieces.find((q) => (q.slot === 'wall_art' || q.slot === 'bath_mirror') && nearestWall(room, q.at).wall === nw.wall && Math.abs(nearestWall(room, q.at).along - nw.along) < (q.w + p.w) / 2 + 0.1)
    if (other) return `the wall is taken by the ${other.name}`
    // And nothing tall standing in front of it.
    const hidden = world.pieces.find((q) => onFloor(q) && q.h > p.elevation + 0.1 && nearestWall(room, q.at).wall === nw.wall && nearestWall(room, q.at).gap < q.d / 2 + 0.3 && Math.abs(nearestWall(room, q.at).along - nw.along) < (q.w + p.w) / 2 - 0.05)
    return hidden ? `hidden behind the ${hidden.name}` : null
  }
  if (!onFloor(p)) return null
  for (const q of world.pieces) {
    if (!onFloor(q) || tucks(p.slot, q.slot)) continue
    const c = box(q)
    if (Math.min(b.x1, c.x1) - Math.max(b.x0, c.x0) > 0.02 && Math.min(b.y1, c.y1) - Math.max(b.y0, c.y0) > 0.02) return `overlaps the ${q.name}`
  }
  for (const o of world.openings) {
    for (const s of o.swing) if (Math.min(b.x1, s.x1) - Math.max(b.x0, s.x0) > 0.03 && Math.min(b.y1, s.y1) - Math.max(b.y0, s.y0) > 0.03) return 'in the door swing'
    // The way in stays clear: nothing within 90 cm inside a door or an arch, across its width.
    if (o.kind === 'door') {
      const horiz = o.wall === 'N' || o.wall === 'S'
      const z: Box = horiz
        ? { x0: room.x + o.from, x1: room.x + o.to, y0: o.wall === 'S' ? room.y : room.y + room.h - 0.9, y1: o.wall === 'S' ? room.y + 0.9 : room.y + room.h }
        : { y0: room.y + o.from, y1: room.y + o.to, x0: o.wall === 'W' ? room.x : room.x + room.w - 0.9, x1: o.wall === 'W' ? room.x + 0.9 : room.x + room.w }
      if (Math.min(b.x1, z.x1) - Math.max(b.x0, z.x0) > 0.05 && Math.min(b.y1, z.y1) - Math.max(b.y0, z.y0) > 0.05) return 'in the way in'
    }
    if (o.kind === 'window' && p.h > Math.max(o.sill + 0.05, WINDOW_CLEAR)) {
      const nw = nearestWall(room, p.at)
      const span = nw.wall === 'N' || nw.wall === 'S' ? b.x1 - b.x0 : b.y1 - b.y0
      if (nw.wall === o.wall && nw.gap < 0.9 && nw.along + span / 2 > o.from + 0.05 && nw.along - span / 2 < o.to - 0.05) return 'in front of a window'
    }
  }
  return null
}

/** Everything wrong with the room, most serious first, each with the number that matters. */
export function check(world: RoomWorld): Problem[] {
  const { room } = world
  const out: Problem[] = []
  const floor = world.pieces.filter(onFloor)
  const inner: Box = { x0: room.x, x1: room.x + room.w, y0: room.y, y1: room.y + room.h }
  for (const p of world.pieces) {
    const b = box(p)
    const over = Math.max(inner.x0 - b.x0, b.x1 - inner.x1, inner.y0 - b.y0, b.y1 - inner.y1)
    if (over > 0.02) out.push({ severity: 'error', piece: p.id, message: `${p.id} sticks ${cm(over)} out of the room` })
  }
  for (let i = 0; i < floor.length; i++) {
    for (let j = i + 1; j < floor.length; j++) {
      const a = floor[i]!, b = floor[j]!
      if (tucks(a.slot, b.slot)) continue
      const bx = box(a), by = box(b)
      const ox = Math.min(bx.x1, by.x1) - Math.max(bx.x0, by.x0)
      const oy = Math.min(bx.y1, by.y1) - Math.max(bx.y0, by.y0)
      if (ox > 0.02 && oy > 0.02) {
        // Which way apart: along the axis they overlap least, b moves away from a (or a from b).
        const alongX = ox < oy
        const dir = alongX ? (b.at[0] >= a.at[0] ? 'E' : 'W') : (b.at[1] >= a.at[1] ? 'N' : 'S')
        const back = { E: 'W', W: 'E', N: 'S', S: 'N' }[dir]
        const shift = Math.min(ox, oy) + 0.05, need = cm(shift)
        // Exact targets, so a fix is one move and not a re-anchoring that lands somewhere new.
        const to = (p: Piece, sgn: number) => (alongX ? [p.at[0] + sgn * shift, p.at[1]] : [p.at[0], p.at[1] + sgn * shift]).map((v) => v.toFixed(2)).join(', ')
        const sb = dir === 'E' || dir === 'N' ? 1 : -1
        out.push({ severity: 'error', piece: a.id, message: `${a.id} and ${b.id} overlap by ${cm(Math.min(ox, oy))} — move ${b.id} ${need} ${dir} (at [${to(b, sb)}]) or ${a.id} ${need} ${back} (at [${to(a, -sb)}]); if neither has room, the group is too big for the space (a smaller piece, or drop one)` })
      }
    }
  }
  for (const o of world.openings) {
    for (const p of floor) {
      const b = box(p)
      for (const s of o.swing) {
        const ox = Math.min(b.x1, s.x1) - Math.max(b.x0, s.x0), oy = Math.min(b.y1, s.y1) - Math.max(b.y0, s.y0)
        if (ox > 0.03 && oy > 0.03) out.push({ severity: 'error', piece: p.id, message: `${p.id} blocks the door on the ${o.wall} wall (swing overlap ${cm(Math.min(ox, oy))})` })
      }
      // Nothing stands in front of a window that rises above its sill (a sofa back below it is fine).
      if (o.kind === 'window' && p.h > Math.max(o.sill + 0.05, WINDOW_CLEAR)) {
        const nw = nearestWall(room, p.at)
        const lo = nw.along - (nw.wall === 'N' || nw.wall === 'S' ? (b.x1 - b.x0) : (b.y1 - b.y0)) / 2
        const hi = lo + (nw.wall === 'N' || nw.wall === 'S' ? (b.x1 - b.x0) : (b.y1 - b.y0))
        if (nw.wall === o.wall && nw.gap < 0.9 && hi > o.from + 0.05 && lo < o.to - 0.05) out.push({ severity: 'error', piece: p.id, message: `${p.id} (${cm(p.h)} tall) stands in front of the window on the ${o.wall} wall` })
      }
    }
  }
  for (const p of world.pieces.filter((x) => x.slot === 'wall_art' || x.slot === 'bath_mirror')) {
    const nw = nearestWall(room, p.at)
    if (nw.gap > 0.15) out.push({ severity: 'error', piece: p.id, message: `${p.id} must hang on a wall (it is ${cm(nw.gap)} from the nearest)` })
    // Art and mirrors hang on solid wall, never across a window or an opening.
    const over = world.openings.find((o) => o.wall === nw.wall && nw.along + p.w / 2 > o.from + 0.05 && nw.along - p.w / 2 < o.to - 0.05)
    if (over) out.push({ severity: 'error', piece: p.id, message: `${p.id} hangs across the ${over.kind} on the ${nw.wall} wall — move it to solid wall` })
  }
  out.push(...walkways(world))
  out.push(...habits(world))
  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1))
}

/**
 * Can you walk from the door to every seat, bed and table? A 5 cm grid with the floor pieces
 * grown by half a person's width; reports the pieces you can't reach and narrow squeezes.
 */
function walkways(world: RoomWorld): Problem[] {
  const { room } = world
  const door = world.openings.find((o) => o.kind === 'door')
  if (!door) return []
  const step = 0.05
  const nx = Math.round(room.w / step), ny = Math.round(room.h / step)
  const blocked = (clear: number) => {
    const g = new Uint8Array(nx * ny)
    for (const p of world.pieces.filter(onFloor)) {
      const b = box(p)
      for (let i = Math.max(0, Math.floor((b.x0 - clear - room.x) / step)); i < Math.min(nx, Math.ceil((b.x1 + clear - room.x) / step)); i++)
        for (let j = Math.max(0, Math.floor((b.y0 - clear - room.y) / step)); j < Math.min(ny, Math.ceil((b.y1 + clear - room.y) / step)); j++) g[j * nx + i] = 1
    }
    return g
  }
  const mid = (door.from + door.to) / 2
  const start = onWall(room, door.wall, mid, 0.3)
  const reach = (clear: number) => {
    const g = blocked(clear)
    const seen = new Uint8Array(nx * ny)
    const si = Math.min(nx - 1, Math.max(0, Math.floor((start[0] - room.x) / step))), sj = Math.min(ny - 1, Math.max(0, Math.floor((start[1] - room.y) / step)))
    const q = [sj * nx + si]
    seen[q[0]!] = 1
    // The doorway itself stays open even if pieces crowd it.
    g[q[0]!] = 0
    while (q.length) {
      const c = q.pop()!
      const i = c % nx, j = (c - i) / nx
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di!, b = j + dj!
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue
        const k = b * nx + a
        if (seen[k] || g[k]) continue
        seen[k] = 1
        q.push(k)
      }
    }
    /** Can you walk (at this clearance) to within a step or two of the piece? */
    const near = (p: Piece) => {
      const b = box(p), R = 1.2
      for (let x = b.x0 - R; x <= b.x1 + R; x += 0.1) for (let y = b.y0 - R; y <= b.y1 + R; y += 0.1) {
        const i = Math.floor((x - room.x) / step), j = Math.floor((y - room.y) / step)
        if (i >= 0 && j >= 0 && i < nx && j < ny && seen[j * nx + i]) return true
      }
      return false
    }
    // A piece is reachable if any cell along its front edge (just clear of it) was reached.
    return Object.assign((p: Piece) => {
      const f = front(p.rot), b = box(p)
      // An angled piece's footprint is a square on the room's axes: its corner, not its edge, is what
      // you step past along its heading (so reach √2 further, or the point lies inside its own clearance).
      const diag = Math.round(((p.rot % 90) + 90) % 90) !== 0
      const reachOut = ((b.x1 - b.x0) / 2 + clear + 0.06) * Math.SQRT2
      const cx = p.at[0] + f[0] * (diag ? reachOut : (b.x1 - b.x0) / 2 + clear + 0.06), cy = p.at[1] + f[1] * (diag ? reachOut : (b.y1 - b.y0) / 2 + clear + 0.06)
      // Anywhere along the whole front will do: you can come to a sofa round either end of its table.
      const half = Math.max(0.3, p.w / 2 - 0.15)
      const r = rightOf(p.rot)
      const hit = (x: number, y: number) => { const i = Math.floor((x - room.x) / step), j = Math.floor((y - room.y) / step); return i >= 0 && j >= 0 && i < nx && j < ny && !!seen[j * nx + i] }
      for (let s = -half; s <= half + 1e-6; s += 0.05) if (hit(cx + r[0] * s, cy + r[1] * s)) return true
      // Or from beside it, at the front half of its depth: you sit down in an armchair from its side.
      const side = diag ? reachOut : p.w / 2 + clear + 0.06
      for (const sgn of [-1, 1]) for (let t = 0; t <= p.d / 2 + 1e-6; t += 0.05) {
        if (hit(p.at[0] + r[0] * side * sgn + f[0] * t, p.at[1] + r[1] * side * sgn + f[1] * t)) return true
      }
      return false
    }, { near })
  }
  const targets = world.pieces.filter((p) => SEATS.includes(p.slot) || p.slot === 'wardrobe')
  const walk = reach(0.27) // a 55 cm way through
  const sidle = reach(0.2) // 40 cm: the gap between a sofa and its table
  // You walk to a seat, then sidle in: a 55 cm way to within a step of it, and 40 cm for the last of it
  // (the same checker asks for 35–50 cm between a sofa and its coffee table; it can't also ask for 55).
  const loose = (p: Piece) => walk(p) || (sidle(p) && walk.near(p))
  const easy = reach(0.4) // an easy 80 cm walk
  const out: Problem[] = []
  // Where the way is pinched: the narrowest openings (under 55 cm) between floor pieces and walls.
  const pinches = () => {
    const floor = world.pieces.filter((q) => !q.elevation && q.slot !== 'rug')
    const found: { gap: number; what: string }[] = []
    const edge = (a: Box, b: Box) => {
      const dx = Math.max(a.x0 - b.x1, b.x0 - a.x1), dy = Math.max(a.y0 - b.y1, b.y0 - a.y1)
      // Facing each other across a gap (overlapping in the other axis), not corner to corner.
      return dx > 0 && dy < 0 ? dx : dy > 0 && dx < 0 ? dy : Infinity
    }
    for (let i = 0; i < floor.length; i++) {
      const a = box(floor[i]!)
      for (let k = i + 1; k < floor.length; k++) {
        // A dining set's own gaps (chair to chair, chair to its table) aren't paths anyone takes.
        const set = new Set(['dining_chair', 'dining_table'])
        if (set.has(floor[i]!.slot) && set.has(floor[k]!.slot)) continue
        // Under 10 cm is pieces grouped together, not a way through.
        const g = edge(a, box(floor[k]!)); if (g > 0.1 && g < 0.55) found.push({ gap: g, what: `${floor[i]!.id}–${floor[k]!.id}` })
      }
      for (const [w, g] of [['W', a.x0 - room.x], ['E', room.x + room.w - a.x1], ['S', a.y0 - room.y], ['N', room.y + room.h - a.y1]] as const) if (g > 0.1 && g < 0.55) found.push({ gap: g, what: `${floor[i]!.id}–${w} wall` })
    }
    // What stands just inside the door: often the whole problem (a dining set across the way in).
    const inside = floor.filter((q) => Math.hypot(q.at[0] - start[0], q.at[1] - start[1]) < 1.8).map((q) => q.id)
    return [found.sort((a, b) => a.gap - b.gap).slice(0, 3).map((f) => `${f.what} ${Math.round(f.gap * 100)} cm`).join(', '), inside.length ? `just inside the door: ${inside.join(', ')}` : ''].filter(Boolean).join('; ')
  }
  for (const p of targets) {
    if (p.slot === 'dining_chair') continue
    if (!loose(p)) { const pinch = pinches(); out.push({ severity: 'error', piece: p.id, message: `${p.id} can't be reached from the door — every way in is under 55 cm${pinch ? ` (${pinch}) — open one clear way 60+ cm wide from the door into the room; move a whole group if that's what it takes, don't nudge by centimetres` : ''}` }) }
    else if (!easy(p)) out.push({ severity: 'warning', piece: p.id, message: `${p.id} is reachable only through a squeeze under 80 cm` })
  }
  return out
}

/** A designer's habits: the distances that make a room work. Warnings, with numbers. */
function habits(world: RoomWorld): Problem[] {
  const out: Problem[] = []
  const by = (slot: Slot) => world.pieces.filter((p) => p.slot === slot)
  const gap = (a: Piece, b: Piece) => {
    const x = box(a), y = box(b)
    return Math.max(0, Math.max(x.x0, y.x0) - Math.min(x.x1, y.x1), Math.max(x.y0, y.y0) - Math.min(x.y1, y.y1))
  }
  for (const t of by('coffee_table')) {
    const seats = world.pieces.filter((p) => p.slot === 'sofa')
    if (!seats.length) continue
    // A seating group is composed on an axis: the table centred on the sofa.
    const sofa = [...seats].sort((a, b) => Math.hypot(a.at[0] - t.at[0], a.at[1] - t.at[1]) - Math.hypot(b.at[0] - t.at[0], b.at[1] - t.at[1]))[0]!
    const rv = rightOf(sofa.rot)
    const side = Math.abs((t.at[0] - sofa.at[0]) * rv[0] + (t.at[1] - sofa.at[1]) * rv[1])
    if (side > 0.3) out.push({ severity: 'warning', piece: t.id, message: `${t.id} sits ${cm(side)} off the centre of ${sofa.id} — centre it on the sofa` })
    for (const c of world.pieces.filter((p) => p.slot === 'lounge_chair' || p.slot === 'armchair')) {
      const dist = Math.hypot(c.at[0] - t.at[0], c.at[1] - t.at[1])
      if (dist > 1.9 && dist < 3.5) out.push({ severity: 'warning', piece: c.id, message: `${c.id} is ${dist.toFixed(1)} m from ${t.id} — pull it into the group (about 1.2–1.6 m)` })
    }
    const g = Math.min(...seats.map((s) => gap(s, t)))
    if (g < 0.3) out.push({ severity: 'warning', piece: t.id, message: `${t.id} is ${cm(g)} from the sofa — leave 35–50 cm for knees` })
    else if (g > 0.65) out.push({ severity: 'warning', piece: t.id, message: `${t.id} is ${cm(g)} from the sofa — too far to reach a cup (35–50 cm)` })
  }
  for (const t of by('dining_table')) {
    const chairs = by('dining_chair')
    if (!chairs.length) out.push({ severity: 'warning', piece: t.id, message: `${t.id} has no chairs` })
    const b = box(t)
    const room = world.room
    const clear = Math.min(b.x0 - room.x, room.x + room.w - b.x1, b.y0 - room.y, room.y + room.h - b.y1)
    if (clear < 0.8) out.push({ severity: 'warning', piece: t.id, message: `${t.id} is ${cm(clear)} from a wall — chairs need about 90 cm to pull out` })
  }
  const seats = world.pieces.filter((p) => ['sofa', 'armchair', 'lounge_chair'].includes(p.slot))
  if (seats.length >= 2) {
    let far = 0
    for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) far = Math.max(far, Math.hypot(seats[i]!.at[0] - seats[j]!.at[0], seats[i]!.at[1] - seats[j]!.at[1]))
    if (far > 4.2) out.push({ severity: 'warning', message: `the seating is spread over ${far.toFixed(1)} m — conversation works within about 3.5 m` })
  }
  for (const bed of by('bed')) {
    const room = world.room
    const b = box(bed)
    const sides = bed.rot % 180 === 0 ? [b.x0 - room.x, room.x + room.w - b.x1] : [b.y0 - room.y, room.y + room.h - b.y1]
    if (Math.max(...sides) < 0.5) out.push({ severity: 'warning', piece: bed.id, message: `${bed.id} has under 50 cm beside it on both sides — hard to make, hard to get in` })
  }
  return out
}

// ─── Describing the room in words (for the model) ──────────────────────────

/** Where a piece is, in words: "against the N wall, 2.1 m along, facing S". */
export function describePlace(world: RoomWorld, p: Piece): string {
  const nw = nearestWall(world.room, p.at)
  const face = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((p.rot % 360) + 360) % 360) / 45) % 8]
  const hang = p.elevation > 0.3 ? `, ${p.elevation.toFixed(2)} m up` : ''
  return nw.gap < 0.2 + p.d / 2 + 0.05 ? `against the ${nw.wall} wall, ${nw.along.toFixed(2)} m along, facing ${face}${hang}` : `free-standing at (${p.at[0].toFixed(2)}, ${p.at[1].toFixed(2)}), facing ${face}${hang}`
}

export function describeRoom(world: RoomWorld): string {
  const { room } = world
  const lines = [`${room.name}: ${room.w.toFixed(2)} m (W→E) × ${room.h.toFixed(2)} m (S→N), ceiling ${world.plan.wallHeight} m. Origin (${room.x}, ${room.y}) is the SW corner; "along" a wall is measured from its W end (N/S walls) or S end (E/W walls).`]
  for (const wall of WALLS) {
    const ops = world.openings.filter((o) => o.wall === wall)
    lines.push(`- ${wall} wall, ${wallLength(room, wall).toFixed(2)} m: ${ops.length ? ops.map((o) => `${o.kind} ${o.from.toFixed(2)}–${o.to.toFixed(2)} m${o.kind === 'window' ? ` (sill ${o.sill} m)` : o.swing.length ? ' (swings into the room)' : ' (open archway)'}`).join('; ') : 'solid'}`)
  }
  return lines.join('\n')
}

/** The room's pieces as placements for a Design arrangement. */
export function toPlacements(world: RoomWorld): SlotPlacement[] {
  return world.pieces.map((p) => ({ slot: p.slot, at: p.at, rot: p.rot, envelope: { w: p.w, d: p.d }, elevation: p.elevation, entry: p.entry, id: p.id }))
}
