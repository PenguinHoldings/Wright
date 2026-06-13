/**
 * Placement collision avoidance — keeps newly placed furniture from landing on top of
 * what's already in the scene. Deterministic and model-free (same discipline as the
 * waypoint index): the Resolver names a pose, this nudges it to the nearest free spot.
 *
 * Footprints are treated as axis-aligned boxes in the floor plane. Scene rotation is
 * degrees about up, 0 = facing +Y (north); at 0/180 the asset's `width` runs along X and
 * `depth` along Y, at 90/270 they swap. That's enough fidelity for "don't overlap" — we
 * don't need oriented-box precision to stop a coffee table spawning inside a sofa.
 */
import type { ItemNode, Vec2, ZoneNode } from './types'

export interface Footprint { width: number; depth: number }

/** Breathing room between footprints (metres) — a touch of clearance reads as deliberate. */
const PAD = 0.15

const unit = (v: Vec2): Vec2 => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}

/** Ray-cast point-in-polygon. */
function pointInPolygon(poly: Vec2[], p: Vec2): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    const hit = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi || 1e-9) + xi
    if (hit) inside = !inside
  }
  return inside
}

/** The four floor-plane corners of a footprint at `pos`/`rot` (0 = facing +Y). */
function footprintCorners(pos: Vec2, fp: Footprint, rot: number): Vec2[] {
  const rad = (rot * Math.PI) / 180
  const front: Vec2 = [Math.sin(rad), Math.cos(rad)] // depth axis (into room)
  const side: Vec2 = [Math.cos(rad), -Math.sin(rad)] // width axis (along wall)
  const hw = fp.width / 2
  const hd = fp.depth / 2
  return [[hw, hd], [hw, -hd], [-hw, hd], [-hw, -hd]].map(
    ([a, b]) => [pos[0] + side[0] * a + front[0] * b, pos[1] + side[1] * a + front[1] * b] as Vec2,
  )
}

/** The zone polygon containing `p`, or null. */
export function zoneForPoint(zones: ZoneNode[], p: Vec2): Vec2[] | null {
  return zones.find((z) => pointInPolygon(z.polygon, p))?.polygon ?? null
}

/**
 * Is the whole footprint inside the room? Each corner is pulled 5 cm toward the centre
 * before the test so a piece sitting flush against a wall (back corners on the zone's
 * centreline edge) still reads as contained — without that tolerance every against-wall
 * placement would be rejected.
 */
function footprintInZone(zone: Vec2[], pos: Vec2, fp: Footprint, rot: number): boolean {
  for (const c of footprintCorners(pos, fp, rot)) {
    const toC = unit([pos[0] - c[0], pos[1] - c[1]])
    const test: Vec2 = [c[0] + toC[0] * 0.05, c[1] + toC[1] * 0.05]
    if (!pointInPolygon(zone, test)) return false
  }
  return true
}

/** World half-extents [x, y] of a footprint at a given rotation (90°/270° swap the axes). */
function halfExtents(fp: Footprint, rotationDeg: number): [number, number] {
  const r = ((rotationDeg % 180) + 180) % 180
  const swap = Math.abs(r - 90) < 45
  return [(swap ? fp.depth : fp.width) / 2, (swap ? fp.width : fp.depth) / 2]
}

function aabbOverlap(aPos: Vec2, aFp: Footprint, aRot: number, bPos: Vec2, bFp: Footprint, bRot: number): boolean {
  const [ahx, ahy] = halfExtents(aFp, aRot)
  const [bhx, bhy] = halfExtents(bFp, bRot)
  return Math.abs(aPos[0] - bPos[0]) < ahx + bhx + PAD && Math.abs(aPos[1] - bPos[1]) < ahy + bhy + PAD
}

/** Does a footprint at `pos`/`rot` overlap any existing item (optionally ignoring one id)? */
export function collides(items: ItemNode[], pos: Vec2, fp: Footprint, rot: number, ignoreId?: string): boolean {
  return items.some(
    (it) => it.id !== ignoreId && aabbOverlap(pos, fp, rot, it.position, it.dimensions, it.rotation),
  )
}

export interface FreePositionOpts {
  /** Search radius (metres). */
  maxDist?: number
  /** Ignore this item id (e.g. when re-positioning an item, don't collide with itself). */
  ignoreId?: string
  /** Room polygon the footprint must stay inside — keeps the slide from crossing a wall
   *  or leaving the room. Omit to disable containment (item-only avoidance). */
  zone?: Vec2[] | null
}

/**
 * Return `desired` if it's a valid spot, otherwise the nearest valid position found by
 * stepping outward — first along `slideDir` (e.g. along the wall for wall-hugging pieces),
 * then along its perpendicular. "Valid" = clear of every other item AND (if a zone is
 * given) the whole footprint stays inside the room. Falls back to `desired` if nothing
 * within `maxDist` qualifies (accept the overlap rather than refuse the edit).
 */
export function findFreePosition(
  items: ItemNode[],
  desired: Vec2,
  fp: Footprint,
  rot: number,
  slideDir: Vec2,
  opts: FreePositionOpts = {},
): Vec2 {
  const { maxDist = 3, ignoreId, zone } = opts
  const valid = (p: Vec2) =>
    !collides(items, p, fp, rot, ignoreId) && (!zone || footprintInZone(zone, p, fp, rot))
  if (valid(desired)) return desired
  const dir = unit(slideDir)
  const perp: Vec2 = [-dir[1], dir[0]]
  const step = 0.25
  // Exhaust the primary slide axis FIRST (both directions, increasing distance), then fall
  // back to the perpendicular. A wall-hugging piece slides along the wall and only leaves
  // it if the whole run is blocked — it never gets pulled off the wall by a closer perp slot.
  for (const base of [dir, perp]) {
    for (let d = step; d <= maxDist + 1e-9; d += step) {
      for (const s of [1, -1]) {
        const cand: Vec2 = [desired[0] + base[0] * d * s, desired[1] + base[1] * d * s]
        if (valid(cand)) return cand
      }
    }
  }
  return desired
}
