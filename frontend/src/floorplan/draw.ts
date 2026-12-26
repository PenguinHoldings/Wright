/**
 * A plan drawn by hand: rooms are rectangles, and doors and windows belong to a side of a room,
 * so they move with it. `drawnPlan` works out the walls: where two rooms touch is one wall.
 */
import type { Vec2 } from '../scene/types'
import { isOutdoorZone } from '../scene/outdoor'
import { dist, lerp, pointToSegment, type Plan, type PlanOpening, type PlanOpeningType, type PlanWall } from './plan'

export type Side = 'n' | 'e' | 's' | 'w'

export interface DrawnRoom { id: string; name: string; category: string; x: number; y: number; w: number; h: number }
export interface DrawnOpening {
  id: string
  roomId: string
  side: Side
  /** Metres from the west or south end of that side to the opening's centre. */
  offset: number
  type: PlanOpeningType
  width: number
}
export interface Drawing { name: string; rooms: DrawnRoom[]; openings: DrawnOpening[] }

/** A plan wall that remembers the rooms it stands between, for the editor. */
export interface DrawnWall extends PlanWall { rooms: string[] }

export interface DrawnPlan extends Plan { walls: DrawnWall[] }

export const OPENING_WIDTH = { door: 0.9, window: 1.4 } as const
const cm = (n: number) => Math.round(n * 100) / 100

export function drawnPlan(d: Drawing): DrawnPlan {
  const walls: DrawnWall[] = []
  // Horizontal then vertical: collect every edge on each line, cut at every corner on that line.
  for (const vertical of [false, true]) {
    const lines = new Map<number, { lo: number; hi: number; room: string; below: boolean }[]>()
    for (const r of d.rooms) {
      const [at, len, lo, hi] = vertical ? [r.x, r.w, r.y, r.y + r.h] : [r.y, r.h, r.x, r.x + r.w]
      for (const [pos, below] of [[at, false], [at + len, true]] as const) {
        const key = cm(pos)
        lines.set(key, [...(lines.get(key) ?? []), { lo: cm(lo), hi: cm(hi), room: r.id, below }])
      }
    }
    for (const [pos, edges] of [...lines].sort((a, b) => a[0] - b[0])) {
      const cuts = [...new Set(edges.flatMap((e) => [e.lo, e.hi]))].sort((a, b) => a - b)
      let run: { lo: number; hi: number; below?: string; above?: string } | null = null
      const flush = () => {
        if (!run) return
        const p = (t: number): Vec2 => (vertical ? [pos, t] : [t, pos])
        const rooms = [run.below, run.above].filter((x): x is string => !!x)
        walls.push({ id: `wall-${walls.length + 1}`, a: p(run.lo), b: p(run.hi), exterior: rooms.length < 2, rooms })
        run = null
      }
      for (let i = 0; i + 1 < cuts.length; i++) {
        const [lo, hi] = [cuts[i], cuts[i + 1]]
        const on = edges.filter((e) => e.lo <= lo && e.hi >= hi)
        const below = on.find((e) => e.below)?.room
        const above = on.find((e) => !e.below)?.room
        if (!on.length) { flush(); continue }
        const cur = run as { lo: number; hi: number; below?: string; above?: string } | null
        if (cur && cur.below === below && cur.above === above) cur.hi = hi
        else { flush(); run = { lo, hi, below, above } }
      }
      flush()
    }
  }

  const openings: PlanOpening[] = []
  for (const o of d.openings) {
    const p = openingPoint(d, o)
    const wall = p && wallAt(walls, p, o.side)
    if (!p || !wall) continue
    const len = dist(wall.a, wall.b)
    const width = Math.min(o.width, len)
    if (width < 0.4) continue
    const half = width / 2 / len
    const at = dist(wall.a, p) / len
    openings.push({ id: o.id, wallId: wall.id, type: o.type, width, position: Math.max(half, Math.min(1 - half, at)) })
  }
  return {
    walls,
    openings,
    rooms: d.rooms.map((r) => ({
      id: r.id, name: r.name, category: r.category,
      polygon: [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y]) => [cm(x), cm(y)] as Vec2),
    })),
  }
}

function openingPoint(d: Drawing, o: DrawnOpening): Vec2 | null {
  const r = d.rooms.find((x) => x.id === o.roomId)
  if (!r) return null
  const along = Math.max(0, Math.min(o.side === 'n' || o.side === 's' ? r.w : r.h, o.offset))
  if (o.side === 's') return [r.x + along, r.y]
  if (o.side === 'n') return [r.x + along, r.y + r.h]
  if (o.side === 'w') return [r.x, r.y + along]
  return [r.x + r.w, r.y + along]
}

function wallAt(walls: DrawnWall[], p: Vec2, side: Side): DrawnWall | undefined {
  const horizontal = side === 'n' || side === 's'
  return walls.find((w) => (w.a[1] === w.b[1]) === horizontal && pointToSegment(p, w.a, w.b) < 0.02)
}

/** Give a room a new size, its north-west corner staying put. The rooms built against the side that
 *  moves go with it, and the rooms against those, so a corrected measurement never opens a gap or
 *  an overlap between neighbours. */
export function resizeRoom(d: Drawing, id: string, w: number, h: number): Drawing {
  const room = d.rooms.find((r) => r.id === id)
  if (!room) return d
  const spans = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 0.02
  const pushed = (touches: (from: DrawnRoom, r: DrawnRoom) => boolean) => {
    const hit = new Set<string>()
    const queue = [room]
    for (let from = queue.pop(); from; from = queue.pop()) {
      for (const r of d.rooms) {
        if (r.id === id || hit.has(r.id) || !touches(from, r)) continue
        hit.add(r.id)
        queue.push(r)
      }
    }
    return hit
  }
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02
  const east = pushed((f, r) => near(r.x, f.x + f.w) && spans(f.y, f.y + f.h, r.y, r.y + r.h))
  const south = pushed((f, r) => near(r.y + r.h, f.y) && spans(f.x, f.x + f.w, r.x, r.x + r.w))
  const [dx, dy] = [w - room.w, h - room.h]
  return {
    ...d,
    rooms: d.rooms.map((r) => (r.id === id
      ? { ...r, w, h, y: r.y - dy }
      : { ...r, x: r.x + (east.has(r.id) ? dx : 0), y: r.y - (south.has(r.id) ? dy : 0) })),
  }
}

/** An opening for this wall, hung on one of its rooms so that it follows when the room moves. */
export function openingOn(d: Drawing, wall: DrawnWall, type: PlanOpeningType, at = 0.5): DrawnOpening | null {
  const len = dist(wall.a, wall.b)
  const width = type === 'open' ? len : Math.min(OPENING_WIDTH[type], cm(len - 0.2))
  const room = d.rooms.find((r) => r.id === wall.rooms[0])
  if (!room || width < 0.4) return null
  const [x, y] = lerp(wall.a, wall.b, at)
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02
  const side: Side = wall.a[1] === wall.b[1] ? (near(y, room.y) ? 's' : 'n') : (near(x, room.x) ? 'w' : 'e')
  return {
    id: newId('opening', d.openings.map((o) => o.id)), roomId: room.id, side, type, width: cm(width),
    offset: cm(side === 'n' || side === 's' ? x - room.x : y - room.y),
  }
}

export function newId(stem: string, taken: string[]): string {
  let n = taken.length + 1
  while (taken.includes(`${stem}-${n}`)) n++
  return `${stem}-${n}`
}

export interface DrawingIssue { roomId: string; message: string; blocking: boolean }

export function drawingIssues(d: Drawing): DrawingIssue[] {
  const out: DrawingIssue[] = []
  for (let i = 0; i < d.rooms.length; i++) for (let j = i + 1; j < d.rooms.length; j++) {
    const [a, b] = [d.rooms[i], d.rooms[j]]
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
    if (ox > 0.02 && oy > 0.02) out.push({ roomId: b.id, message: `${b.name} overlaps ${a.name}.`, blocking: true })
  }
  const plan = drawnPlan(d)
  for (const r of d.rooms) {
    const way = plan.openings.some((o) => o.type !== 'window' && plan.walls.find((w) => w.id === o.wallId)!.rooms.includes(r.id))
    if (!way) out.push({ roomId: r.id, message: `${r.name} has no door.`, blocking: false })
  }
  return out
}

/** Doors and windows as a first draft, for rooms that have none: a way in from outside, a door
 *  from every room towards the hall or living room, and a window where a room meets outside. */
export function suggestOpenings(d: Drawing): DrawnOpening[] {
  const next: Drawing = { ...d, openings: [...d.openings] }
  const walls = drawnPlan(d).walls
  const room = (id: string) => d.rooms.find((r) => r.id === id)!
  const len = (w: DrawnWall) => dist(w.a, w.b)
  const longest = (list: DrawnWall[]) => [...list].sort((a, b) => len(b) - len(a))[0]
  const used = new Set(drawnPlan(d).openings.map((o) => o.wallId))
  const add = (w: DrawnWall | undefined, type: 'door' | 'window') => {
    const o = w && !used.has(w.id) ? openingOn(next, w, type) : null
    if (o) { next.openings.push(o); used.add(w!.id) }
    return !!o
  }
  const rank = (c: string) => { const i = ['hallway', 'living'].indexOf(c); return i < 0 ? 2 : i }

  // Reach every room from the most public one, always through the most public neighbour.
  const start = [...d.rooms].filter((r) => !isOutdoorZone(r)).sort((a, b) => rank(a.category) - rank(b.category) || b.w * b.h - a.w * a.h)[0]
  if (!start) return next.openings
  const joined = (): Set<string> => {
    const plan = drawnPlan(next)
    const links = plan.openings.filter((o) => o.type !== 'window').map((o) => plan.walls.find((w) => w.id === o.wallId)!.rooms).filter((r) => r.length === 2)
    const seen = new Set([start.id])
    for (let grew = true; grew;) {
      grew = false
      for (const [a, b] of links) if (seen.has(a) !== seen.has(b)) { seen.add(a); seen.add(b); grew = true }
    }
    return seen
  }
  for (;;) {
    const seen = joined()
    const way = walls
      .filter((w) => w.rooms.length === 2 && len(w) >= 0.8 && !used.has(w.id) && seen.has(w.rooms[0]) !== seen.has(w.rooms[1]))
      .sort((a, b) => {
        const from = (w: DrawnWall) => rank(room(seen.has(w.rooms[0]) ? w.rooms[0] : w.rooms[1]).category)
        return from(a) - from(b) || len(b) - len(a)
      })[0]
    if (!way || !add(way, 'door')) break
  }

  const outside = (id: string) => walls.filter((w) => w.exterior && w.rooms[0] === id && !used.has(w.id))
  const plan = drawnPlan(next)
  const hasEntry = plan.openings.some((o) => o.type === 'door' && plan.walls.find((w) => w.id === o.wallId)!.exterior)
  if (!hasEntry) {
    const host = [start, ...d.rooms.filter((r) => rank(r.category) < 2)].find((r) => outside(r.id).some((w) => len(w) >= 1.1))
    if (host) {
      // Leave the longest outside wall for the window.
      const options = outside(host.id).filter((w) => len(w) >= 1.1).sort((a, b) => len(a) - len(b))
      add(options[0], 'door')
    }
  }
  const lit = new Set(plan.openings.filter((o) => o.type === 'window').flatMap((o) => plan.walls.find((w) => w.id === o.wallId)!.rooms))
  for (const r of d.rooms) {
    if (isOutdoorZone(r) || r.category === 'hallway' || lit.has(r.id)) continue
    add(longest(outside(r.id)), 'window')
  }
  return next.openings
}
