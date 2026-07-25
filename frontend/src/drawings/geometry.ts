/**
 * Plan geometry — the scene IR projected into 2D drawing space.
 *
 * This is the compile step the architecture always implied but never had: the same IR the
 * viewport rasterises to pixels is here reduced to linework a contractor can read. Nothing
 * here invents information — every number comes from walls, openings, zones, items or
 * annotations that already exist in the scene.
 *
 * Coordinate handling: the IR is metres with the origin at the south-west corner, +X east,
 * +Y north (see types.ts). SVG's Y axis points down, so `project()` flips it. Everything
 * downstream works in SVG units, so a sheet renderer never has to think about the flip.
 */
import type { OpeningNode, Scene, Vec2, WallNode, ZoneNode } from '../scene/types'

/** Drawn wall thickness in metres. The IR has no thickness — walls are centrelines — so a
 *  plan has to pick one. These are the conventional residential values in Egypt: a 25 cm
 *  exterior envelope and 12 cm interior partitions. */
export const WALL_THICKNESS = { exterior: 0.25, interior: 0.12 } as const

export interface Projection {
  /** Scene metres -> SVG units. */
  scale: number
  /** Scene bounds in metres. */
  min: Vec2
  max: Vec2
  /** Project a scene point into SVG space. */
  project: (p: Vec2) => Vec2
  /** Project a scalar length. */
  len: (m: number) => number
}

/** Fit the scene's footprint into a drawing area, preserving aspect and centring it. */
export function fitProjection(scene: Scene, area: { x: number; y: number; w: number; h: number }): Projection {
  const xs: number[] = []
  const ys: number[] = []
  for (const w of scene.walls) {
    xs.push(w.start[0], w.end[0])
    ys.push(w.start[1], w.end[1])
  }
  // Degenerate scenes (no walls) still need a sane box rather than NaN everywhere.
  const min: Vec2 = [xs.length ? Math.min(...xs) : 0, ys.length ? Math.min(...ys) : 0]
  const max: Vec2 = [xs.length ? Math.max(...xs) : 1, ys.length ? Math.max(...ys) : 1]

  const spanX = Math.max(max[0] - min[0], 0.001)
  const spanY = Math.max(max[1] - min[1], 0.001)
  const scale = Math.min(area.w / spanX, area.h / spanY)

  // Centre the drawing in its area.
  const ox = area.x + (area.w - spanX * scale) / 2
  const oy = area.y + (area.h - spanY * scale) / 2

  return {
    scale,
    min,
    max,
    len: (m) => m * scale,
    // The (max[1] - y) term is the Y flip: scene north ends up at the top of the sheet.
    project: ([x, y]) => [ox + (x - min[0]) * scale, oy + (max[1] - y) * scale],
  }
}

export const wallThickness = (w: WallNode): number =>
  w.exterior ? WALL_THICKNESS.exterior : WALL_THICKNESS.interior

export const wallLength = (w: WallNode): number =>
  Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])

/** Unit direction along the wall, and the unit normal to it. */
export function wallAxes(w: WallNode): { dir: Vec2; normal: Vec2 } {
  const len = wallLength(w) || 1
  const dir: Vec2 = [(w.end[0] - w.start[0]) / len, (w.end[1] - w.start[1]) / len]
  return { dir, normal: [-dir[1], dir[0]] }
}

const add = (p: Vec2, d: Vec2, k: number): Vec2 => [p[0] + d[0] * k, p[1] + d[1] * k]

/** The four corners of a wall's plan footprint, in scene metres. */
export function wallQuad(w: WallNode): [Vec2, Vec2, Vec2, Vec2] {
  const { normal } = wallAxes(w)
  const h = wallThickness(w) / 2
  return [
    add(w.start, normal, h),
    add(w.end, normal, h),
    add(w.end, normal, -h),
    add(w.start, normal, -h),
  ]
}

export interface OpeningGeometry {
  opening: OpeningNode
  wall: WallNode
  /** Centre of the opening on the wall centreline, in scene metres. */
  center: Vec2
  /** The two jamb points along the wall centreline. */
  jambs: [Vec2, Vec2]
  /** Footprint quad of the gap, slightly overscanned across the wall so it fully clears. */
  quad: [Vec2, Vec2, Vec2, Vec2]
  dir: Vec2
  normal: Vec2
}

/** Resolve every opening against its wall. Openings whose wall is missing are dropped
 *  rather than throwing — a half-valid scene should still draw. */
export function openingGeometry(scene: Scene): OpeningGeometry[] {
  const out: OpeningGeometry[] = []
  for (const o of scene.openings) {
    const wall = scene.walls.find((w) => w.id === o.wallId)
    if (!wall) continue

    const { dir, normal } = wallAxes(wall)
    const center = add(wall.start, dir, wallLength(wall) * o.position)
    const half = o.width / 2
    const jambs: [Vec2, Vec2] = [add(center, dir, -half), add(center, dir, half)]
    // Overscan the gap across the wall so the erase covers the poché edge cleanly.
    const t = wallThickness(wall) / 2 + 0.02
    out.push({
      opening: o,
      wall,
      center,
      jambs,
      dir,
      normal,
      quad: [
        add(jambs[0], normal, t),
        add(jambs[1], normal, t),
        add(jambs[1], normal, -t),
        add(jambs[0], normal, -t),
      ],
    })
  }
  return out
}

/** Shoelace area of a zone polygon, m². */
export function zoneArea(zone: ZoneNode): number {
  const p = zone.polygon
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]
    const [x2, y2] = p[(i + 1) % p.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

/** Where to anchor a room's label: the interior point furthest from any edge (an approximate
 *  pole of inaccessibility, found by grid sampling then refining).
 *
 *  The bounding-box centre is not good enough. Bedroom 2 is an L wrapping the bathroom, and
 *  its bbox centre lands exactly on a partition — the label printed across a wall. */
export function zoneLabelPoint(zone: ZoneNode): Vec2 {
  const p = zone.polygon
  const xs = p.map((q) => q[0])
  const ys = p.map((q) => q[1])
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)]
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)]

  let best: Vec2 = [(x0 + x1) / 2, (y0 + y1) / 2]
  let bestD = -Infinity

  // Coarse grid, then two refinement passes around the winner.
  let step = Math.max((x1 - x0) / 24, (y1 - y0) / 24, 0.05)
  let [cx0, cx1, cy0, cy1] = [x0, x1, y0, y1]
  for (let pass = 0; pass < 3; pass++) {
    for (let x = cx0; x <= cx1; x += step) {
      for (let y = cy0; y <= cy1; y += step) {
        const q: Vec2 = [x, y]
        if (!pointInPolygon(q, p)) continue
        const d = distanceToEdges(q, p)
        if (d > bestD) { bestD = d; best = q }
      }
    }
    cx0 = best[0] - step; cx1 = best[0] + step
    cy0 = best[1] - step; cy1 = best[1] + step
    step /= 4
  }
  return best
}

/** Shortest distance from a point to any polygon edge. */
function distanceToEdges([px, py]: Vec2, poly: Vec2[]): number {
  let min = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j]
    const [bx, by] = poly[i]
    const dx = bx - ax
    const dy = by - ay
    const lenSq = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
    min = Math.min(min, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)))
  }
  return min
}

export function pointInPolygon([x, y]: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    const hit = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (hit) inside = !inside
  }
  return inside
}
