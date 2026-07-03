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
import type { WaypointRegistry, SurfaceWaypoint, WallRelation } from './waypoints'
import { resolveWall, surfaceLabels } from './waypoints'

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

/**
 * The unified `at:` placement argument (structural change 2). One arg over every waypoint
 * type, optionally with a relation — replacing the old against / anchor_waypoint split.
 * Accepts a bare waypoint string or a structured object; the dispatch layer coerces it to
 * a concrete pose here so the tool surface stays small.
 */
export interface AtSpec {
  /** The waypoint to anchor to: wall:* | anchor:* | focal_point:* | region:*. */
  ref?: string
  /** Optional relation, for relational walls or flanking a focal point. */
  relation?: WallRelation
  /** Second waypoint a wall relation is measured against, e.g. relative_to='wall:back'. */
  relative_to?: string
  /** Position along a wall: 'left' | 'center' | 'right' | 0..1. */
  align?: Alignment
  /** Explicit floor position [x, y] in metres — the direct-manipulation path (gizmo drag/
   *  keyboard nudge). Bypasses waypoint resolution; `rotation` sets facing (default 0). */
  position?: Vec2
  rotation?: number
}

/**
 * Resolve an `at:` spec to a concrete pose + a human label, or null on failure. Maps onto
 * the existing deterministic resolvers:
 *   - wall:*                          → against that wall (with align)
 *   - {ref/relative_to + relation}    → relational wall, placed against the resolved wall
 *   - focal_point:* (+ left/right_of) → the facing or flanking anchor of that focal point
 *   - anchor:*                        → that anchor's pose
 *   - region:*                        → centre of that region
 */
/** Either a resolved pose+label, or a model-readable reason it couldn't resolve. The error
 *  text is fed back to the Resolver in the agentic loop so it can self-correct (e.g. a
 *  too-narrow wall tells the model to pick a wider one). */
export type AtResult = { pose: ResolvedPose; label: string } | { error: string }

/** Was the placement against a real wall that's simply too narrow for the asset? Produces a
 *  specific, recoverable message rather than a generic "couldn't place". */
function wallFitError(reg: WaypointRegistry, ref: string, footprint: AssetFootprint): string {
  const surf = reg.surfaces[ref]
  if (!surf) return `unknown placement target '${ref}'`
  const wallLen = Math.hypot(surf.end[0] - surf.start[0], surf.end[1] - surf.start[1])
  const usable = wallLen - 2 * CORNER_INSET
  if (footprint.width > usable) {
    return (
      `'${ref}' is only ~${usable.toFixed(1)} m of usable run but this item is ${footprint.width.toFixed(1)} m wide — ` +
      `it won't fit. Pick a wider wall, or place it free-standing against a focal_point, anchor, or in a region.`
    )
  }
  return `couldn't place against '${ref}'`
}

export function resolveAt(
  reg: WaypointRegistry,
  footprint: AssetFootprint,
  at: string | AtSpec,
): AtResult {
  const spec: AtSpec = typeof at === 'string' ? { ref: at } : at

  // Direct manipulation: an explicit position skips waypoint resolution entirely.
  if (spec.position) {
    return { pose: { position: spec.position, rotation: spec.rotation ?? 0 }, label: 'by hand' }
  }

  const ref = spec.ref ?? ''
  const anchorPose = (name: string): AtResult => {
    const aw = reg.anchors[name]
    return aw
      ? { pose: { position: aw.position, rotation: aw.rotation }, label: name }
      : { error: `no such placement anchor '${name}' in this scene` }
  }

  // Relational wall: "the wall opposite wall:back", "the wall left of the window wall".
  if (spec.relation && (spec.relative_to || ref.startsWith('wall:')) && !ref.startsWith('focal_point:')) {
    const base = spec.relative_to ?? ref
    const wallId = resolveWall(reg, { relation: spec.relation, relativeTo: base })
    const name = wallId ? surfaceLabels(reg, wallId)[0] : undefined
    if (!name) return { error: `couldn't resolve the wall ${spec.relation} of '${base}'` }
    const pose = resolveAgainst(reg, footprint, { against: name, align: spec.align })
    return pose ? { pose, label: `against ${spec.relation} ${base}` } : { error: wallFitError(reg, name, footprint) }
  }

  // Flank / face a focal point.
  if (ref.startsWith('focal_point:')) {
    const key = ref.split(':')[1]
    if (spec.relation === 'left_of') return anchorPose(`anchor:flank_${key}_left`)
    if (spec.relation === 'right_of') return anchorPose(`anchor:flank_${key}_right`)
    return anchorPose(`anchor:facing_${key}`)
  }

  if (ref.startsWith('wall:')) {
    const pose = resolveAgainst(reg, footprint, { against: ref, align: spec.align })
    return pose ? { pose, label: `against ${ref}` } : { error: wallFitError(reg, ref, footprint) }
  }

  if (ref.startsWith('anchor:')) return anchorPose(ref)

  if (ref.startsWith('region:')) {
    const r = reg.regions[ref]
    if (!r) return { error: `unknown region '${ref}'` }
    const [min, max] = r.bounds
    return { pose: { position: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2], rotation: 180 }, label: `centre of ${ref}` }
  }

  return { error: `couldn't understand placement target '${ref || JSON.stringify(at)}'` }
}
