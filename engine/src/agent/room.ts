/**
 * The designer agent's room (docs/designer-agent.md): the room as walls, openings and pieces, with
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
function onWall(room: Room, wall: Wall, t: number, off: number): Vec2 {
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
  wall?: Wall; along?: Along; gap?: number
  facing?: string; in_front_of?: string; distance?: number
  beside?: string; side?: 'left' | 'right'
  corner?: 'NE' | 'NW' | 'SE' | 'SW'
  under_window?: Wall
  over?: string
  centre?: boolean
  at?: Vec2
  rot?: number
  elevation?: number
}

/** Resolve a Where into a position and heading for a piece of size w × d. Throws a plain-words error. */
export function locate(world: RoomWorld, size: { w: number; d: number; slot: Slot }, where: Where): { at: Vec2; rot: number; elevation: number } {
  const { room } = world
  const find = (id: string) => { const p = world.pieces.find((x) => x.id === id); if (!p) throw new Error(`No piece "${id}". Pieces: ${world.pieces.map((x) => x.id).join(', ') || 'none yet'}`); return p }
  const hung = size.slot === 'wall_art' || size.slot === 'bath_mirror'
  const elevation = where.elevation ?? (hung ? 1.45 : size.slot === 'pendant' ? 2.1 : 0)
  const along = (wall: Wall, a: Along | undefined, w: number) => {
    const L = wallLength(room, wall)
    if (a === undefined || a === 'centre') return L / 2
    if (a === 'start') return w / 2 + 0.05
    if (a === 'end') return L - w / 2 - 0.05
    return a
  }
  if (where.wall) {
    const t = along(where.wall, where.along, size.w)
    const gap = where.gap ?? (hung ? 0 : 0.03)
    return { at: onWall(room, where.wall, t, gap + size.d / 2), rot: where.rot ?? FACING[where.wall], elevation }
  }
  if (where.under_window) {
    const win = world.openings.find((o) => o.kind === 'window' && o.wall === where.under_window)
    if (!win) throw new Error(`No window on the ${where.under_window} wall. Windows: ${world.openings.filter((o) => o.kind === 'window').map((o) => o.wall).join(', ') || 'none'}`)
    return { at: onWall(room, where.under_window, (win.from + win.to) / 2, 0.05 + size.d / 2), rot: where.rot ?? FACING[where.under_window], elevation }
  }
  if (where.facing) {
    const a = find(where.facing)
    const f = front(a.rot)
    const dist = where.distance ?? 1.2
    const k = a.d / 2 + dist + size.d / 2
    return { at: [r2(a.at[0] + f[0] * k), r2(a.at[1] + f[1] * k)], rot: where.rot ?? (a.rot + 180) % 360, elevation }
  }
  if (where.in_front_of) {
    const a = find(where.in_front_of)
    const f = front(a.rot)
    const k = a.d / 2 + (where.distance ?? 0.45) + size.d / 2
    return { at: [r2(a.at[0] + f[0] * k), r2(a.at[1] + f[1] * k)], rot: where.rot ?? a.rot, elevation }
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
    return { at: [...a.at] as Vec2, rot: where.rot ?? a.rot, elevation }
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
  throw new Error('Say where: wall, facing, in_front_of, beside, corner, under_window, over, centre or at.')
}

// ─── The checker ───────────────────────────────────────────────────────────

export interface Problem { severity: 'error' | 'warning'; piece?: string; message: string }

const TUCK: [Slot, Slot][] = [['dining_chair', 'dining_table'], ['side_table', 'sofa'], ['coffee_table', 'rug']]
const tucks = (a: Slot, b: Slot) => TUCK.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
const SEATS: readonly Slot[] = ['sofa', 'armchair', 'lounge_chair', 'bed', 'dining_chair', 'desk']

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
      if (ox > 0.02 && oy > 0.02) out.push({ severity: 'error', piece: a.id, message: `${a.id} and ${b.id} overlap by ${cm(Math.min(ox, oy))}` })
    }
  }
  for (const o of world.openings) {
    for (const p of floor) {
      const b = box(p)
      for (const s of o.swing) {
        const ox = Math.min(b.x1, s.x1) - Math.max(b.x0, s.x0), oy = Math.min(b.y1, s.y1) - Math.max(b.y0, s.y0)
        if (ox > 0.03 && oy > 0.03) out.push({ severity: 'error', piece: p.id, message: `${p.id} blocks the door on the ${o.wall} wall (swing overlap ${cm(Math.min(ox, oy))})` })
      }
      // Tall pieces must not stand in front of windows.
      if (o.kind === 'window' && p.h > 1.1) {
        const nw = nearestWall(room, p.at)
        const lo = nw.along - (nw.wall === 'N' || nw.wall === 'S' ? (b.x1 - b.x0) : (b.y1 - b.y0)) / 2
        const hi = lo + (nw.wall === 'N' || nw.wall === 'S' ? (b.x1 - b.x0) : (b.y1 - b.y0))
        if (nw.wall === o.wall && nw.gap < 0.9 && hi > o.from + 0.05 && lo < o.to - 0.05) out.push({ severity: 'error', piece: p.id, message: `${p.id} (${cm(p.h)} tall) stands in front of the window on the ${o.wall} wall` })
      }
    }
  }
  for (const p of world.pieces.filter((x) => x.slot === 'wall_art' || x.slot === 'bath_mirror')) {
    if (nearestWall(room, p.at).gap > 0.15) out.push({ severity: 'error', piece: p.id, message: `${p.id} must hang on a wall (it is ${cm(nearestWall(room, p.at).gap)} from the nearest)` })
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
    // A piece is reachable if any cell along its front edge (just clear of it) was reached.
    return (p: Piece) => {
      const f = front(p.rot), b = box(p)
      const cx = p.at[0] + f[0] * ((b.x1 - b.x0) / 2 + clear + 0.06), cy = p.at[1] + f[1] * ((b.y1 - b.y0) / 2 + clear + 0.06)
      for (let s = -0.3; s <= 0.3; s += 0.05) {
        const r = rightOf(p.rot)
        const i = Math.floor((cx + r[0] * s - room.x) / step), j = Math.floor((cy + r[1] * s - room.y) / step)
        if (i >= 0 && j >= 0 && i < nx && j < ny && seen[j * nx + i]) return true
      }
      return false
    }
  }
  const targets = world.pieces.filter((p) => SEATS.includes(p.slot) || p.slot === 'wardrobe')
  const loose = reach(0.27) // a 55 cm squeeze
  const easy = reach(0.4) // an easy 80 cm walk
  const out: Problem[] = []
  for (const p of targets) {
    if (p.slot === 'dining_chair') continue
    if (!loose(p)) out.push({ severity: 'error', piece: p.id, message: `${p.id} can't be reached from the door — every way in is under 55 cm` })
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
  return world.pieces.map((p) => ({ slot: p.slot, at: p.at, rot: p.rot, envelope: { w: p.w, d: p.d }, elevation: p.elevation, entry: p.entry }))
}
