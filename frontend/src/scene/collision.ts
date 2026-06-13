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
import type { ItemNode, Vec2 } from './types'

export interface Footprint { width: number; depth: number }

/** Breathing room between footprints (metres) — a touch of clearance reads as deliberate. */
const PAD = 0.15

const unit = (v: Vec2): Vec2 => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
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

/**
 * Return `desired` if it's clear, otherwise the nearest free position found by stepping
 * outward — first along `slideDir` (e.g. along the wall for wall-hugging pieces), then
 * along its perpendicular. Falls back to `desired` if nothing within `maxDist` is free
 * (accept the overlap rather than refuse the edit — the designer can always move it).
 */
export function findFreePosition(
  items: ItemNode[],
  desired: Vec2,
  fp: Footprint,
  rot: number,
  slideDir: Vec2,
  maxDist = 3,
  ignoreId?: string,
): Vec2 {
  if (!collides(items, desired, fp, rot, ignoreId)) return desired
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
        if (!collides(items, cand, fp, rot, ignoreId)) return cand
      }
    }
  }
  return desired
}
