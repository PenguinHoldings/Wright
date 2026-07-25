/**
 * Static obstacles — the floor space furniture must NOT occupy that isn't itself an item:
 *
 *   • door clearance — a swing-and-approach strip through every doorway. Blocking a door
 *     is the single worst placement a run can make; this makes it geometrically impossible.
 *   • kitchen run — the fitted kitchenette (scene/kitchen-run.ts) is decor geometry, not a
 *     scene item, so without this furniture placed in the kitchen clips into the cabinets.
 *   • window spans — only for TALL items (a wardrobe in front of a window kills the room's
 *     light); low pieces like sofas and beds may sit under a window legitimately.
 *
 * Same footprint model as collision.ts: axis-aligned boxes with a 90°-swap rotation —
 * exact for rectilinear plans, approximate for angled walls (fine for "don't block it").
 */
import type { OpeningNode, Scene, Vec2, WallNode } from './types'
import type { Footprint } from './collision'
import { KITCHEN, computeKitchenRun } from './kitchen-run'

export interface Obstacle {
  position: Vec2
  footprint: Footprint
  rotation: number
  /** Human-readable, fed back to the Resolver in placement-failure errors. */
  label: string
}

/** Height above which an item counts as "tall" and must keep clear of window spans. */
export const TALL_ITEM_HEIGHT = 1.1

const wallAngle = (w: WallNode): number =>
  (Math.atan2(w.end[1] - w.start[1], w.end[0] - w.start[0]) * 180) / Math.PI

const openingCenter = (w: WallNode, o: OpeningNode): Vec2 => [
  w.start[0] + (w.end[0] - w.start[0]) * o.position,
  w.start[1] + (w.end[1] - w.start[1]) * o.position,
]

/** Doors: a clearance strip centred on the wall line — width = leaf + jambs, depth = the
 *  swing + approach on BOTH sides, so neither room's side of the doorway gets blocked. */
function doorObstacles(scene: Scene): Obstacle[] {
  const out: Obstacle[] = []
  for (const o of scene.openings) {
    if (o.type !== 'door') continue
    const wall = scene.walls.find((w) => w.id === o.wallId)
    if (!wall) continue
    out.push({
      position: openingCenter(wall, o),
      footprint: { width: o.width + 0.2, depth: 1.8 },
      rotation: wallAngle(wall),
      label: 'the doorway clearance',
    })
  }
  return out
}

/** Kitchen runs: one strip per base-cabinet interval, counter-deep, hugging the run edge. */
function kitchenObstacles(scene: Scene): Obstacle[] {
  const out: Obstacle[] = []
  for (const zone of scene.zones) {
    if (zone.category !== 'kitchen') continue
    const run = computeKitchenRun(zone, scene.walls, scene.openings)
    if (!run) continue
    const rot = (Math.atan2(run.u[1], run.u[0]) * 180) / Math.PI
    for (const [t0, t1] of run.base) {
      const mid = (t0 + t1) / 2
      out.push({
        position: [
          run.a[0] + run.u[0] * mid + run.n[0] * (KITCHEN.counterD / 2),
          run.a[1] + run.u[1] * mid + run.n[1] * (KITCHEN.counterD / 2),
        ],
        footprint: { width: t1 - t0, depth: KITCHEN.counterD },
        rotation: rot,
        label: 'the kitchen counters',
      })
    }
  }
  return out
}

/** Windows: a keep-clear strip in front of each window — applied only to tall items. */
export function windowObstacles(scene: Scene): Obstacle[] {
  const out: Obstacle[] = []
  for (const o of scene.openings) {
    if (o.type !== 'window') continue
    const wall = scene.walls.find((w) => w.id === o.wallId)
    if (!wall) continue
    out.push({
      position: openingCenter(wall, o),
      footprint: { width: o.width + 0.1, depth: 1.2 },
      rotation: wallAngle(wall),
      label: 'a window (tall pieces block the light)',
    })
  }
  return out
}

/** All obstacles for placing an item of the given height. */
export function sceneObstacles(scene: Scene, itemHeight = 0): Obstacle[] {
  return [
    ...doorObstacles(scene),
    ...kitchenObstacles(scene),
    ...(itemHeight > TALL_ITEM_HEIGHT ? windowObstacles(scene) : []),
  ]
}
