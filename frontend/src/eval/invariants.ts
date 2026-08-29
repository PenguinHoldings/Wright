/**
 * Tier 2a — HARD scene invariants.
 *
 * Deliberately NOT a taste rubric. Every check here is something that is simply broken in
 * any style, in any decade: furniture inside other furniture, a piece with no floor under
 * it, a blocked doorway, a wardrobe across a window, an asset key that does not exist.
 * Composition heuristics ("seating within 2.5 m", "one plant per room") are excluded on
 * purpose — those are invented thresholds, they measure conformance to a style guide rather
 * than quality, and they belong in the pairwise/preference tier where humans judge them.
 *
 * This runs on the scene IR, not the viewport. It reuses the exact geometry the placement
 * system already trusts in production (collides / zoneForPoint / sceneObstacles), so it is
 * cheap and it cannot disagree with what the editor itself considers a legal placement.
 *
 * "Empty room" was tried here and removed: it fired on every single-edit turn, because a
 * turn asked to widen a window is not failing by leaving the room unfurnished. Completeness
 * is a property of a whole session, not of a scene, and belongs in the preference tier.
 */
import type { ItemNode, Scene } from '../scene/types'
import { collides, isNonBlocking, zoneForPoint, zoneNodeForPoint, blockingObstacle } from '../scene/collision'
import { sceneObstacles, TALL_ITEM_HEIGHT, windowObstacles } from '../scene/obstacles'
import { getMeasuredFootprint } from '../scene/asset-metrics'
import { allAssets } from '../scene/asset-catalog'

export type InvariantId =
  | 'overlapping_items'
  | 'item_outside_any_room'
  | 'blocked_circulation'
  | 'tall_item_across_window'
  | 'unknown_asset_key'
  | 'orphan_opening'
  | 'duplicate_anchor_piece'

export interface Violation {
  id: InvariantId
  /** Human-readable, and specific enough to debug from the failure message alone. */
  detail: string
  itemId?: string
  zoneId?: string
}

/** Footprint of a placed item — measured from the real GLB where we have it, declared
 *  dimensions otherwise. Same precedence the mutators use. */
const footprintOf = (it: ItemNode) => {
  const fp = getMeasuredFootprint(it.assetKey) ?? it.dimensions
  return { width: fp.width, depth: fp.depth }
}

const categoryOf = (assetKey: string): string => assetKey.split('.')[0] ?? ''

/** One anchor piece per room: a bedroom has one bed, a living room one sofa. A second is
 *  almost always the model failing to read the scene snapshot, which the prompt explicitly
 *  warns about. Not taste — nobody specifies two beds in one bedroom by accident. */
const ANCHOR_BY_ROOM: Record<string, string> = {
  bedroom: 'bed',
  // NOT living/sofa: two sofas in a living room is a normal arrangement (an L, or a sofa
  // plus a loveseat). Flagging it would be exactly the invented rule this tier avoids.
}

export function checkInvariants(scene: Scene): Violation[] {
  const v: Violation[] = []
  const known = new Set(allAssets().map((a) => a.key))

  // --- data integrity ---------------------------------------------------------------
  const wallIds = new Set(scene.walls.map((w) => w.id))
  for (const o of scene.openings) {
    if (!wallIds.has(o.wallId)) {
      v.push({ id: 'orphan_opening', detail: `${o.type} ${o.id} references missing wall ${o.wallId}` })
    }
  }

  for (const it of scene.items) {
    // An asset key the catalog does not contain cannot render. This is the whole
    // hallucinated-asset failure class, caught structurally.
    if (known.size > 0 && !known.has(it.assetKey)) {
      v.push({ id: 'unknown_asset_key', detail: `item ${it.id} uses '${it.assetKey}', not in the catalog`, itemId: it.id })
    }

    // Every piece needs floor under it.
    if (!zoneForPoint(scene.zones, it.position)) {
      v.push({ id: 'item_outside_any_room', detail: `item ${it.id} (${it.assetKey}) sits outside every room`, itemId: it.id })
    }

    const fp = footprintOf(it)

    // Item-vs-item. Rugs lie under furniture and art hangs on walls, so they are exempt
    // exactly as they are during placement.
    if (!isNonBlocking(it.assetKey)) {
      const others = scene.items.filter((o) => o.id !== it.id && !isNonBlocking(o.assetKey))
      if (collides(others, it.position, fp, it.rotation, it.id)) {
        v.push({ id: 'overlapping_items', detail: `item ${it.id} (${it.assetKey}) overlaps another piece`, itemId: it.id })
      }
    }

    // Doorways and the kitchen run: blocking these makes a room unusable, not unfashionable.
    // Rugs, art and mirrors are exempt for the same reason they are exempt from item
    // collision -- they lie flat underfoot or hang on a wall, so they obstruct nobody. A
    // session fixture caught this: a 2m rug in a 6x5 room cannot miss the door clearance
    // strip, and a rug across a threshold is something you walk on, not a blockage.
    if (!isNonBlocking(it.assetKey)) {
      const blocked = blockingObstacle(sceneObstacles(scene, 0), it.position, fp, it.rotation)
      if (blocked) {
        v.push({ id: 'blocked_circulation', detail: `item ${it.id} (${it.assetKey}) blocks ${blocked}`, itemId: it.id })
      }
    }

    // A tall piece across a window kills the daylight the room was designed around.
    if (it.dimensions.height >= TALL_ITEM_HEIGHT) {
      const w = blockingObstacle(windowObstacles(scene), it.position, fp, it.rotation)
      if (w) {
        v.push({ id: 'tall_item_across_window', detail: `tall item ${it.id} (${it.assetKey}) stands across ${w}`, itemId: it.id })
      }
    }
  }

  // --- per-room checks --------------------------------------------------------------
  for (const z of scene.zones) {
    const inZone = scene.items.filter((it) => zoneNodeForPoint(scene.zones, it.position)?.id === z.id)

    const anchor = ANCHOR_BY_ROOM[(z.category ?? '').toLowerCase()]
    if (anchor) {
      const n = inZone.filter((it) => categoryOf(it.assetKey) === anchor).length
      if (n > 1) {
        v.push({ id: 'duplicate_anchor_piece', detail: `${z.name} has ${n} ${anchor}s`, zoneId: z.id })
      }
    }
  }

  return v
}

/** Violations of the given ids only — lets a fixture opt out of a check it deliberately
 *  exercises (e.g. an empty-room fixture that is testing something else entirely). */
export const violationsExcept = (scene: Scene, ignore: InvariantId[]): Violation[] =>
  checkInvariants(scene).filter((x) => !ignore.includes(x.id))

/** Compact one-line summary for a test failure message. */
export const formatViolations = (vs: Violation[]): string =>
  vs.length === 0 ? 'no violations' : vs.map((x) => `[${x.id}] ${x.detail}`).join('\n')
