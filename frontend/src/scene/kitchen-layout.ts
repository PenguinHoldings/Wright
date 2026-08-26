/**
 * Kitchen layout (pillar C) — turn the auto-derived kitchen run into real, editable cabinet
 * ITEMS. "Lay out kitchen" materializes the same run the baked decor used to draw, but as
 * base + wall cabinet items the user can move, swap, delete and price. Once a kitchen zone has
 * cabinet items, the baked Kitchenette decor steps aside (zoneHasCabinets), so they never double.
 */
import { computeKitchenRun, KITCHEN } from './kitchen-run'
import { isCabinetItem } from './kitchen-assets'
import type { ItemNode, OpeningNode, Scene, Vec2, WallNode, ZoneNode } from './types'

const BASE_DEPTH = 0.6
const BASE_H = 0.9
const WALL_DEPTH = 0.35
const WALL_H = 0.7

let seq = 0
function uid(tag: string): string {
  return `kit_${tag}_${Date.now().toString(36)}_${(seq++).toString(36)}`
}

/** point-in-polygon (ray cast), scene XY. */
export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** True once a zone holds any cabinet/appliance item — the signal to suppress the baked run. */
export function zoneHasCabinets(scene: Scene, zone: ZoneNode): boolean {
  return scene.items.some((it) => isCabinetItem(it.assetKey) && pointInPolygon(it.position, zone.polygon))
}

/**
 * Convert a kitchen zone's run into placed cabinet items. `rotationDeg` orients each unit to lie
 * along the wall with its front to the room; the ±180 ambiguity is resolved in one place here.
 */
export function kitchenItemsFromRun(zone: ZoneNode, walls: WallNode[], openings: OpeningNode[]): ItemNode[] {
  const run = computeKitchenRun(zone, walls, openings)
  if (!run) return []
  const K = KITCHEN
  const rotationDeg = (run.rotY * 180) / Math.PI
  const items: ItemNode[] = []

  const place = (assetKey: string, t: number, depth: number, width: number, height: number) => {
    const cx = run.a[0] + run.u[0] * t + run.n[0] * (depth / 2)
    const cy = run.a[1] + run.u[1] * t + run.n[1] * (depth / 2)
    items.push({
      id: uid(assetKey.split('.')[1] ?? 'unit'),
      type: 'item',
      assetKey,
      position: [cx, cy],
      rotation: ((rotationDeg % 360) + 360) % 360,
      dimensions: { width, depth, height },
      placedBy: 'user',
    })
  }

  const modulesOf = (w: number) => Math.max(1, Math.round(w / K.module))

  for (const [t0, t1] of run.base) {
    const w = t1 - t0
    const n = modulesOf(w)
    const modW = w / n
    for (let m = 0; m < n; m++) place('cabinet.base', t0 + modW * (m + 0.5), BASE_DEPTH, modW, BASE_H)
  }
  for (const [t0, t1] of run.upper) {
    const w = t1 - t0
    const n = modulesOf(w)
    const modW = w / n
    for (let m = 0; m < n; m++) place('cabinet.wall', t0 + modW * (m + 0.5), WALL_DEPTH, modW, WALL_H)
  }
  return items
}
