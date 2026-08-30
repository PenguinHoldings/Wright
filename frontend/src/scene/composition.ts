/**
 * The room read as a COMPOSITION rather than a list of pieces.
 *
 * WHY THIS EXISTS. The model has had two ways to perceive a room and neither says what a
 * designer sees. `spatialReport` describes one piece at the moment it lands — accurate, but
 * local, and gone by the next call. The review counts roles — "seating: 2, rug: 1" — which
 * says the room is furnished and nothing about whether it is composed. So a room could pass
 * both while being obviously wrong to anyone standing in it: everything shoved along one wall,
 * a lamp marooned in a corner, an armchair relating to nothing, half the floor empty.
 *
 * That is the real reason looking has not been fixing things. A picture shows the problem, but
 * the model has no vocabulary to connect what it sees to what it should call — so it looks,
 * says the room reads well, and stops. This gives it the vocabulary, computed from the same
 * scene the viewport draws:
 *
 *   GROUPS    — what is arranged with what. A room is groups, not pieces.
 *   ORPHANS   — pieces near nothing, which is what "marooned" actually means.
 *   BLIND     — pieces facing a blank wall, the commonest silent mistake.
 *   BALANCE   — which part of the floor is carrying everything, and which is empty.
 *
 * Every line is a fact with a threshold behind it, not an opinion, for the same reason the
 * review is an inventory: an opinion can be agreed with and moved past. "the west half holds
 * 90% of the furniture" cannot.
 */
import type { Scene, ItemNode, Vec2 } from './types'
import { getAsset } from './asset-catalog'
import { getMeasuredFootprint } from './asset-metrics'

/** Pieces closer than this (footprint edge to footprint edge) read as arranged together. */
const GROUP_GAP = 1.0
/** Beyond this from ANY other piece, a thing reads as marooned. */
const ORPHAN_GAP = 1.6
/** Unused floor beyond this, in m2, is worth naming: about the size of a seating group. */
const DEAD_FLOOR = 8

const fp = (it: ItemNode) => getMeasuredFootprint(it.assetKey) ?? it.dimensions
const name = (it: ItemNode) => getAsset(it.assetKey)?.name?.split(',')[0] ?? it.assetKey.split('.')[0]

/** Clear distance between two pieces, edge to edge rather than centre to centre. */
function gap(a: ItemNode, b: ItemNode): number {
  const fa = fp(a), fb = fp(b)
  return Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1])
    - (Math.max(fa.width, fa.depth) + Math.max(fb.width, fb.depth)) / 2
}

const inside = (p: Vec2, poly: Vec2[]): boolean => {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** Single-link clustering on the gap: the pieces that read as one arrangement. */
function groups(items: ItemNode[]): ItemNode[][] {
  const out: ItemNode[][] = []
  const seen = new Set<string>()
  for (const it of items) {
    if (seen.has(it.id)) continue
    const cluster: ItemNode[] = []
    const queue = [it]
    seen.add(it.id)
    while (queue.length) {
      const cur = queue.pop()!
      cluster.push(cur)
      for (const other of items) {
        if (seen.has(other.id)) continue
        if (gap(cur, other) <= GROUP_GAP) { seen.add(other.id); queue.push(other) }
      }
    }
    out.push(cluster)
  }
  return out
}

/** Distance along a ray to a wall segment, or Infinity if it misses. */
function rayToSegment(origin: Vec2, dir: Vec2, a: Vec2, b: Vec2): number {
  const sx = b[0] - a[0], sy = b[1] - a[1]
  const denom = dir[0] * sy - dir[1] * sx
  if (Math.abs(denom) < 1e-9) return Infinity              // parallel
  const t = ((a[0] - origin[0]) * sy - (a[1] - origin[1]) * sx) / denom
  const u = ((a[0] - origin[0]) * dir[1] - (a[1] - origin[1]) * dir[0]) / denom
  return t > 0 && u >= 0 && u <= 1 ? t : Infinity
}

/**
 * Is this piece pointed at a blank wall, with nothing between it and the wall?
 *
 * Cast a ray rather than probing a point a fixed distance ahead. The probe version missed the
 * case that matters most — a sofa pushed up against a wall and facing it — because at 2.2 m
 * the probe had already passed THROUGH the wall and landed outside the room, where it matched
 * nothing. What is being asked is "what does this piece see first", and that is a ray.
 */
function facesBlankWall(scene: Scene, it: ItemNode, peers: ItemNode[]): boolean {
  const r = (it.rotation * Math.PI) / 180
  const dir: Vec2 = [Math.sin(r), Math.cos(r)]

  let wallAt = Infinity
  for (const w of scene.walls) wallAt = Math.min(wallAt, rayToSegment(it.position, dir, w.start, w.end))
  // A wall far enough ahead is a room boundary, not something the piece is staring at.
  if (wallAt > 3.0) return false

  // Anything it meets first — a piece or a window — is what it is really facing.
  for (const o of peers) {
    if (o.id === it.id) continue
    const to: Vec2 = [o.position[0] - it.position[0], o.position[1] - it.position[1]]
    const along = to[0] * dir[0] + to[1] * dir[1]
    if (along <= 0 || along > wallAt) continue
    const off = Math.abs(to[0] * dir[1] - to[1] * dir[0])
    if (off < Math.max(fp(o).width, fp(o).depth) / 2 + 0.4) return false
  }
  for (const o of scene.openings ?? []) {
    const w = scene.walls.find((x) => x.id === o.wallId)
    if (!w) continue
    const at: Vec2 = [w.start[0] + (w.end[0] - w.start[0]) * o.position, w.start[1] + (w.end[1] - w.start[1]) * o.position]
    const to: Vec2 = [at[0] - it.position[0], at[1] - it.position[1]]
    const along = to[0] * dir[0] + to[1] * dir[1]
    if (along <= 0) continue
    const off = Math.abs(to[0] * dir[1] - to[1] * dir[0])
    if (off < (o.width ?? 1) / 2 + 0.5) return false       // looking out of a window, or at a door
  }
  return true
}

/**
 * Floor that nothing reaches — reported as an OBSERVATION, never as a fault.
 *
 * The first version flagged any half holding more than ~78% of the furniture, and duly
 * announced "81% of the furniture is in the north half" for a perfectly ordinary seating group
 * in a 6 x 5 m room. In a room that size one group SHOULD occupy one end; the other end is
 * circulation, or waits for a second use. Treating that as a defect would have pushed the model
 * to scatter furniture to satisfy the metric — optimising the instrument instead of the room.
 *
 * So this now answers a narrower and more honest question: is there enough untouched floor left
 * to put something in? It states the area and stops. Whether that is a problem depends on the
 * brief, and the model is the one holding the brief.
 */
function deadFloor(items: ItemNode[], poly: Vec2[]): string | null {
  if (!items.length) return null
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2

  // Quadrants, so a long empty end reads differently from an empty corner.
  const quads: [string, (p: Vec2) => boolean][] = [
    ['south-west', (p) => p[0] < midX && p[1] < midY],
    ['south-east', (p) => p[0] >= midX && p[1] < midY],
    ['north-west', (p) => p[0] < midX && p[1] >= midY],
    ['north-east', (p) => p[0] >= midX && p[1] >= midY],
  ]
  const quadArea = ((maxX - minX) * (maxY - minY)) / 4
  const empty = quads.filter(([, test]) => !items.some((it) => test(it.position)))
  const areaEmpty = empty.length * quadArea
  if (!empty.length || areaEmpty < DEAD_FLOOR) return null
  return `${areaEmpty.toFixed(0)} m2 of floor is untouched (${empty.map(([n]) => n).join(', ')}) - `
    + 'fine if that is circulation or a second zone you have not furnished yet, worth using if not'
}

/**
 * A composition read of one room, or null when there is nothing yet to compose.
 *
 * Says nothing when nothing is wrong. A report that always finds a fault trains the model to
 * ignore it, so silence on a line is meaningful: no ORPHANS line means every piece belongs to
 * something.
 */
export function compositionOfZone(scene: Scene, zoneName: string): string | null {
  const zone = scene.zones.find((z) => z.name === zoneName)
  if (!zone) return null
  const items = scene.items.filter((it) => inside(it.position, zone.polygon as Vec2[]))
  if (items.length < 2) return null

  const lines: string[] = []
  const clusters = groups(items).sort((a, b) => b.length - a.length)
  const real = clusters.filter((c) => c.length > 1)
  const alone = clusters.filter((c) => c.length === 1).map((c) => c[0])

  lines.push(real.length
    ? `groups: ${real.map((c) => c.map(name).join(' + ')).join('  |  ')}`
    : 'groups: NONE - every piece stands on its own, so the room reads as scattered objects rather than an arrangement')

  // Marooned is stricter than ungrouped: a piece can sit just outside the grouping gap and
  // still clearly belong. Only call out what is near NOTHING.
  const orphans = alone.filter((it) => items.every((o) => o.id === it.id || gap(it, o) > ORPHAN_GAP))
  if (orphans.length) {
    lines.push(`alone, more than ${ORPHAN_GAP} m from anything: ${orphans.map(name).join(', ')} - either pull each one into a group or take it out`)
  }

  const blind = items.filter((it) => facesBlankWall(scene, it, items))
  if (blind.length) lines.push(`facing a blank wall: ${blind.map(name).join(', ')}`)

  const dead = deadFloor(items, zone.polygon as Vec2[])
  if (dead) lines.push(dead)

  return `${zoneName}: ${lines.join('\n    ')}`
}

/** The composition read for every room that has anything in it. */
export function compositionReport(scene: Scene): string {
  const parts = scene.zones
    .map((z) => compositionOfZone(scene, z.name))
    .filter((s): s is string => s !== null)
  return parts.length ? parts.map((p) => `  ${p}`).join('\n') : ''
}
