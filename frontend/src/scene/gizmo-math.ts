/**
 * Pure geometry for direct manipulation (ItemGizmo) — wall snapping and rotation detents.
 * Kept model-free and side-effect-free so it unit-tests without a canvas (gizmo-math.test.ts).
 *
 * Convention (shared with placement.ts / collision.ts): scene coords are [x east, y north] in
 * metres; an item's rotation is degrees about up, 0 = facing +Y (north), and its footprint is
 * { width along its facing-perpendicular, depth along its facing } — so against a wall the depth
 * runs into the room.
 */
import type { Vec2, WallNode } from './types'

/** Mirror of WALL_THICKNESS in SceneCanvas.tsx — the snap reasons about the visible inner face. */
export const WALL_THICKNESS = 0.12
/** How close (metres) the dragged item's centre must get to a wall before it snaps flush. */
export const SNAP_DIST = 0.35

export interface WallSnap {
  position: Vec2
  rotation: number
  wallId: string
}

/** Nearest point on segment a→b to p, its clamped parameter t∈[0,1], and the distance. */
function projectToSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; dist: number } {
  const abx = b[0] - a[0], aby = b[1] - a[1]
  const len2 = abx * abx + aby * aby || 1
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / len2))
  const point: Vec2 = [a[0] + abx * t, a[1] + aby * t]
  return { point, t, dist: Math.hypot(p[0] - point[0], p[1] - point[1]) }
}

/** Snap orthogonal if within ~1.5° — walls are axis-aligned, so a flush facing should read clean. */
function snapOrthogonal(deg: number): number {
  const n = ((deg % 360) + 360) % 360
  for (const target of [0, 90, 180, 270, 360]) if (Math.abs(n - target) < 1.5) return target % 360
  return n
}

/**
 * If `pos` is within SNAP_DIST of a wall's face, return the flush pose: back face on the wall's
 * inner face, facing into the room (toward `pos`'s side), slid along the wall so the item's width
 * stays inside the run. Returns null if no wall is near enough or the nearest wall is too short.
 */
export function snapToWall(pos: Vec2, footprint: { width: number; depth: number }, walls: WallNode[]): WallSnap | null {
  let best: { wall: WallNode; proj: ReturnType<typeof projectToSegment> } | null = null
  for (const w of walls) {
    const proj = projectToSegment(pos, w.start, w.end)
    if (proj.dist < SNAP_DIST && (!best || proj.dist < best.proj.dist)) best = { wall: w, proj }
  }
  if (!best) return null

  const w = best.wall
  const len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1
  const dir: Vec2 = [(w.end[0] - w.start[0]) / len, (w.end[1] - w.start[1]) / len]

  // Inward normal = the perpendicular pointing toward the drop point (into the room).
  let nx = -dir[1], ny = dir[0]
  if (nx * (pos[0] - best.proj.point[0]) + ny * (pos[1] - best.proj.point[1]) < 0) { nx = -nx; ny = -ny }

  // Keep the item's width inside the usable run (half-thickness eaten at each corner).
  const half = footprint.width / 2
  const inset = WALL_THICKNESS / 2
  const minT = (inset + half) / len
  const maxT = 1 - minT
  if (minT > maxT) return null // wall too short for this item
  const t = Math.max(minT, Math.min(maxT, best.proj.t))

  const along: Vec2 = [w.start[0] + dir[0] * t * len, w.start[1] + dir[1] * t * len]
  const off = WALL_THICKNESS / 2 + footprint.depth / 2
  const position: Vec2 = [along[0] + nx * off, along[1] + ny * off]
  const rotation = snapOrthogonal((Math.atan2(nx, ny) * 180) / Math.PI)
  return { position, rotation, wallId: w.id }
}

/** Bearing (degrees, 0 = +Y, matching item rotation) from `centre` to `p`. */
export function bearing(centre: Vec2, p: Vec2): number {
  return (Math.atan2(p[0] - centre[0], p[1] - centre[1]) * 180) / Math.PI
}

/** Snap an angle to the nearest `step` degrees (rotation detents), normalised to [0, 360). */
export function detent(deg: number, step = 15): number {
  return ((Math.round(deg / step) * step) % 360 + 360) % 360
}
