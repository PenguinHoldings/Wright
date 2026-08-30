/**
 * What a piece's position actually MEANS — reported back the moment it is placed or moved.
 *
 * Until now every edit answered `ok: placed LANDSKRONA against wall:back`, which tells the
 * model what it asked for, not what happened. Everything that decides whether a placement was
 * any good — how far off the wall it ended up after the collision nudge, what it is now
 * nearest to, whether it is facing anything, whether it has just blocked the route to the
 * door — had to be re-derived from the next snapshot, in coordinates, by a model that is bad
 * at exactly that arithmetic.
 *
 * So the tool result carries the consequences instead. It is the cheapest perception in the
 * system: no image, no extra round-trip, a couple of dozen tokens, and it arrives at the
 * instant the model is deciding whether to fix what it just did.
 */
import type { Scene, ItemNode, Vec2 } from './types'
import { getAsset } from './asset-catalog'
import { getMeasuredFootprint } from './asset-metrics'

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1])
const fp = (it: ItemNode) => getMeasuredFootprint(it.assetKey) ?? it.dimensions

/** Facing direction in scene axes: 0° = +y (north), 90° = +x (east). */
const facing = (deg: number): Vec2 => {
  const r = (deg * Math.PI) / 180
  return [Math.sin(r), Math.cos(r)]
}

/** Perpendicular distance from a point to a wall segment, and how far along it falls. */
function toWall(p: Vec2, a: Vec2, b: Vec2): number {
  const vx = b[0] - a[0], vy = b[1] - a[1]
  const len2 = vx * vx + vy * vy || 1
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2))
  return Math.hypot(p[0] - (a[0] + vx * t), p[1] - (a[1] + vy * t))
}

/**
 * A short factual sentence about where a piece has ended up.
 *
 * Deliberately terse and deliberately only what a designer would check by eye on walking in:
 * its gap to the nearest wall, what it sits next to, what it points at, and whether it is in
 * the way of a door. No opinions — the model draws those.
 */
export function spatialReport(scene: Scene, item: ItemNode): string {
  const bits: string[] = []
  const f = fp(item)

  // The wall it ended up against, and the real gap after any collision nudge. The requested
  // "against wall:back" is an intent; this is what actually happened.
  let nearestWall: { id: string; gap: number } | null = null
  for (const w of scene.walls) {
    const gap = toWall(item.position, w.start, w.end) - Math.max(f.width, f.depth) / 2
    if (!nearestWall || gap < nearestWall.gap) nearestWall = { id: w.id, gap }
  }
  if (nearestWall) {
    bits.push(nearestWall.gap <= 0.12
      ? `flush to ${nearestWall.id}`
      : `${nearestWall.gap.toFixed(2)} m off ${nearestWall.id}`)
  }

  // What it is next to — the relation that makes a group read as a group.
  const others = scene.items.filter((o) => o.id !== item.id)
  let closest: { it: ItemNode; d: number } | null = null
  for (const o of others) {
    const d = dist(item.position, o.position) - (Math.max(f.width, f.depth) + Math.max(fp(o).width, fp(o).depth)) / 2
    if (!closest || d < closest.d) closest = { it: o, d }
  }
  if (closest) {
    const name = getAsset(closest.it.assetKey)?.name?.split(',')[0] ?? closest.it.assetKey
    bits.push(closest.d <= 0.05 ? `touching ${name}` : `${closest.d.toFixed(2)} m from ${name}`)
  }

  // What it points at. A sofa facing a wall is the single commonest thing wrong with a room
  // and is invisible in a coordinate list.
  const dir = facing(item.rotation)
  const ahead: Vec2 = [item.position[0] + dir[0] * 2.2, item.position[1] + dir[1] * 2.2]
  const facingItem = others.find((o) => dist(ahead, o.position) < Math.max(fp(o).width, fp(o).depth) / 2 + 0.9)
  if (facingItem) {
    bits.push(`facing ${getAsset(facingItem.assetKey)?.name?.split(',')[0] ?? facingItem.assetKey}`)
  } else {
    const wallAhead = scene.walls.find((w) => toWall(ahead, w.start, w.end) < 0.6)
    const windowAhead = (scene.openings ?? []).find((o) => {
      const w = scene.walls.find((x) => x.id === o.wallId)
      if (!w) return false
      const at: Vec2 = [w.start[0] + (w.end[0] - w.start[0]) * o.position, w.start[1] + (w.end[1] - w.start[1]) * o.position]
      return dist(ahead, at) < 1.6
    })
    if (windowAhead) bits.push(`facing the ${windowAhead.type}`)
    else if (wallAhead) bits.push(`facing ${wallAhead.id} (a blank wall)`)
  }

  // In the way of a door. The one hard failure a person notices immediately.
  for (const o of scene.openings ?? []) {
    if (!/door/i.test(o.type)) continue
    const w = scene.walls.find((x) => x.id === o.wallId)
    if (!w) continue
    const at: Vec2 = [w.start[0] + (w.end[0] - w.start[0]) * o.position, w.start[1] + (w.end[1] - w.start[1]) * o.position]
    if (dist(item.position, at) < Math.max(f.width, f.depth) / 2 + 0.9) {
      bits.push('IN THE DOOR SWING')
      break
    }
  }

  return bits.join('; ')
}
