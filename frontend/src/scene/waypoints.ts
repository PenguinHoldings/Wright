/**
 * The Waypoint layer — Wright's stable symbol table between fuzzy language and exact
 * geometry (see research/scene-ir-and-waypoints.md).
 *
 * Waypoints are NAMED, semantic spatial primitives derived deterministically from the
 * Scene IR. The Resolver addresses them by name (`wall:back`, `region:living_room`,
 * `anchor:facing_window_1`, `view:hero_3q`); it never emits raw coordinates. Resolution
 * back to concrete geometry happens here — a deterministic index over the scene, NOT a
 * vision model. This is the core leverage: the cheap model does language, the index does
 * geometry.
 *
 * Frame of reference: back/front/left/right are anchored to the ENTRY DOOR — "front" is
 * the wall you walk in through, "back" is the wall opposite it, "left"/"right" are as you
 * enter. This matches how people describe a room, instead of an arbitrary compass. If the
 * scene has no entry door we fall back to a geographic (+Y = back) frame.
 *
 * On top of the static names, surfaces carry an inward NORMAL so the resolver can ask for
 * walls RELATIONALLY — `opposite` or `adjacent` to any reference wall — which the index
 * computes deterministically (see resolveWall).
 *
 * Surfaces are also addressable by CONTENT, not just direction: each wall carries the
 * live list of what sits on/against it (`adjacentContent`), its description names that
 * content ("…holds 2 windows"), and the dominant feature walls get content aliases
 * (`wall:window_wall`, `wall:hearth_wall`, `wall:tv_wall`). This is the descriptive
 * vocabulary — addressing a wall the way a designer speaks about the room.
 *
 * Four kinds:
 *   surfaces  → walls          (set_wall_material)
 *   regions   → zones          (set_floor_material, containment)
 *   anchors   → placement poses (place_object, move_object)
 *   views     → camera poses    (render_view)
 */
import type { Scene, Vec2, Vec3, WallNode } from './types'

export interface SurfaceWaypoint {
  wallId: string
  start: Vec2
  end: Vec2
  center: Vec2
  /** unit normal pointing INTO the room */
  normal: Vec2
  direction: string
  description: string
  /** What sits on / against this wall right now — windows, doors, and furniture pushed
   *  up against it. Live (recomputed each build) and the basis for content naming
   *  ("the window wall", "the wall the sofa is against"). Drives resolve_ref matching. */
  adjacentContent: string[]
}
export interface RegionWaypoint { zoneId: string; bounds: [Vec2, Vec2]; description: string }
export interface AnchorWaypoint { position: Vec2; rotation: number; description: string }
export interface ViewWaypoint { position: Vec3; target: Vec3; description: string }
/** A Point primitive — something the room is oriented around (a window, a hearth, a TV).
 *  Not addressed directly by tools yet; it's the seed the facing/flanking ANCHORS are
 *  derived from, and the target ref_resolver uses for proximity ("the chair near the
 *  hearth"). `wallId` is set when the focal point sits on a wall, enabling flank anchors. */
export interface FocalPointWaypoint { position: Vec2; description: string; source: string; wallId?: string }

export interface WaypointRegistry {
  surfaces: Record<string, SurfaceWaypoint>
  regions: Record<string, RegionWaypoint>
  anchors: Record<string, AnchorWaypoint>
  views: Record<string, ViewWaypoint>
  focalPoints: Record<string, FocalPointWaypoint>
}

/** A relational target the Resolver can emit instead of a fixed name. */
export type WallRelation = 'opposite' | 'adjacent' | 'left_of' | 'right_of'
export interface WallRef { name?: string; relation?: WallRelation; relativeTo?: string }

// ── geometry helpers ──────────────────────────────────────────────────────────
const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const len = (w: WallNode) => Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]
const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]

function unit(v: Vec2): Vec2 {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}

/** Perpendicular distance from point `p` to the segment a–b (metres). */
function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b[0] - a[0], aby = b[1] - a[1]
  const apx = p[0] - a[0], apy = p[1] - a[1]
  const len2 = abx * abx + aby * aby || 1
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / len2))
  const cx = a[0] + t * abx, cy = a[1] + t * aby
  return Math.hypot(p[0] - cx, p[1] - cy)
}

/** The catalog category of an item from its asset key ('sofa.leather_classic' → 'sofa'). */
const itemCategory = (assetKey: string): string => assetKey.split('.')[0] ?? assetKey

function sceneBounds(scene: Scene): [Vec2, Vec2] {
  const xs: number[] = [], ys: number[] = []
  for (const w of scene.walls) { xs.push(w.start[0], w.end[0]); ys.push(w.start[1], w.end[1]) }
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]
}

function polyBounds(poly: Vec2[]): [Vec2, Vec2] {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1])
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]
}

const polyCentroid = (poly: Vec2[]): Vec2 => [
  poly.reduce((s, p) => s + p[0], 0) / poly.length,
  poly.reduce((s, p) => s + p[1], 0) / poly.length,
]

/** Angle (degrees, 0 = +Y/north) so an object at `from` faces `to`. */
function facing(from: Vec2, to: Vec2): number {
  const dx = to[0] - from[0], dy = to[1] - from[1]
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
}

/** Unit normal of a wall pointing toward `toward` (the room centre). */
function inwardNormal(w: WallNode, toward: Vec2): Vec2 {
  const dx = w.end[0] - w.start[0], dy = w.end[1] - w.start[1]
  let n = unit([-dy, dx])
  const m = mid(w.start, w.end)
  if (dot(n, sub(toward, m)) < 0) n = [-n[0], -n[1]]
  return n
}

/** Whether two walls share an endpoint (touch at a corner). */
function shareCorner(a: WallNode, b: WallNode): boolean {
  const eq = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05
  return eq(a.start, b.start) || eq(a.start, b.end) || eq(a.end, b.start) || eq(a.end, b.end)
}

// ── frame of reference ────────────────────────────────────────────────────────
interface Frame { front: WallNode; inward: Vec2; left: Vec2 }

/** Derive the entry frame from the first EXTERIOR door. Interior doors don't define a
 * front — if there's no exterior door we return null and fall back to the compass. */
function entryFrame(scene: Scene, center: Vec2): Frame | null {
  const doors = scene.openings.filter((o) => o.type === 'door')
  const wallOf = (id: string) => scene.walls.find((w) => w.id === id)
  let front: WallNode | undefined
  for (const d of doors) { const w = wallOf(d.wallId); if (w?.exterior) { front = w; break } }
  if (!front) return null
  const inward = inwardNormal(front, center)
  // Standing at the door facing inward, "left" is inward rotated +90° (CCW).
  const left: Vec2 = [-inward[1], inward[0]]
  return { front, inward, left }
}

// ── registry construction ───────────────────────────────────────────────────
export function buildWaypoints(scene: Scene): WaypointRegistry {
  const reg: WaypointRegistry = { surfaces: {}, regions: {}, anchors: {}, views: {}, focalPoints: {} }
  const center = polyCentroid(scene.walls.flatMap((w) => [w.start, w.end]))

  const dirOf = (w: WallNode): string => {
    const m = mid(w.start, w.end)
    const horizontal = Math.abs(w.end[1] - w.start[1]) < Math.abs(w.end[0] - w.start[0])
    if (horizontal) return m[1] >= center[1] ? 'north' : 'south'
    return m[0] >= center[0] ? 'east' : 'west'
  }
  // What sits on / against each wall — the basis for content naming and richer
  // descriptions. Items count as "against" when their footprint centre is within ~0.75 m
  // of the wall line (and within its span — distToSegment clamps to the segment).
  interface WallContent { windows: number; doors: number; itemCats: string[] }
  const contentOf = (w: WallNode): WallContent => {
    let windows = 0, doors = 0
    for (const op of scene.openings) {
      if (op.wallId !== w.id) continue
      if (op.type === 'window') windows += 1
      else if (op.type === 'door') doors += 1
    }
    const itemCats = [
      ...new Set(
        scene.items
          .filter((it) => distToSegment(it.position, w.start, w.end) < 0.75)
          .map((it) => itemCategory(it.assetKey)),
      ),
    ]
    return { windows, doors, itemCats }
  }
  const contentByWall = new Map<string, WallContent>(scene.walls.map((w) => [w.id, contentOf(w)]))

  const adjacentContent = (w: WallNode): string[] => {
    const c = contentByWall.get(w.id)!
    return [...(c.windows ? ['window'] : []), ...(c.doors ? ['door'] : []), ...c.itemCats]
  }

  /** The longest stretch of this wall with no door and no furniture against it — the number
   *  a designer actually needs ("will the 2.4 m sofa go here?"). Windows don't cut it (low
   *  pieces sit under windows); the tall-item window rule is enforced by obstacles.ts. */
  const freeRun = (w: WallNode): number => {
    const L = len(w)
    const dir = unit(sub(w.end, w.start))
    const cuts: [number, number][] = []
    for (const op of scene.openings) {
      if (op.wallId !== w.id || op.type !== 'door') continue
      const c = op.position * L
      cuts.push([c - op.width / 2 - 0.3, c + op.width / 2 + 0.3])
    }
    for (const it of scene.items) {
      if (distToSegment(it.position, w.start, w.end) >= 0.75) continue
      const t = dot(sub(it.position, w.start), dir)
      const half = Math.max(it.dimensions.width, it.dimensions.depth) / 2
      cuts.push([t - half, t + half])
    }
    cuts.sort((a, b) => a[0] - b[0])
    let cursor = 0.1
    let best = 0
    for (const [c0, c1] of cuts) {
      if (c0 > cursor) best = Math.max(best, Math.min(c0, L - 0.1) - cursor)
      cursor = Math.max(cursor, c1)
    }
    return Math.max(0, best, L - 0.1 - cursor)
  }

  /** Append width + live content + remaining free run, e.g.
   *  "back wall, 8.0 m wide — holds 2 windows; ~4.6 m free". */
  const describe = (base: string, w: WallNode): string => {
    const c = contentByWall.get(w.id)!
    const bits: string[] = []
    if (c.windows) bits.push(`${c.windows} window${c.windows > 1 ? 's' : ''}`)
    if (c.doors) bits.push(`${c.doors} door${c.doors > 1 ? 's' : ''}`)
    for (const cat of c.itemCats) bits.push(`a ${cat}`)
    const content = bits.length ? ` — holds ${bits.join(', ')}` : ''
    return `${base}, ${len(w).toFixed(1)} m wide${content}; ~${freeRun(w).toFixed(1)} m free`
  }

  const mkSurface = (w: WallNode, direction: string, base: string): SurfaceWaypoint => ({
    wallId: w.id, start: w.start, end: w.end, center: mid(w.start, w.end),
    normal: inwardNormal(w, center), direction, description: describe(base, w),
    adjacentContent: adjacentContent(w),
  })

  // Surfaces — one per wall by semantic tag.
  for (const w of scene.walls) {
    if (w.semantic) reg.surfaces[`wall:${w.semantic}`] = mkSurface(w, dirOf(w), w.semantic.replace(/_/g, ' '))
  }

  // Directional aliases — resolved in priority order:
  //   1. explicit designer intent (semantic tags back_wall / front_wall / left_wall / right_wall)
  //   2. entry-anchored frame (when there's a real exterior door)
  //   3. geographic compass (longest exterior wall on each side)
  const exterior = scene.walls.filter((w) => w.exterior)
  const frame = entryFrame(scene, center)
  const aliasWall: Record<string, WallNode | undefined> = {}
  if (frame) {
    const score = (w: WallNode, dir: Vec2) => dot(sub(mid(w.start, w.end), center), dir)
    aliasWall['wall:front'] = frame.front
    aliasWall['wall:back'] = exterior
      .filter((w) => w.id !== frame.front.id)
      .sort((a, b) => dot(inwardNormal(a, center), frame.inward) - dot(inwardNormal(b, center), frame.inward))[0]
    aliasWall['wall:left'] = [...exterior].sort((a, b) => score(b, frame.left) - score(a, frame.left))[0]
    aliasWall['wall:right'] = [...exterior].sort((a, b) => score(a, frame.left) - score(b, frame.left))[0]
  } else {
    const longestOn = (dir: string) => exterior.filter((w) => dirOf(w) === dir).sort((a, b) => len(b) - len(a))[0]
    aliasWall['wall:back'] = longestOn('north')
    aliasWall['wall:front'] = longestOn('south')
    aliasWall['wall:left'] = longestOn('west')
    aliasWall['wall:right'] = longestOn('east')
  }
  // Explicit semantic tags override the heuristic — the designer's labelling wins.
  const explicitFor: Record<string, string> = { 'wall:back': 'back_wall', 'wall:front': 'front_wall', 'wall:left': 'left_wall', 'wall:right': 'right_wall' }
  for (const [alias, sem] of Object.entries(explicitFor)) {
    const w = scene.walls.find((x) => x.semantic === sem)
    if (w) aliasWall[alias] = w
  }
  const aliasDesc: Record<string, string> = {
    'wall:front': 'front wall',
    'wall:back': 'back wall (the far wall across the room)',
    'wall:left': 'left wall',
    'wall:right': 'right wall',
  }
  for (const [alias, w] of Object.entries(aliasWall)) {
    if (w) reg.surfaces[alias] = mkSurface(w, dirOf(w), aliasDesc[alias] ?? alias)
  }
  if (reg.surfaces['wall:back']) reg.surfaces['wall:feature'] = { ...reg.surfaces['wall:back'], description: 'feature wall (alias for the back wall)' }

  // Content-named aliases — the descriptive vocabulary. A wall is addressable by what it
  // holds, not just by direction: the most-windowed wall is `wall:window_wall`; a wall a
  // fireplace / TV / bed sits against is `wall:hearth_wall` etc. Additive — these point at
  // the same wallId as the directional aliases, giving the Resolver a content handle that
  // matches how designers actually speak ("the fireplace wall", "the window wall"). When
  // several walls tie on a feature we suffix `_2`, `_3` in deterministic wall order.
  const SALIENT_ITEM_WALLS: Record<string, string> = {
    fireplace: 'hearth_wall', hearth: 'hearth_wall', tv: 'tv_wall',
    television: 'tv_wall', bed: 'bed_wall', desk: 'desk_wall',
  }
  const addContentAlias = (stem: string, w: WallNode) => {
    let name = `wall:${stem}`
    for (let i = 2; reg.surfaces[name] && reg.surfaces[name].wallId !== w.id; i++) name = `wall:${stem}_${i}`
    if (!reg.surfaces[name]) reg.surfaces[name] = mkSurface(w, dirOf(w), stem.replace(/_/g, ' '))
  }
  // Window wall: only the DOMINANT one (most windows, ties broken by length). "The window
  // wall" reads as singular; windows scattered across other rooms are addressed via their
  // region instead, so we don't generate window_wall_2/_3 noise across the plan.
  const windowWall = scene.walls
    .filter((w) => (contentByWall.get(w.id)?.windows ?? 0) > 0)
    .sort((a, b) => (contentByWall.get(b.id)!.windows - contentByWall.get(a.id)!.windows) || (len(b) - len(a)))[0]
  if (windowWall) addContentAlias('window_wall', windowWall)
  // Furniture-against-wall aliases.
  for (const w of scene.walls) {
    for (const cat of contentByWall.get(w.id)!.itemCats) {
      const stem = SALIENT_ITEM_WALLS[cat]
      if (stem) addContentAlias(stem, w)
    }
  }

  // Regions — one per zone, keyed by category, id, and natural room name. Dimensions in
  // the description so the model can size furniture groups to the actual room.
  for (const z of scene.zones) {
    const [bmin, bmax] = polyBounds(z.polygon)
    const wp: RegionWaypoint = {
      zoneId: z.id, bounds: [bmin, bmax],
      description: `${z.name} (${z.category}), ${(bmax[0] - bmin[0]).toFixed(1)}×${(bmax[1] - bmin[1]).toFixed(1)} m`,
    }
    reg.regions[`region:${z.category}`] = wp
    reg.regions[`region:${z.id}`] = wp
    const slug = z.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
    if (slug) reg.regions[`region:${slug}`] = wp
  }

  // Focal points — the things a room orients around. Windows (one per window) and the
  // salient wall furniture (hearth / TV). These are the Point primitives the facing and
  // flanking anchors below are derived from. Not enumerated to the model directly (no tool
  // consumes a focal point yet); they live here for the anchor derivation, proximity
  // resolution, and the canvas overlay.
  const FOCAL_ITEM_KEY: Record<string, string> = {
    fireplace: 'hearth', hearth: 'hearth', tv: 'tv', television: 'tv',
  }
  const wallOf = (id: string) => scene.walls.find((w) => w.id === id)
  let winN = 0
  for (const op of scene.openings) {
    if (op.type !== 'window') continue
    const wall = wallOf(op.wallId)
    if (!wall) continue
    winN += 1
    const winPos: Vec2 = [
      wall.start[0] + (wall.end[0] - wall.start[0]) * op.position,
      wall.start[1] + (wall.end[1] - wall.start[1]) * op.position,
    ]
    reg.focalPoints[`focal_point:window_${winN}`] = {
      position: winPos, wallId: wall.id, source: 'window',
      description: `window ${winN} on the ${dirOf(wall)} side`,
    }
  }
  for (const it of scene.items) {
    const key = FOCAL_ITEM_KEY[itemCategory(it.assetKey)]
    if (!key || reg.focalPoints[`focal_point:${key}`]) continue
    // Attach to a wall if the item sits against one (enables flanking anchors).
    const onWall = scene.walls.find((w) => distToSegment(it.position, w.start, w.end) < 0.75)
    reg.focalPoints[`focal_point:${key}`] = {
      position: it.position, wallId: onWall?.id, source: key,
      description: `the ${key}`,
    }
  }

  // Anchors — centre of each zone, plus facing + flanking poses derived from focal points.
  for (const z of scene.zones) {
    const c = polyCentroid(z.polygon)
    reg.anchors[`anchor:center_${z.category}`] = { position: c, rotation: 180, description: `centre of the ${z.name}` }
    // Corner anchors — where plants, floor lamps, and tall accents naturally live. Inset
    // 0.45 m along the corner diagonal, turned to face the room.
    z.polygon.forEach((p, i) => {
      const toC = unit(sub(c, p))
      const pos: Vec2 = [p[0] + toC[0] * 0.45, p[1] + toC[1] * 0.45]
      reg.anchors[`anchor:corner_${z.category}_${i + 1}`] = {
        position: pos, rotation: facing(pos, c),
        description: `corner ${i + 1} of the ${z.name} (plants, floor lamps, tall accents)`,
      }
    })
  }
  for (const [fpName, fp] of Object.entries(reg.focalPoints)) {
    const key = fpName.split(':')[1] // window_1 | hearth | tv
    // Facing anchor: stand ~1.4 m off the focal point toward the room centre, turned to face it.
    const toCenter = facing(fp.position, center)
    const rad = (toCenter * Math.PI) / 180
    const facingPos: Vec2 = [fp.position[0] + Math.sin(rad) * 1.4, fp.position[1] + Math.cos(rad) * 1.4]
    reg.anchors[`anchor:facing_${key}`] = {
      position: facingPos, rotation: facing(facingPos, fp.position),
      description: `facing ${fp.description}`,
    }
    // Flanking anchors: only when the focal point is on a wall — step ±0.9 m along the wall
    // from the focal point, set back 0.5 m into the room, facing inward. ("an armchair to the
    // left of the fireplace".)
    const wall = fp.wallId ? wallOf(fp.wallId) : undefined
    if (!wall) continue
    const along = unit(sub(wall.end, wall.start))
    const inward = inwardNormal(wall, center)
    const inwardDeg = facing([0, 0], inward)
    for (const side of ['left', 'right'] as const) {
      const s = side === 'left' ? 1 : -1
      const pos: Vec2 = [
        fp.position[0] + along[0] * 0.9 * s + inward[0] * 0.5,
        fp.position[1] + along[1] * 0.9 * s + inward[1] * 0.5,
      ]
      reg.anchors[`anchor:flank_${key}_${side}`] = {
        position: pos, rotation: inwardDeg,
        description: `to the ${side} of ${fp.description}`,
      }
    }
  }

  // Views — a hero 3/4 from the SW corner + one per non-circulation zone.
  const [[minX, minY]] = sceneBounds(scene)
  reg.views['view:hero_3q'] = {
    position: [minX + 1, 1.6, minY + 1],
    target: [center[0], 1.2, center[1]],
    description: 'hero three-quarter view from the south-west corner',
  }
  // Door world positions (scene space) — a door's view stands in its own doorway looking in.
  const doorPts = scene.openings
    .filter((o) => o.type === 'door')
    .map((o) => {
      const w = scene.walls.find((x) => x.id === o.wallId)
      if (!w) return null
      const f = o.position
      return [w.start[0] + (w.end[0] - w.start[0]) * f, w.start[1] + (w.end[1] - w.start[1]) * f] as Vec2
    })
    .filter((p): p is Vec2 => p !== null)

  for (const z of scene.zones) {
    if (z.category === 'hallway' || z.category === 'bathroom') continue
    const c = polyCentroid(z.polygon)
    // Nearest door that sits on this room's boundary (within ~0.7 m of an edge).
    let door: Vec2 | null = null
    let best = 0.7
    for (const p of doorPts) {
      let d = Infinity
      for (let i = 0, j = z.polygon.length - 1; i < z.polygon.length; j = i++) d = Math.min(d, distToSegment(p, z.polygon[j], z.polygon[i]))
      if (d < best) { best = d; door = p }
    }
    // Stand in the doorway itself at eye height, looking toward the room centre.
    const position: Vec3 = door
      ? [door[0], 1.6, door[1]]
      : [c[0], 1.6, Math.max(minY + 0.5, c[1] - 3)]
    reg.views[`view:${z.category}`] = {
      position,
      target: [c[0], 1.2, c[1]],
      description: `${z.name} from the doorway`,
    }
  }

  return reg
}

// ── resolvers (deterministic index over the scene) ────────────────────────────
export function resolveSurface(reg: WaypointRegistry, name: string): string | null {
  return reg.surfaces[name]?.wallId ?? null
}
export function resolveRegion(reg: WaypointRegistry, name: string): string | null {
  return reg.regions[name]?.zoneId ?? null
}
export function resolveAnchor(reg: WaypointRegistry, name: string): AnchorWaypoint | null {
  return reg.anchors[name] ?? null
}
export function resolveView(reg: WaypointRegistry, name: string): ViewWaypoint | null {
  return reg.views[name] ?? null
}

/** Distinct surfaces by wallId (the alias map points several names at the same wall). */
function distinctSurfaces(reg: WaypointRegistry): SurfaceWaypoint[] {
  const seen = new Set<string>()
  const out: SurfaceWaypoint[] = []
  for (const s of Object.values(reg.surfaces)) {
    if (seen.has(s.wallId)) continue
    seen.add(s.wallId)
    out.push(s)
  }
  return out
}

/**
 * Resolve a wall reference to a wallId. Accepts either a direct waypoint `name`, or a
 * `relation` (opposite / adjacent / left_of / right_of) applied to a `relativeTo`
 * reference wall. Relations are computed from the inward normals — no vision, no model.
 */
export function resolveWall(reg: WaypointRegistry, ref: WallRef): string | null {
  if (ref.relation && ref.relativeTo) {
    const base = reg.surfaces[ref.relativeTo]
    if (!base) return null
    const others = distinctSurfaces(reg).filter((s) => s.wallId !== base.wallId)
    if (others.length === 0) return null

    if (ref.relation === 'opposite') {
      // most antiparallel inward normal (faces back at the reference wall); ties broken by
      // distance ACROSS the room along the reference normal, so we pick the far exterior
      // wall rather than a parallel interior divider that happens to share the normal.
      const proj = (s: SurfaceWaypoint) => dot(sub(s.center, base.center), base.normal)
      return [...others].sort((a, b) => {
        const dd = dot(a.normal, base.normal) - dot(b.normal, base.normal)
        return Math.abs(dd) > 1e-3 ? dd : proj(b) - proj(a)
      })[0].wallId
    }
    if (ref.relation === 'adjacent') {
      // shares a corner; among those, the most perpendicular to the reference
      const touching = others.filter((s) => {
        const wa = { id: base.wallId, start: base.start, end: base.end } as WallNode
        const wb = { id: s.wallId, start: s.start, end: s.end } as WallNode
        return shareCorner(wa, wb)
      })
      const pool = touching.length ? touching : others
      return [...pool].sort((a, b) => Math.abs(dot(a.normal, base.normal)) - Math.abs(dot(b.normal, base.normal)))[0].wallId
    }
    // left_of / right_of — relative to standing against the reference wall, facing into
    // the room along its inward normal. "left" = normal rotated +90°.
    const sideDir: Vec2 = ref.relation === 'left_of'
      ? [-base.normal[1], base.normal[0]]
      : [base.normal[1], -base.normal[0]]
    return [...others].sort((a, b) =>
      dot(sub(b.center, base.center), sideDir) - dot(sub(a.center, base.center), sideDir),
    )[0].wallId
  }
  if (ref.name) return resolveSurface(reg, ref.name)
  return null
}

// ── label helpers (for the interactive canvas) ────────────────────────────────
/** All waypoint names pointing at a given wall (e.g. ["wall:back", "wall:feature"]). */
export function surfaceLabels(reg: WaypointRegistry, wallId: string): string[] {
  return Object.entries(reg.surfaces).filter(([, s]) => s.wallId === wallId).map(([n]) => n)
}
/** All region waypoint names pointing at a given zone. */
export function regionLabels(reg: WaypointRegistry, zoneId: string): string[] {
  return Object.entries(reg.regions).filter(([, r]) => r.zoneId === zoneId).map(([n]) => n)
}
/** A short human label for a wall ("back wall") or zone ("living room"), for hover UI. */
export function prettyLabel(names: string[]): string | null {
  if (!names.length) return null
  // Prefer the directional/feature alias over the raw semantic tag.
  const priority = ['wall:back', 'wall:front', 'wall:left', 'wall:right', 'wall:feature']
  const pick = priority.find((p) => names.includes(p)) ?? names[0]
  const bare = pick.split(':')[1]?.replace(/_/g, ' ') ?? pick
  if (pick.startsWith('wall:')) return /wall/.test(bare) ? bare : `${bare} wall`
  if (pick.startsWith('region:')) return bare
  return bare
}

/**
 * query_region — resolve a free-form spatial phrase to a waypoint name by deterministic
 * keyword/geometry scoring (NOT vision). Returns the best matching waypoint name, or null.
 */
export function queryRegion(reg: WaypointRegistry, description: string): string | null {
  const q = description.toLowerCase()
  const tokens = q.split(/[^a-z0-9]+/).filter(Boolean)
  const entries: { name: string; text: string }[] = []
  for (const [name, v] of Object.entries(reg.surfaces)) entries.push({ name, text: `${name} ${v.description} ${v.direction} ${v.adjacentContent.join(' ')}` })
  for (const [name, v] of Object.entries(reg.regions)) entries.push({ name, text: `${name} ${v.description}` })
  for (const [name, v] of Object.entries(reg.anchors)) entries.push({ name, text: `${name} ${v.description}` })
  for (const [name, v] of Object.entries(reg.views)) entries.push({ name, text: `${name} ${v.description}` })

  let best: { name: string; score: number } | null = null
  for (const e of entries) {
    const hay = e.text.toLowerCase()
    let score = 0
    for (const t of tokens) if (t.length > 2 && hay.includes(t)) score += 1
    if (score > (best?.score ?? 0)) best = { name: e.name, score }
  }
  return best && best.score > 0 ? best.name : null
}
