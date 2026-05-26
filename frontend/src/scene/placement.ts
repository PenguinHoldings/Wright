/**
 * Placement resolver — constraint-based positioning for `place_object`.
 *
 * The model describes intent ("against the back wall, centered, 5cm off") instead of
 * picking from a dense table of pre-baked anchors. The math is deterministic here so the
 * cheap LLM never has to do geometry — the same idea as waypoints, one level down: the
 * waypoint names the SURFACE, the placement constraint names the POSE on that surface.
 *
 * Convention: an object's local axes are width (along the wall), depth (perpendicular to
 * the wall, pointing INTO the room), height (up). Scene rotation is degrees about up,
 * 0 = facing +Y (north).
 */
import type { Vec2 } from './types'
import type { WaypointRegistry, SurfaceWaypoint } from './waypoints'

export type Alignment = 'left' | 'center' | 'right' | number

export interface PlacementConstraint {
  /** Surface waypoint name to align against — e.g. 'wall:back'. */
  against: string
  /** Where along the wall: 'left' / 'center' / 'right' or 0..1. Default center. */
  align?: Alignment
  /** Gap between the asset's back face and the wall surface, in metres. Default 0.05. */
  clearance?: number
}

export interface AssetFootprint {
  width: number   // along the wall
  depth: number   // perpendicular (away from the wall, into the room)
}

export interface ResolvedPose {
  position: Vec2
  rotation: number
}

/** Wall thickness (metres). Mirrors WALL_THICKNESS in SceneCanvas.tsx — both numbers must
 *  match so the placement math reasons about the visible inner face of the wall, not the
 *  centerline the Scene IR stores. */
const WALL_THICKNESS = 0.12
/** Each end of the wall is eaten by the adjacent wall's half-thickness at the corner, so
 *  the usable inside length is shorter than wall.end - wall.start by this much per side. */
const CORNER_INSET = WALL_THICKNESS / 2

/** Map 'left' | 'center' | 'right' | 0..1 → fractional t along the wall. */
function alignmentToT(a: Alignment | undefined): number {
  if (a == null) return 0.5
  if (typeof a === 'number') return Math.max(0, Math.min(1, a))
  if (a === 'left') return 0
  if (a === 'right') return 1
  return 0.5
}

/** Snap rotation to the nearest 90° if very close — sofa-against-wall should not drift
 *  by 0.4° just because the wall coordinates were authored imprecisely. */
function snapOrthogonal(deg: number): number {
  const n = ((deg % 360) + 360) % 360
  for (const target of [0, 90, 180, 270, 360]) {
    if (Math.abs(n - target) < 1.5) return target % 360
  }
  return n
}

/**
 * Resolve a constraint to a concrete pose. Returns null if the asset is wider than the
 * wall (so the caller can fall back to a different surface or report the failure).
 */
export function resolveAgainst(
  reg: WaypointRegistry,
  asset: AssetFootprint,
  c: PlacementConstraint,
): ResolvedPose | null {
  const surf: SurfaceWaypoint | undefined = reg.surfaces[c.against]
  if (!surf) return null

  const clearance = c.clearance ?? 0.05
  const wallVec: Vec2 = [surf.end[0] - surf.start[0], surf.end[1] - surf.start[1]]
  const wallLen = Math.hypot(wallVec[0], wallVec[1])
  if (wallLen < 1e-3) return null

  // The Scene IR's wall.start/end are the wall CENTERLINE, but adjacent walls eat half
  // their thickness at each corner. The asset can only live in the inner usable run.
  const usableLen = wallLen - 2 * CORNER_INSET
  if (usableLen <= 0 || asset.width > usableLen) return null

  const wallDir: Vec2 = [wallVec[0] / wallLen, wallVec[1] / wallLen]

  // Clamp t (now over the usable inside length) so the asset's footprint fits between the
  // inset corners, never poking past either side wall.
  const halfWidthFraction = asset.width / 2 / usableLen
  const tRaw = alignmentToT(c.align)
  const t = Math.max(halfWidthFraction, Math.min(1 - halfWidthFraction, tRaw))

  // Walk t along the INSIDE run (start + CORNER_INSET … end - CORNER_INSET), then step away
  // from the wall by (wall_thickness/2 + depth/2 + clearance) along the inward normal — that
  // lands the asset's back face exactly `clearance` off the visible inner face of the wall.
  const insideStart = CORNER_INSET + t * usableLen
  const along: Vec2 = [surf.start[0] + wallDir[0] * insideStart, surf.start[1] + wallDir[1] * insideStart]
  const off = WALL_THICKNESS / 2 + asset.depth / 2 + clearance
  const position: Vec2 = [along[0] + surf.normal[0] * off, along[1] + surf.normal[1] * off]

  // Rotation: object's "front" (its +Y in local frame at rotation 0) should face the
  // inward normal — i.e. away from the wall. degrees, 0 = facing +Y/north.
  const rotation = snapOrthogonal((Math.atan2(surf.normal[0], surf.normal[1]) * 180) / Math.PI)

  return { position, rotation }
}
