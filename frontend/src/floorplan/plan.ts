/**
 * Plan: what every way of bringing a floor plan in produces, before it becomes a Scene.
 *
 * An AutoCAD file (detect.ts) and a plan drawn by hand (draw.ts) both end here, so the review
 * screen and the step into the design workspace are written once. Metres, +X east, +Y north.
 */
import type { OpeningNode, Scene, Vec2, WallNode, ZoneNode } from '../scene/types'
import { FLOOR_MAT, GARDEN_WALL_MAT, WALL_HEIGHT, WALL_MAT, emptyScene } from '../scene/build-rooms'
import { DEFAULT_DOOR, DEFAULT_WINDOW, clampOpeningPosition } from '../scene/openings'
import { DEFAULT_GARDEN_FLOOR, isOutdoorZone } from '../scene/outdoor'

export interface PlanWall {
  id: string
  a: Vec2
  b: Vec2
  exterior: boolean
}

export interface PlanRoom {
  id: string
  name: string
  category: string
  polygon: Vec2[]
  /** True when the name or use was not read from the plan, so the person should check it. */
  guessed?: boolean
}

export type PlanOpeningType = 'door' | 'window' | 'open'

export interface PlanOpening {
  /** True for a gap with nothing drawn in it: it might be a door, a passage or nothing. */
  guessed?: boolean
  id: string
  wallId: string
  /** `open` is a gap with no door in it: that stretch of wall is left out of the scene. */
  type: PlanOpeningType
  width: number
  /** Centre along the wall, 0..1 from `a`. */
  position: number
}

export interface Plan {
  walls: PlanWall[]
  rooms: PlanRoom[]
  openings: PlanOpening[]
}

export const ROOM_CATEGORIES = [
  'living', 'bedroom', 'kitchen', 'bathroom', 'hallway', 'office', 'balcony', 'garden',
] as const

const LABEL: Record<string, string> = {
  living: 'Living', bedroom: 'Bedroom', kitchen: 'Kitchen', bathroom: 'Bathroom',
  hallway: 'Hall / storage', office: 'Office', balcony: 'Balcony', garden: 'Garden',
}
export const categoryLabel = (category: string): string => LABEL[category] ?? category

export const dist = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1])

export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** Signed area (positive when the ring runs counter-clockwise). */
export function signedArea(poly: Vec2[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    s += x1 * y2 - x2 * y1
  }
  return s / 2
}

export const polygonArea = (poly: Vec2[]): number => Math.abs(signedArea(poly))

export const planArea = (plan: Plan): number => plan.rooms.reduce((s, r) => s + polygonArea(r.polygon), 0)

export function insidePolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Where a room's label goes: the inside point furthest from the walls, on a coarse grid. The
 *  centroid of an L-shaped room can fall outside it. */
export function labelPoint(poly: Vec2[]): Vec2 {
  const [x0, y0, x1, y1] = boundsOf(poly)
  let best: Vec2 = [(x0 + x1) / 2, (y0 + y1) / 2]
  let bestD = insidePolygon(best, poly) ? edgeDistance(best, poly) * 1.15 : -1 // prefer the middle
  const n = 14
  for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
    const p: Vec2 = [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * j) / n]
    if (!insidePolygon(p, poly)) continue
    const d = edgeDistance(p, poly)
    if (d > bestD) { bestD = d; best = p }
  }
  return best
}

function edgeDistance(p: Vec2, poly: Vec2[]): number {
  let d = Infinity
  for (let i = 0; i < poly.length; i++) d = Math.min(d, pointToSegment(p, poly[i], poly[(i + 1) % poly.length]))
  return d
}

export function pointToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)) : 0
  return dist(p, lerp(a, b, t))
}

export function boundsOf(pts: Vec2[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
  }
  return [x0, y0, x1, y1]
}

const slug = (s: string): string => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '')

/** The Scene a plan becomes: the same IR the workspace, drawings and bill already read. */
export function planToScene(plan: Plan, name: string, height = WALL_HEIGHT): Scene {
  const scene = emptyScene(name)
  const zones: ZoneNode[] = plan.rooms.map((r) => ({
    id: r.id,
    type: 'zone',
    name: r.name,
    category: r.category,
    polygon: r.polygon,
    floorMaterial: isOutdoorZone(r) ? { ...DEFAULT_GARDEN_FLOOR } : { ...FLOOR_MAT },
  }))
  const walls: WallNode[] = []
  const openings: OpeningNode[] = []

  for (const w of plan.walls) {
    const mid = lerp(w.a, w.b, 0.5)
    const touching = plan.rooms.filter((r) => r.polygon.some((p, i) => pointToSegment(mid, p, r.polygon[(i + 1) % r.polygon.length]) < 0.03))
    const outdoorOnly = touching.length > 0 && touching.every((r) => isOutdoorZone(r))
    const len = dist(w.a, w.b)
    const own = plan.openings.filter((o) => o.wallId === w.id).sort((p, q) => p.position - q.position)

    // Cut the open gaps out; what is left of the wall keeps its doors and windows.
    const pieces: [number, number][] = []
    let from = 0
    for (const o of own) {
      if (o.type !== 'open') continue
      const lo = Math.max(from, o.position * len - o.width / 2)
      const hi = Math.min(len, o.position * len + o.width / 2)
      if (lo - from > 0.05) pieces.push([from, lo])
      from = Math.max(from, hi)
    }
    if (len - from > 0.05) pieces.push([from, len])

    pieces.forEach(([lo, hi], i) => {
      const wall: WallNode = {
        id: pieces.length > 1 ? `${w.id}-${i}` : w.id,
        type: 'wall',
        start: lerp(w.a, w.b, lo / len),
        end: lerp(w.a, w.b, hi / len),
        // The open edge of a balcony or garden is a low wall, as in build-rooms.
        height: outdoorOnly && w.exterior ? 1.2 : height,
        exterior: w.exterior,
        material: outdoorOnly && w.exterior ? { ...GARDEN_WALL_MAT } : { ...WALL_MAT },
        semantic: `${touching.map((r) => slug(r.name)).join('_') || 'plan'}_wall`,
      }
      walls.push(wall)
      for (const o of own) {
        const at = o.position * len
        if (o.type === 'open' || at < lo || at > hi) continue
        const width = Math.min(o.width, hi - lo - 0.17)
        if (width < 0.3) continue
        openings.push({
          id: o.id,
          type: o.type,
          wallId: wall.id,
          width,
          height: o.type === 'door' ? DEFAULT_DOOR.height : DEFAULT_WINDOW.height,
          position: clampOpeningPosition(wall, width, (at - lo) / (hi - lo)),
          ...(o.type === 'window' ? { sill: DEFAULT_WINDOW.sill } : {}),
        })
      }
    })
  }
  return { ...scene, walls, zones, openings }
}
