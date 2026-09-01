import type { Material, OpeningNode, Vec2, WallNode, WrightScene, ZoneNode } from './wright-types'

export interface RoomRect {
  name: string
  category: string
  x: number
  y: number
  width: number
  depth: number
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
