/**
 * Curated layouts — hand-composed room arrangements the compiler places verbatim.
 *
 * The scheme expanders (schemes.ts) compose a room from rules, which is the right behaviour
 * for an arbitrary flat. For the demo flat specifically, the arrangement is art-directed:
 * someone placed each piece with the asset picker and that composition is the target. When a
 * room has an entry here, `furnishRoom` places these exact items instead of computing.
 *
 * ⚠️ WHAT THIS MEANS, SAID PLAINLY. For a room with a curated layout, the agent is choosing
 * to furnish it and the placement is a lookup — not a composition. Everything downstream is
 * still real: the items go through the ordinary dispatch, so collision, undo, edit-memory,
 * the bill and the furniture drawing all behave exactly as they would otherwise. But the
 * narration must not claim the agent worked out where things go in these rooms, because in
 * these rooms it did not.
 *
 * Rooms with no entry fall through to the rules, so this is per-room, not all-or-nothing.
 *
 * Positions are absolute scene coordinates (metres, x east / y north) and therefore tied to
 * the demo plan's geometry. Change the floor plan and these must be re-composed — which is
 * the cost of pinning, and the reason the rule-based path stays the default.
 *
 * To (re)generate: compose the room with the asset picker (?dev → Assets), then "copy
 * layout" and paste the emitted block into CURATED below.
 */
import type { Vec2 } from './types'

export interface PinnedItem {
  assetKey: string
  position: Vec2
  /** Degrees, 0 = facing north (+y). */
  rotation: number
}

/**
 * zone id → the exact pieces that room should contain.
 *
 * Empty until a layout is art-directed and pasted in; every room falls through to the
 * scheme compiler while this is empty, so the demo behaves exactly as before.
 */
export const CURATED: Record<string, PinnedItem[]> = {
  // Living / Dining — art-directed 2026-07-27, the one room the demo shoots.
  // Every other room is absent on purpose and still compiles from the rules.
  zone_living: [
    { assetKey: 'sofa.white_linen', position: [3.38, 7.33], rotation: 180 },
    { assetKey: 'table.coffee_glass', position: [3.40, 5.94], rotation: 0 },
    { assetKey: 'plant.potted_large', position: [0.76, 4.86], rotation: 180 },
    { assetKey: 'plant.potted_large', position: [6.52, 7.39], rotation: 270 },
    { assetKey: 'chair.arm_modern', position: [1.50, 5.90], rotation: 90 },
    { assetKey: 'art.framed_photo', position: [3.10, 4.48], rotation: 0 },
    // 359° rather than 0 is deliberate — a rug that is a degree off-square reads as laid,
    // not as placed by a machine.
    { assetKey: 'rug.vintage_asia', position: [3.50, 5.98], rotation: 359 },
  ],
}

/** The curated layout for a zone, or null to fall through to the rule-based expanders. */
export function curatedFor(zoneId: string): PinnedItem[] | null {
  const pinned = CURATED[zoneId]
  return pinned && pinned.length > 0 ? pinned : null
}

export const hasCuratedLayout = (zoneId: string): boolean => curatedFor(zoneId) !== null
