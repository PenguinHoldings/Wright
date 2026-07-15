/**
 * from-plan — compiles a floor-plan semantic read (backend /api/floorplan/import) into a
 * Scene. The VLM supplies ONLY labels, printed dimensions, and rough boxes; every
 * coordinate here is recomputed deterministically:
 *
 *   1. scale solve   — one isotropic m/px factor, median over per-room area ratios
 *                      (area matching is orientation-invariant, robust to label W/D order)
 *   2. Manhattan snap — cluster room-edge coordinates so adjacent rooms share exact walls
 *   3. part grouping — same-name touching rects are ONE room (how L-shapes arrive: the
 *                      VLM tiles an irregular room with several boxes under one name)
 *   4. wall derivation — sweep each shared axis; segments between different rooms are
 *                      interior walls, one-sided segments are exterior, and segments
 *                      between two parts of the same room are NOT walls
 *   5. openings      — door/window boxes snap to the nearest wall; a connectivity
 *                      fallback guarantees every room is reachable
 *
 * Wrong-by-a-bit is expected and fine: the import review UI is the human gate, and every
 * wall/opening lands in the ordinary Scene IR where the editor tools already work.
 */
import type { OpeningNode, Scene, Vec2, WallNode, ZoneNode } from './types'

export interface PlanRoom {
  name: string
  category: string
  stated_width_m: number | null
  stated_depth_m: number | null
  /** [ymin, xmin, ymax, xmax] in 0-1000 normalized image coordinates. */
  box_2d: [number, number, number, number]
}
export interface PlanOpening { box_2d: [number, number, number, number] }
export interface PlanRead {
  rooms: PlanRoom[]
  doors: PlanOpening[]
  windows: PlanOpening[]
  total_area_m2: number | null
}

const WALL_HEIGHT = 2.8 // Egypt country preset
const SNAP_TOL = 0.22   // m — below half the smallest real room dimension (laundry 0.75)

/** Convert normalized 0-1000 boxes to pixel-true rects (image aspect matters). */
function toPxRect(b: [number, number, number, number], imgW: number, imgH: number) {
  const [ymin, xmin, ymax, xmax] = b
  return { x0: (xmin / 1000) * imgW, y0: (ymin / 1000) * imgH, x1: (xmax / 1000) * imgW, y1: (ymax / 1000) * imgH }
}

/** Median m/px over per-room √(statedArea / pxArea) — orientation-invariant. */
export function solveScale(rooms: PlanRoom[], imgW: number, imgH: number): number {
  const ratios: number[] = []
  for (const r of rooms) {
    if (!r.stated_width_m || !r.stated_depth_m) continue
    const px = toPxRect(r.box_2d, imgW, imgH)
    const pxArea = Math.max(1, (px.x1 - px.x0) * (px.y1 - px.y0))
    ratios.push(Math.sqrt((r.stated_width_m * r.stated_depth_m) / pxArea))
  }
  if (ratios.length === 0) return 0.01 // no dims anywhere — arbitrary; review UI lets the user rescale
  ratios.sort((a, b) => a - b)
  return ratios[Math.floor(ratios.length / 2)]
}

/** Cluster 1-D coordinates within tolerance; returns each value's cluster mean. */
function snapAxis(values: number[], tol: number): Map<number, number> {
  const sorted = [...new Set(values)].sort((a, b) => a - b)
  const out = new Map<number, number>()
  let cluster: number[] = []
  const flush = () => {
    if (!cluster.length) return
    const mean = cluster.reduce((s, v) => s + v, 0) / cluster.length
    cluster.forEach((v) => out.set(v, mean))
    cluster = []
  }
  for (const v of sorted) {
    if (cluster.length && v - cluster[cluster.length - 1] > tol) flush()
    cluster.push(v)
  }
  flush()
  return out
}

export interface Rect {
  name: string
  category: string
  x0: number
  y0: number
  x1: number
  y1: number
  /** Room identity after part grouping — parts of one L-shaped room share a group. */
  group: string
}

/** Rooms → snapped metre-space rects (scene frame: origin SW, +y north). */
export function snappedRects(rooms: PlanRoom[], imgW: number, imgH: number, scale: number): Rect[] {
  const px = rooms.map((r) => toPxRect(r.box_2d, imgW, imgH))
  const maxY = Math.max(...px.map((p) => p.y1))
  // image y grows down; scene y grows up (north)
  const raw = rooms.map((r, i) => ({
    name: r.name,
    category: r.category,
    group: r.name,
    x0: px[i].x0 * scale,
    x1: px[i].x1 * scale,
    y0: (maxY - px[i].y1) * scale,
    y1: (maxY - px[i].y0) * scale,
  }))
  const sx = snapAxis(raw.flatMap((r) => [r.x0, r.x1]), SNAP_TOL)
  const sy = snapAxis(raw.flatMap((r) => [r.y0, r.y1]), SNAP_TOL)
  return raw
    .map((r) => ({ ...r, x0: sx.get(r.x0)!, x1: sx.get(r.x1)!, y0: sy.get(r.y0)!, y1: sy.get(r.y1)! }))
    .filter((r) => r.x1 - r.x0 > 0.3 && r.y1 - r.y0 > 0.3) // collapsed by snapping = not a room
}

const touches = (a: Rect, b: Rect, e = 0.01): boolean =>
  a.x0 <= b.x1 + e && b.x0 <= a.x1 + e && a.y0 <= b.y1 + e && b.y0 <= a.y1 + e

/** Same-name rects that touch are parts of one room; same-name rooms that DON'T touch
 *  are genuinely different rooms and get numbered apart. Mutates `group` in place. */
export function groupParts(rects: Rect[]): Rect[] {
  const byName = new Map<string, Rect[]>()
  for (const r of rects) {
    const l = byName.get(r.name) ?? []
    l.push(r)
    byName.set(r.name, l)
  }
  for (const [name, parts] of byName) {
    if (parts.length === 1) continue
    // connected components by touch
    const comp = parts.map((_, i) => i)
    const find = (i: number): number => (comp[i] === i ? i : (comp[i] = find(comp[i])))
    for (let i = 0; i < parts.length; i++)
      for (let j = i + 1; j < parts.length; j++)
        if (touches(parts[i], parts[j])) comp[find(i)] = find(j)
    const roots = [...new Set(parts.map((_, i) => find(i)))]
    parts.forEach((p, i) => {
      const idx = roots.indexOf(find(i))
      p.group = idx === 0 ? name : `${name} ${idx + 1}`
    })
  }
  return rects
}

export interface WallRun { a: Vec2; b: Vec2; exterior: boolean; rooms: string[] }

/** Derive axis-aligned wall runs from rect edges. Covered on both sides by DIFFERENT
 *  rooms = interior wall; one side only = exterior; both sides same room (two parts of
 *  an L) = no wall at all. */
export function deriveWalls(rects: Rect[]): WallRun[] {
  const runs: WallRun[] = []

  const sweep = (vertical: boolean) => {
    const coords = [...new Set(rects.flatMap((r) => (vertical ? [r.x0, r.x1] : [r.y0, r.y1])))]
    const breaks = [...new Set(rects.flatMap((r) => (vertical ? [r.y0, r.y1] : [r.x0, r.x1])))].sort((a, b) => a - b)
    for (const c of coords) {
      let open: { start: number; exterior: boolean; rooms: string[] } | null = null
      const close = (at: number) => {
        if (!open) return
        runs.push(vertical
          ? { a: [c, open.start], b: [c, at], exterior: open.exterior, rooms: open.rooms }
          : { a: [open.start, c], b: [at, c], exterior: open.exterior, rooms: open.rooms })
        open = null
      }
      for (let i = 0; i < breaks.length - 1; i++) {
        const lo = breaks[i]
        const hi = breaks[i + 1]
        const mid = (lo + hi) / 2
        // interior coverage strictly inside a rect on each side of the line at c
        const eps = 0.01
        const before = rects.filter((r) => (vertical
          ? Math.abs(r.x1 - c) < eps && r.y0 <= mid && mid <= r.y1
          : Math.abs(r.y1 - c) < eps && r.x0 <= mid && mid <= r.x1))
        const after = rects.filter((r) => (vertical
          ? Math.abs(r.x0 - c) < eps && r.y0 <= mid && mid <= r.y1
          : Math.abs(r.y0 - c) < eps && r.x0 <= mid && mid <= r.x1))
        const groups = new Set([...before, ...after].map((r) => r.group))
        const covered = before.length + after.length > 0
        // two parts of the same room meeting = open floor, not a wall
        const isWall = covered && !(before.length > 0 && after.length > 0 && groups.size === 1)
        const exterior = isWall && (before.length === 0 || after.length === 0)
        const rooms = [...groups]
        if (isWall && open && open.exterior === exterior) {
          open.rooms = [...new Set([...open.rooms, ...rooms])]
          continue
        }
        close(lo)
        if (isWall) open = { start: lo, exterior, rooms }
      }
      close(breaks[breaks.length - 1])
    }
  }
  sweep(true)
  sweep(false)
  return runs.filter((r) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) > 0.25)
}

/** Rectilinear union outline of a room's parts (single rect = fast path). Traces the
 *  boundary CCW over an elementary grid; parts always tile without holes. */
export function unionOutline(parts: Rect[]): Vec2[] {
  if (parts.length === 1) {
    const r = parts[0]
    return [[r.x0, r.y0], [r.x0, r.y1], [r.x1, r.y1], [r.x1, r.y0]]
  }
  const xs = [...new Set(parts.flatMap((r) => [r.x0, r.x1]))].sort((a, b) => a - b)
  const ys = [...new Set(parts.flatMap((r) => [r.y0, r.y1]))].sort((a, b) => a - b)
  const covered = (i: number, j: number): boolean => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false
    const cx = (xs[i] + xs[i + 1]) / 2
    const cy = (ys[j] + ys[j + 1]) / 2
    return parts.some((r) => r.x0 <= cx && cx <= r.x1 && r.y0 <= cy && cy <= r.y1)
  }
  // Directed boundary edges, interior kept on the left (CCW, y-up).
  const key = (p: Vec2) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`
  const edges = new Map<string, Vec2[]>()
  const add = (a: Vec2, b: Vec2) => {
    const l = edges.get(key(a)) ?? []
    l.push(b)
    edges.set(key(a), l)
  }
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      if (!covered(i, j)) continue
      if (!covered(i - 1, j)) add([xs[i], ys[j + 1]], [xs[i], ys[j]])         // left edge: top→bottom
      if (!covered(i + 1, j)) add([xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]]) // right edge: bottom→top
      if (!covered(i, j - 1)) add([xs[i], ys[j]], [xs[i + 1], ys[j]])         // bottom edge: left→right
      if (!covered(i, j + 1)) add([xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]) // top edge: right→left
    }
  }
  const first = edges.keys().next().value
  if (!first) return []
  const start = first.split(',').map(Number) as Vec2
  const poly: Vec2[] = [start]
  let cur = start
  for (let guard = 0; guard < 4096; guard++) {
    const outs = edges.get(key(cur))
    if (!outs || outs.length === 0) break
    const next = outs.shift()!
    if (key(next) === key(start)) break
    poly.push(next)
    cur = next
  }
  // merge collinear runs (including across the wrap — the trace can start mid-edge)
  const collinear = (a: Vec2, b: Vec2, c: Vec2) =>
    (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])
  const merged: Vec2[] = []
  for (const p of poly) {
    while (merged.length >= 2 && collinear(merged[merged.length - 2], merged[merged.length - 1], p)) merged.pop()
    merged.push(p)
  }
  while (merged.length > 3 && collinear(merged[merged.length - 1], merged[0], merged[1])) merged.shift()
  while (merged.length > 3 && collinear(merged[merged.length - 2], merged[merged.length - 1], merged[0])) merged.pop()
  return merged
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

function pointToSegment(p: Vec2, a: Vec2, b: Vec2): { dist: number; t: number } {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  const qx = a[0] + t * dx
  const qy = a[1] + t * dy
  return { dist: Math.hypot(p[0] - qx, p[1] - qy), t }
}

/** Compile the full Scene. `name` comes from the review UI. */
export function buildScene(read: PlanRead, imgW: number, imgH: number, name = 'Imported unit'): Scene {
  const scale = solveScale(read.rooms, imgW, imgH)
  const rects = groupParts(snappedRects(read.rooms, imgW, imgH, scale))
  const runs = deriveWalls(rects)

  const px = (b: [number, number, number, number]): Vec2 => {
    const r = toPxRect(b, imgW, imgH)
    const maxY = Math.max(...read.rooms.map((rm) => toPxRect(rm.box_2d, imgW, imgH).y1))
    return [((r.x0 + r.x1) / 2) * scale, (maxY - (r.y0 + r.y1) / 2) * scale]
  }

  const walls: WallNode[] = runs.map((r, i) => ({
    id: `wall_${i}`,
    type: 'wall',
    start: [round2(r.a[0]), round2(r.a[1])],
    end: [round2(r.b[0]), round2(r.b[1])],
    height: WALL_HEIGHT,
    exterior: r.exterior,
    material: { name: 'white plaster', color: '#F2EDE8', texture: 'smooth plaster' },
    semantic: r.exterior ? undefined : `${r.rooms.slice(0, 2).map(slug).join('_')}_divider`,
  }))

  // One zone per room group; L-shaped rooms get their true rectilinear outline.
  const groups = new Map<string, Rect[]>()
  for (const r of rects) {
    const l = groups.get(r.group) ?? []
    l.push(r)
    groups.set(r.group, l)
  }
  const zones: ZoneNode[] = [...groups.entries()].map(([group, parts], i) => ({
    id: `zone_${i}_${slug(group)}`,
    type: 'zone',
    name: group,
    category: parts[0].category,
    polygon: unionOutline(parts).map(([x, y]) => [round2(x), round2(y)] as Vec2),
    floorMaterial: { name: 'screed concrete', color: '#B9B4AC', texture: 'screed concrete' }, // core-and-shell default
  }))

  const openings: OpeningNode[] = []
  const nearestWall = (p: Vec2, exterior: boolean): { wall: WallNode; t: number; dist: number } | null => {
    let best: { wall: WallNode; t: number; dist: number } | null = null
    for (const w of walls) {
      if (w.exterior !== exterior) continue
      const { dist, t } = pointToSegment(p, w.start, w.end)
      if (!best || dist < best.dist) best = { wall: w, t, dist }
    }
    return best
  }
  read.doors.forEach((d, i) => {
    const hit = nearestWall(px(d.box_2d), false) ?? nearestWall(px(d.box_2d), true)
    if (hit && hit.dist < 1.0) {
      openings.push({ id: `door_${i}`, type: 'door', wallId: hit.wall.id, width: 0.9, height: 2.1, position: clamp01(hit.t) })
    }
  })
  read.windows.forEach((w, i) => {
    const hit = nearestWall(px(w.box_2d), true)
    if (hit && hit.dist < 1.2) {
      openings.push({ id: `win_${i}`, type: 'window', wallId: hit.wall.id, width: 1.4, height: 1.5, position: clamp01(hit.t), sill: 0.8 })
    }
  })

  // Connectivity fallback: every non-circulation room needs at least one door. If the VLM
  // missed one, put it mid-way on the room's longest interior wall.
  const doorWallIds = new Set(openings.filter((o) => o.type === 'door').map((o) => o.wallId))
  for (const [group, parts] of groups) {
    if (['hallway', 'living', 'terrace'].includes(parts[0].category)) continue
    const mine = runs
      .map((run, i) => ({ run, wall: walls[i] }))
      .filter(({ run }) => !run.exterior && run.rooms.includes(group))
    if (mine.length === 0) continue
    if (mine.some(({ wall }) => doorWallIds.has(wall.id))) continue
    const longest = mine.reduce((a, b) => (segLen(a.wall) >= segLen(b.wall) ? a : b))
    openings.push({ id: `door_auto_${slug(group)}`, type: 'door', wallId: longest.wall.id, width: 0.9, height: 2.1, position: 0.5 })
    doorWallIds.add(longest.wall.id)
  }

  return { id: `plan_${Date.now()}`, name, walls, zones, openings, items: [], lighting: 'soft_diffuse' }
}

const round2 = (n: number) => Math.round(n * 100) / 100
const clamp01 = (t: number) => Math.max(0.08, Math.min(0.92, t))
const segLen = (w: WallNode) => Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])
