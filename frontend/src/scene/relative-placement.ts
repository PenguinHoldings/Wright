/**
 * Placing anything relative to anything.
 *
 * WHY. Every placement used to be absolute — a waypoint or coordinates — so an intent like
 * "chairs at the table, facing it" had to be turned by the model into a position and a heading
 * per chair, by hand, with no way to check the arithmetic. It got them wrong exactly as you
 * would expect: chairs with their backs to the table, armchairs not squared to the sofa. And
 * looking at the result did not help, because fixing it needed the same arithmetic that
 * produced the mistake.
 *
 * THE GENERAL FORM, not a list of cases. Two independent things:
 *
 *   WHERE — a point in the ANCHOR'S OWN FRAME. A bearing in degrees (0 = the anchor's forward,
 *           90 = its right) plus a clear gap from its footprint; or a raw local offset. Because
 *           the frame rotates with the anchor, "in front of the sofa" stays in front when the
 *           sofa is turned.
 *   WHICH WAY — a heading, resolved separately, and able to point at ANY thing: another piece,
 *           a waypoint, a window, or an absolute angle.
 *
 * The familiar relations are then just names for points in that frame — `facing` is bearing 0
 * looking back, `around` is bearing 360·i/n looking inward — and nothing about a table, a sofa
 * or a chair appears anywhere in the geometry.
 */
import type { ItemNode, Vec2 } from './types'

export interface Footprint { width: number; depth: number }

/** Shorthand names for common points in the anchor's frame. Sugar, not special cases. */
export type Relation = 'facing' | 'beside' | 'behind' | 'under' | 'around' | 'on'

export interface RelativeSpec {
  /** Bearing in the anchor's frame: 0 = its forward, 90 = its right, 180 = behind it. */
  bearing?: number
  /** Clear gap between the two footprints along that bearing. */
  gap?: number
  /** Explicit offset in the anchor's frame, [across, along], metres. Overrides bearing/gap. */
  offset?: Vec2
  /** A shorthand that sets bearing (and, for `around`, spreads by index/count). */
  relation?: Relation
  side?: 'left' | 'right'
  index?: number
  count?: number
}

/** A full pose in the anchor's frame: where, which way, and how high off the floor. */
export interface Pose { position: Vec2; rotation: number; elevation: number }

const rad = (d: number) => (d * Math.PI) / 180
/** The anchor's forward direction in scene axes (0° = +y north, 90° = +x east). */
const forward = (deg: number): Vec2 => [Math.sin(rad(deg)), Math.cos(rad(deg))]
/** The anchor's right-hand direction. */
const right = (deg: number): Vec2 => [Math.cos(rad(deg)), -Math.sin(rad(deg))]

/** Heading that points from `at` toward `target`. */
export const headingToward = (at: Vec2, target: Vec2): number =>
  (Math.atan2(target[0] - at[0], target[1] - at[1]) * 180) / Math.PI

/** Gaps that read as deliberate rather than accidental. */
const DEFAULT_GAP = 0.2

/** Resolve a shorthand to a bearing in the anchor's frame. */
function bearingFor(spec: RelativeSpec): number {
  if (typeof spec.bearing === 'number') return spec.bearing
  switch (spec.relation) {
    case 'behind': return 180
    case 'beside': return spec.side === 'left' ? 270 : 90
    case 'under': case 'on': return 0
    case 'around': {
      const n = Math.max(1, spec.count ?? 4)
      return (360 * (Math.max(0, spec.index ?? 0) % n)) / n
    }
    default: return 0        // `facing`, and the bare default: in front of the anchor
  }
}

/**
 * Where the piece goes, in scene coordinates.
 *
 * The gap is measured against the anchor's half-extent ALONG THE BEARING, so a piece placed
 * beside a long sofa clears its length and one placed in front clears its depth — without the
 * caller knowing which dimension applies.
 */
export function relativePosition(
  anchor: ItemNode,
  anchorFp: Footprint,
  me: Footprint,
  spec: RelativeSpec,
): Vec2 {
  const f = forward(anchor.rotation)
  const r = right(anchor.rotation)
  const p = anchor.position

  if (spec.relation === 'under') return [p[0], p[1]]

  // ON TOP. The same frame, bounded: the offset is measured from the anchor's centre and
  // clamped so the piece stays wholly on the surface rather than being pushed clear of it —
  // which is the ONLY thing that distinguishes standing on something from standing next to
  // it. Several pieces on one surface spread evenly across its width.
  if (spec.relation === 'on') {
    const limX = Math.max(0, (anchorFp.width - me.width) / 2)
    const limY = Math.max(0, (anchorFp.depth - me.depth) / 2)
    let across = spec.offset ? spec.offset[0] : 0
    let along = spec.offset ? spec.offset[1] : 0
    if (!spec.offset && spec.count && spec.count > 1) {
      const n = spec.count
      across = limX === 0 ? 0 : -limX + (2 * limX * (Math.max(0, spec.index ?? 0) % n)) / (n - 1)
    }
    across = Math.max(-limX, Math.min(limX, across))
    along = Math.max(-limY, Math.min(limY, along))
    return [p[0] + r[0] * across + f[0] * along, p[1] + r[1] * across + f[1] * along]
  }

  let across: number
  let along: number
  if (spec.offset) {
    ;[across, along] = spec.offset
  } else {
    const b = rad(bearingFor(spec))
    const ux = Math.sin(b), uy = Math.cos(b)     // unit vector in the anchor's frame
    // Half-extent of an axis-aligned box in direction (ux, uy) — the ellipse approximation
    // that makes a gap mean the same thing on a long side and a short one.
    const reach = Math.hypot(ux * (anchorFp.width / 2), uy * (anchorFp.depth / 2))
      + (spec.gap ?? DEFAULT_GAP)
      + Math.hypot(ux * (me.width / 2), uy * (me.depth / 2))
    across = ux * reach
    along = uy * reach
  }
  return [p[0] + r[0] * across + f[0] * along, p[1] + r[1] * across + f[1] * along]
}

/** The heading implied by a shorthand, when the caller gave no explicit `face`. */
export function impliedFacing(
  anchor: ItemNode,
  position: Vec2,
  spec: RelativeSpec,
): number {
  // `facing` and `around` look back at the anchor; everything else inherits its heading so a
  // group stays square.
  if (spec.relation === 'facing' || spec.relation === 'around') return headingToward(position, anchor.position)
  return anchor.rotation
}

/**
 * The whole pose. Height is the third axis of the same frame and nothing more: a piece placed
 * `on` something starts at that thing's top, everything else starts at the anchor's own level
 * (so a lamp beside a table on a mezzanine stays on the mezzanine).
 */
export function relativePose(
  anchor: ItemNode,
  anchorFp: Footprint,
  me: Footprint,
  spec: RelativeSpec,
): Pose {
  const position = relativePosition(anchor, anchorFp, me, spec)
  const base = anchor.elevation ?? 0
  return {
    position,
    rotation: impliedFacing(anchor, position, spec),
    elevation: spec.relation === 'on' ? base + anchor.dimensions.height : base,
  }
}
