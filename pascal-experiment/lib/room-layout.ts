import type { Material, OpeningNode, Vec2, WallNode, WrightScene, ZoneNode } from './wright-types'

export interface RoomRect {
  /** Existing Wright zone to preserve when this measured room is edited. */
  sourceZoneId?: string
  name: string
  category: string
  x: number
  y: number
  width: number
  depth: number
}

export interface ReconcileIssue {
  code: 'layout' | 'unsupported_zone' | 'item_outside' | 'opening_invalid' | 'annotation_invalid'
  message: string
  blocking: true
}

export interface ReconcileResult {
  scene: WrightScene | null
  issues: ReconcileIssue[]
  summary: { rooms: number; items: number; openings: number; annotations: number }
}

export interface LayoutIssue {
  code: 'empty' | 'size' | 'overlap' | 'detached'
  message: string
  rooms: number[]
}

const WALL_HEIGHT = 2.8
const EPSILON = 0.001
const WALL_MATERIAL: Material = { name: 'warm chalk plaster', color: '#e3d8c5' }
const FLOOR_MATERIAL: Material = { name: 'pale natural oak', color: '#bea17c' }
const CEILING_MATERIAL: Material = { name: 'soft mineral white plaster', color: '#ece8df' }

type Axis = 'h' | 'v'
type Side = 'north' | 'south' | 'east' | 'west'
interface RawEdge { axis: Axis; at: number; lo: number; hi: number; room: number; side: Side }
interface Segment extends RawEdge { owners: number[]; sides: Side[]; wallId: string }

const close = (a: number, b: number) => Math.abs(a - b) < EPSILON
const clean = (value: number) => Math.round(value * 1000) / 1000
const slug = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'room'
const spanOverlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
const wallLength = (wall: WallNode) => Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])
const pointInRoom = ([x, y]: Vec2, room: RoomRect) => x >= room.x - EPSILON && x <= room.x + room.width + EPSILON && y >= room.y - EPSILON && y <= room.y + room.depth + EPSILON

function rectangleFromZone(zone: ZoneNode): RoomRect | null {
  if (zone.polygon.length !== 4) return null
  const xs = zone.polygon.map(([x]) => clean(x))
  const ys = zone.polygon.map(([, y]) => clean(y))
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const corners = new Set(zone.polygon.map(([x, y]) => `${clean(x)}:${clean(y)}`))
  if (corners.size !== 4 || ![[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]].every(([x, y]) => corners.has(`${x}:${y}`))) return null
  return { sourceZoneId: zone.id, name: zone.name, category: zone.category, x: minX, y: minY, width: clean(maxX - minX), depth: clean(maxY - minY) }
}

/** Measured layouts stay editable; freeform Pascal zones remain in Advanced. */
export function roomsFromScene(scene: WrightScene): { rooms: RoomRect[]; issues: ReconcileIssue[] } {
  const rooms: RoomRect[] = []
  const issues: ReconcileIssue[] = []
  for (const zone of scene.zones) {
    const room = rectangleFromZone(zone)
    if (room) rooms.push(room)
    else issues.push({ code: 'unsupported_zone', blocking: true, message: `${zone.name} has a freeform outline. Edit it in Advanced so Wright does not simplify it.` })
  }
  return { rooms, issues }
}

function rawEdges(room: RoomRect, index: number): RawEdge[] {
  const x1 = clean(room.x + room.width)
  const y1 = clean(room.y + room.depth)
  return [
    { axis: 'h', at: room.y, lo: room.x, hi: x1, room: index, side: 'south' },
    { axis: 'h', at: y1, lo: room.x, hi: x1, room: index, side: 'north' },
    { axis: 'v', at: room.x, lo: room.y, hi: y1, room: index, side: 'west' },
    { axis: 'v', at: x1, lo: room.y, hi: y1, room: index, side: 'east' },
  ]
}

function roomsTouch(a: RoomRect, b: RoomRect): boolean {
  const vertical = (close(a.x + a.width, b.x) || close(b.x + b.width, a.x)) && spanOverlap(a.y, a.y + a.depth, b.y, b.y + b.depth) > EPSILON
  const horizontal = (close(a.y + a.depth, b.y) || close(b.y + b.depth, a.y)) && spanOverlap(a.x, a.x + a.width, b.x, b.x + b.width) > EPSILON
  return vertical || horizontal
}

export function validateRoomLayout(rooms: RoomRect[]): LayoutIssue[] {
  if (!rooms.length) return [{ code: 'empty', message: 'Add at least one room.', rooms: [] }]
  const issues: LayoutIssue[] = []
  rooms.forEach((room, index) => {
    if (room.width < 1.5 || room.depth < 1.5) issues.push({ code: 'size', message: `${room.name || `Room ${index + 1}`} must be at least 1.5 × 1.5 m.`, rooms: [index] })
  })
  for (let first = 0; first < rooms.length; first += 1) for (let second = first + 1; second < rooms.length; second += 1) {
    const a = rooms[first]!, b = rooms[second]!
    if (spanOverlap(a.x, a.x + a.width, b.x, b.x + b.width) > EPSILON && spanOverlap(a.y, a.y + a.depth, b.y, b.y + b.depth) > EPSILON) {
      issues.push({ code: 'overlap', message: `${a.name} overlaps ${b.name}. Move one room until their edges meet.`, rooms: [first, second] })
    }
  }
  if (rooms.length > 1 && !issues.some((issue) => issue.code === 'overlap')) {
    const reached = new Set<number>([0])
    let changed = true
    while (changed) {
      changed = false
      rooms.forEach((room, index) => {
        if (reached.has(index)) return
        if ([...reached].some((other) => roomsTouch(room, rooms[other]!))) { reached.add(index); changed = true }
      })
    }
    rooms.forEach((room, index) => {
      if (!reached.has(index)) issues.push({ code: 'detached', message: `${room.name} is detached. Move it until one edge touches another room.`, rooms: [index] })
    })
  }
  return issues
}

function compileSegments(rooms: RoomRect[]): Segment[] {
  const edges = rooms.flatMap(rawEdges)
  const groups = new Map<string, RawEdge[]>()
  for (const edge of edges) {
    const key = `${edge.axis}:${clean(edge.at)}`
    groups.set(key, [...(groups.get(key) ?? []), edge])
  }
  const segments: Segment[] = []
  let index = 0
  for (const group of groups.values()) {
    const points = [...new Set(group.flatMap((edge) => [clean(edge.lo), clean(edge.hi)]))].sort((a, b) => a - b)
    for (let point = 0; point < points.length - 1; point += 1) {
      const lo = points[point]!, hi = points[point + 1]!
      if (hi - lo < EPSILON) continue
      const covering = group.filter((edge) => edge.lo <= lo + EPSILON && edge.hi >= hi - EPSILON)
      const owners = [...new Set(covering.map((edge) => edge.room))]
      if (!owners.length) continue
      const first = covering[0]!
      segments.push({ ...first, lo, hi, owners, sides: covering.map((edge) => edge.side), wallId: `wall_${index++}` })
    }
  }
  return segments
}

function segmentPoints(segment: Segment): [Vec2, Vec2] {
  return segment.axis === 'h'
    ? [[segment.lo, segment.at], [segment.hi, segment.at]]
    : [[segment.at, segment.lo], [segment.at, segment.hi]]
}

function opening(wallId: string, type: 'door' | 'window', width: number, index: number): OpeningNode {
  return {
    id: `${type}_${index}`,
    type,
    wallId,
    width,
    height: type === 'door' ? 2.1 : 1.4,
    position: 0.5,
    ...(type === 'window' ? { sill: 0.85 } : {}),
  }
}

export function buildMeasuredRoomScene(rooms: RoomRect[], base: Pick<WrightScene, 'id' | 'name'>): WrightScene {
  const issues = validateRoomLayout(rooms)
  if (issues.length) throw new Error(issues[0]!.message)
  const segments = compileSegments(rooms)
  const walls: WallNode[] = segments.map((segment) => {
    const [start, end] = segmentPoints(segment)
    const roomNames = segment.owners.map((owner) => slug(rooms[owner]!.name)).join('_')
    return {
      id: segment.wallId,
      type: 'wall',
      start,
      end,
      height: WALL_HEIGHT,
      exterior: segment.owners.length === 1,
      material: { ...WALL_MATERIAL },
      semantic: segment.owners.length === 1 ? `${roomNames}_${segment.sides[0]}` : `${roomNames}_shared`,
    }
  })
  const zones: ZoneNode[] = rooms.map((room, index) => ({
    id: `zone_${index}_${slug(room.name)}`,
    type: 'zone',
    name: room.name || `Room ${index + 1}`,
    category: room.category,
    polygon: [[room.x, room.y], [room.x + room.width, room.y], [room.x + room.width, room.y + room.depth], [room.x, room.y + room.depth]],
    floorMaterial: { ...FLOOR_MATERIAL },
    ceiling: { ...CEILING_MATERIAL },
  }))
  const openings: OpeningNode[] = []
  const internalPairs = new Map<string, Segment[]>()
  for (const segment of segments.filter((candidate) => candidate.owners.length === 2)) {
    const pair = [...segment.owners].sort((a, b) => a - b).join(':')
    internalPairs.set(pair, [...(internalPairs.get(pair) ?? []), segment])
  }
  for (const shared of internalPairs.values()) {
    const segment = [...shared].sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo))[0]!
    const length = segment.hi - segment.lo
    if (length >= 1.1) openings.push(opening(segment.wallId, 'door', Math.min(0.9, length - 0.2), openings.length))
  }
  const entryRoom = rooms.reduce((best, room, index) => room.y < rooms[best]!.y || (close(room.y, rooms[best]!.y) && room.x < rooms[best]!.x) ? index : best, 0)
  const exteriorFor = (room: number) => segments.filter((segment) => segment.owners.length === 1 && segment.owners[0] === room)
  const entrySegment = [...exteriorFor(entryRoom)].sort((a, b) => {
    const aSouth = a.side === 'south' ? 1 : 0, bSouth = b.side === 'south' ? 1 : 0
    return bSouth - aSouth || (b.hi - b.lo) - (a.hi - a.lo)
  })[0]
  if (entrySegment && entrySegment.hi - entrySegment.lo >= 1.1) openings.push(opening(entrySegment.wallId, 'door', 0.9, openings.length))
  rooms.forEach((_, room) => {
    const candidate = exteriorFor(room)
      .filter((segment) => segment.wallId !== entrySegment?.wallId && segment.hi - segment.lo >= 1.1)
      .sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo))[0]
    if (candidate) openings.push(opening(candidate.wallId, 'window', Math.min(1.4, candidate.hi - candidate.lo - 0.2), openings.length))
  })
  return {
    id: base.id,
    name: base.name,
    walls,
    zones,
    openings,
    items: [],
    lighting: 'soft_diffuse',
    lightingIntensity: 1,
  }
}

function wallMatch(oldWall: WallNode, candidates: WallNode[]): WallNode | undefined {
  const sameMeaning = candidates.filter((wall) => wall.semantic === oldWall.semantic)
  const midpoint = (wall: WallNode): Vec2 => [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2]
  const oldMid = midpoint(oldWall)
  const oldHorizontal = close(oldWall.start[1], oldWall.end[1])
  const parallel = candidates.filter((wall) => close(wall.start[1], wall.end[1]) === oldHorizontal)
  return [...(sameMeaning.length ? sameMeaning : parallel)].sort((a, b) => {
    const am = midpoint(a), bm = midpoint(b)
    return Math.hypot(am[0] - oldMid[0], am[1] - oldMid[1]) - Math.hypot(bm[0] - oldMid[0], bm[1] - oldMid[1])
  })[0]
}

function pointAlongWall(wall: WallNode, position: number): Vec2 {
  return [wall.start[0] + (wall.end[0] - wall.start[0]) * position, wall.start[1] + (wall.end[1] - wall.start[1]) * position]
}

function distanceToWall(point: Vec2, wall: WallNode): number {
  const dx = wall.end[0] - wall.start[0], dy = wall.end[1] - wall.start[1]
  const length2 = dx * dx + dy * dy
  const at = length2 ? Math.max(0, Math.min(1, ((point[0] - wall.start[0]) * dx + (point[1] - wall.start[1]) * dy) / length2)) : 0
  return Math.hypot(point[0] - wall.start[0] - at * dx, point[1] - wall.start[1] - at * dy)
}

function wallForPoint(oldWall: WallNode, point: Vec2, candidates: WallNode[]): WallNode | undefined {
  const oldHorizontal = close(oldWall.start[1], oldWall.end[1])
  const parallel = candidates.filter((wall) => close(wall.start[1], wall.end[1]) === oldHorizontal)
  const sameMeaning = parallel.filter((wall) => wall.semantic === oldWall.semantic)
  return [...(sameMeaning.length ? sameMeaning : parallel)].sort((a, b) => distanceToWall(point, a) - distanceToWall(point, b))[0]
}

function positionOnWall(point: Vec2, wall: WallNode): number {
  const dx = wall.end[0] - wall.start[0], dy = wall.end[1] - wall.start[1]
  const length2 = dx * dx + dy * dy
  return length2 ? Math.max(0, Math.min(1, ((point[0] - wall.start[0]) * dx + (point[1] - wall.start[1]) * dy) / length2)) : 0
}

/** Rebuild a measured shell without silently dropping design intent. */
export function reconcileMeasuredRoomScene(rooms: RoomRect[], current: WrightScene): ReconcileResult {
  const summary = { rooms: rooms.length, items: current.items.length, openings: current.openings.length, annotations: current.annotations?.length ?? 0 }
  const layoutIssues = validateRoomLayout(rooms)
  if (layoutIssues.length) return { scene: null, issues: layoutIssues.map((issue) => ({ code: 'layout', blocking: true, message: issue.message })), summary }
  const extracted = roomsFromScene(current)
  if (extracted.issues.length) return { scene: null, issues: extracted.issues, summary }

  const next = buildMeasuredRoomScene(rooms, current)
  const oldZones = new Map(current.zones.map((zone) => [zone.id, zone]))
  next.zones = next.zones.map((zone, index) => {
    const old = rooms[index]?.sourceZoneId ? oldZones.get(rooms[index]!.sourceZoneId!) : undefined
    return old ? { ...zone, id: old.id, floorMaterial: structuredClone(old.floorMaterial), ...(old.ceiling ? { ceiling: structuredClone(old.ceiling) } : {}) } : zone
  })

  const wallMap = new Map<string, WallNode>()
  const claimed = new Set<string>()
  for (const oldWall of current.walls) {
    const match = wallMatch(oldWall, next.walls.filter((wall) => !claimed.has(wall.id)))
    if (!match) continue
    claimed.add(match.id)
    wallMap.set(oldWall.id, match)
  }
  next.walls = next.walls.map((wall) => {
    const identitySource = current.walls.find((candidate) => wallMap.get(candidate.id)?.id === wall.id)
    const finishSource = identitySource ?? wallMatch(wall, current.walls)
    return finishSource ? { ...wall, ...(identitySource ? { id: identitySource.id } : {}), height: finishSource.height, material: structuredClone(finishSource.material) } : wall
  })
  const issues: ReconcileIssue[] = []
  for (const item of current.items) if (!rooms.some((room) => pointInRoom(item.position, room))) issues.push({ code: 'item_outside', blocking: true, message: `${item.product?.title ?? item.assetKey} would sit outside the edited rooms${item.retained ? ' and is marked Keep' : ''}. Enlarge or move the room first.` })
  const openings: OpeningNode[] = []
  for (const opening of current.openings) {
    const oldWall = current.walls.find((candidate) => candidate.id === opening.wallId)
    const oldPoint = oldWall ? pointAlongWall(oldWall, opening.position) : null
    const wall = oldWall && oldPoint ? wallForPoint(oldWall, oldPoint, next.walls) : undefined
    const position = wall && oldPoint ? positionOnWall(oldPoint, wall) : opening.position
    if (!wall || distanceToWall(oldPoint!, wall) > 1 || wallLength(wall) - opening.width < 0.2 || position * wallLength(wall) < opening.width / 2 + 0.1 || (1 - position) * wallLength(wall) < opening.width / 2 + 0.1) issues.push({ code: 'opening_invalid', blocking: true, message: `The ${opening.type} on ${oldWall?.semantic ?? 'a changed wall'} no longer fits. Widen that wall or remove the opening first.` })
    else openings.push({ ...opening, wallId: wall.id, position })
  }
  const annotations = (current.annotations ?? []).map((annotation) => {
    if (!annotation.wallId) return annotation
    const oldWall = current.walls.find((wall) => wall.id === annotation.wallId)
    const wall = oldWall ? wallForPoint(oldWall, annotation.position, next.walls) : undefined
    if (!wall || distanceToWall(annotation.position, wall) > 1) { issues.push({ code: 'annotation_invalid', blocking: true, message: `${annotation.note ?? annotation.kind.replaceAll('_', ' ')} points to a wall that would disappear. Move or remove that note first.` }); return annotation }
    return { ...annotation, wallId: wall.id }
  })
  if (issues.length) return { scene: null, issues, summary }

  const polygons = new Map(next.zones.map((zone) => [zone.id, zone.polygon]))
  const remapZoneId = new Map(rooms.map((room, index) => [room.sourceZoneId, next.zones[index]?.id]))
  const slabs = (current.slabs ?? []).map((slab) => {
    const zoneId = slab.zoneId ? remapZoneId.get(slab.zoneId) : undefined
    return zoneId && polygons.get(zoneId) ? { ...slab, zoneId, polygon: structuredClone(polygons.get(zoneId)!) } : structuredClone(slab)
  })
  const ceilings = (current.ceilings ?? []).map((ceiling) => {
    const zoneId = ceiling.zoneId ? remapZoneId.get(ceiling.zoneId) : undefined
    return zoneId && polygons.get(zoneId) ? { ...ceiling, zoneId, polygon: structuredClone(polygons.get(zoneId)!) } : structuredClone(ceiling)
  })
  return { scene: { ...next, items: structuredClone(current.items), openings, annotations: structuredClone(annotations), slabs, ceilings, lighting: current.lighting, lightingIntensity: current.lightingIntensity, timeOfDay: current.timeOfDay }, issues: [], summary: { ...summary, openings: openings.length, annotations: annotations.length } }
}
