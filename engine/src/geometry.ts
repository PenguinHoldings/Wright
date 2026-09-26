import type { Opening, Plan, Room, Vec2 } from './types'

const EPS = 1e-6

export interface WallSegment {
  id: string
  start: Vec2
  end: Vec2
  /** Only one room touches it — a facade wall. */
  exterior: boolean
  /** Room ids on each side (one for exterior walls). */
  rooms: string[]
  thickness: number
}

export interface PlacedOpening extends Opening {
  wallId: string
  /** Distance of the opening centre from the wall start, metres. */
  offset: number
}

interface Edge { axis: 'h' | 'v'; at: number; lo: number; hi: number; room: string }

function roomEdges(r: Room): Edge[] {
  return [
    { axis: 'h', at: r.y, lo: r.x, hi: r.x + r.w, room: r.id },
    { axis: 'h', at: r.y + r.h, lo: r.x, hi: r.x + r.w, room: r.id },
    { axis: 'v', at: r.x, lo: r.y, hi: r.y + r.h, room: r.id },
    { axis: 'v', at: r.x + r.w, lo: r.y, hi: r.y + r.h, room: r.id },
  ]
}

const key = (n: number) => Math.round(n * 1000) / 1000

/**
 * Turn room rectangles into de-duplicated wall segments. Every edge is split at every other
 * edge's endpoints on the same line, so a shared stretch becomes one interior wall and the rest
 * stays exterior.
 */
export function buildWalls(plan: Pick<Plan, 'rooms'>): WallSegment[] {
  const edges = plan.rooms.flatMap(roomEdges)
  const lines = new Map<string, Edge[]>()
  for (const e of edges) {
    const k = `${e.axis}:${key(e.at)}`
    lines.set(k, [...(lines.get(k) ?? []), e])
  }
  const walls: WallSegment[] = []
  const sortedLines = [...lines.entries()].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  for (const [, group] of sortedLines) {
    const cuts = [...new Set(group.flatMap((e) => [key(e.lo), key(e.hi)]))].sort((a, b) => a - b)
    for (let i = 0; i < cuts.length - 1; i++) {
      const lo = cuts[i]!
      const hi = cuts[i + 1]!
      if (hi - lo < 0.01) continue
      const mid = (lo + hi) / 2
      const rooms = [...new Set(group.filter((e) => e.lo - EPS <= mid && mid <= e.hi + EPS).map((e) => e.room))]
      if (!rooms.length) continue
      const { axis, at } = group[0]!
      const start: Vec2 = axis === 'h' ? [lo, at] : [at, lo]
      const end: Vec2 = axis === 'h' ? [hi, at] : [at, hi]
      const exterior = rooms.length === 1
      walls.push({ id: `w${walls.length}`, start, end, exterior, rooms: rooms.sort(), thickness: exterior ? 0.25 : 0.12 })
    }
  }
  return mergeCollinear(walls)
}

/** Merge touching collinear segments that separate the same rooms (fewer, longer walls). */
function mergeCollinear(walls: WallSegment[]): WallSegment[] {
  const out: WallSegment[] = []
  const horizontal = (w: WallSegment) => w.start[1] === w.end[1]
  for (const w of walls) {
    const prev = out[out.length - 1]
    const sameLine = prev && horizontal(prev) === horizontal(w) &&
      (horizontal(w) ? prev.start[1] === w.start[1] : prev.start[0] === w.start[0])
    if (prev && sameLine && prev.rooms.join() === w.rooms.join() &&
      Math.abs(prev.end[0] - w.start[0]) < EPS && Math.abs(prev.end[1] - w.start[1]) < EPS) {
      prev.end = w.end
      continue
    }
    out.push({ ...w })
  }
  return out.map((w, i) => ({ ...w, id: `w${i}` }))
}

export const wallLength = (w: Pick<WallSegment, 'start' | 'end'>) => Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])

/** Attach each opening to the wall segment its centre lies on. Throws if one is floating. */
export function placeOpenings(plan: Plan, walls: WallSegment[]): PlacedOpening[] {
  return plan.openings.map((o) => {
    const wall = walls.find((w) => onSegment(o.at, w) && fits(o, w))
    if (!wall) throw new Error(`Opening ${o.id} is not on a wall long enough to hold it`)
    const offset = Math.hypot(o.at[0] - wall.start[0], o.at[1] - wall.start[1])
    return { ...o, wallId: wall.id, offset }
  })
}

function onSegment(p: Vec2, w: WallSegment): boolean {
  const [x, y] = p
  if (w.start[1] === w.end[1]) return Math.abs(y - w.start[1]) < 0.01 && x >= w.start[0] - EPS && x <= w.end[0] + EPS
  return Math.abs(x - w.start[0]) < 0.01 && y >= w.start[1] - EPS && y <= w.end[1] + EPS
}

function fits(o: Opening, w: WallSegment): boolean {
  const off = Math.hypot(o.at[0] - w.start[0], o.at[1] - w.start[1])
  return off - o.width / 2 >= -0.01 && off + o.width / 2 <= wallLength(w) + 0.01
}

export const roomArea = (r: Room) => r.w * r.h
export const planArea = (p: Pick<Plan, 'rooms'>) => p.rooms.reduce((s, r) => s + roomArea(r), 0)
export const roomPerimeter = (r: Room) => 2 * (r.w + r.h)

export function roomAt(plan: Pick<Plan, 'rooms'>, p: Vec2): Room | undefined {
  return plan.rooms.find((r) => p[0] >= r.x - EPS && p[0] <= r.x + r.w + EPS && p[1] >= r.y - EPS && p[1] <= r.y + r.h + EPS)
}

/** Axis-aligned footprint of an item of width w (local x) and depth d (local z) at a heading. */
export function footprint(at: Vec2, rot: number, w: number, d: number): { x0: number; x1: number; y0: number; y1: number } {
  const turned = Math.round(((rot % 180) + 180) % 180) === 90
  const hw = (turned ? d : w) / 2
  const hd = (turned ? w : d) / 2
  return { x0: at[0] - hw, x1: at[0] + hw, y0: at[1] - hd, y1: at[1] + hd }
}

export type Box = ReturnType<typeof footprint>

export const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))

export const insideRoom = (b: Box, r: Room, tol = 0.02) =>
  b.x0 >= r.x - tol && b.x1 <= r.x + r.w + tol && b.y0 >= r.y - tol && b.y1 <= r.y + r.h + tol

export const ARCHWAY_WIDTH = 1.4

/** The quarter-circle a door leaf sweeps, approximated as a square on each side of the wall. */
export function doorSwing(o: PlacedOpening, wall: WallSegment): Box[] {
  // Openings this wide are archways (no leaf) in these plans.
  if (o.width >= ARCHWAY_WIDTH) return []
  const r = o.width
  if (wall.start[1] === wall.end[1]) {
    const x0 = o.at[0] - o.width / 2
    return [{ x0, x1: x0 + o.width, y0: o.at[1], y1: o.at[1] + r }, { x0, x1: x0 + o.width, y0: o.at[1] - r, y1: o.at[1] }]
  }
  const y0 = o.at[1] - o.width / 2
  return [{ x0: o.at[0], x1: o.at[0] + r, y0, y1: y0 + o.width }, { x0: o.at[0] - r, x1: o.at[0], y0, y1: y0 + o.width }]
}

const geometryCache = new WeakMap<Plan, { walls: WallSegment[]; openings: PlacedOpening[] }>()

/** Walls and placed openings for a plan, computed once (plans are immutable data). */
export function planGeometry(plan: Plan): { walls: WallSegment[]; openings: PlacedOpening[] } {
  let g = geometryCache.get(plan)
  if (!g) {
    const walls = buildWalls(plan)
    g = { walls, openings: placeOpenings(plan, walls) }
    geometryCache.set(plan, g)
  }
  return g
}
