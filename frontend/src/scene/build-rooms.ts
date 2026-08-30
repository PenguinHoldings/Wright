/**
 * Manual layout builder (Stage D) — the honest replacement for the faked floor-plan import.
 *
 * The user draws rooms as rectangles on a metric grid (see RoomBuilder). `buildScene` turns
 * those positioned rectangles into a real Scene: a zone + four walls per room, a connecting
 * door wherever two rooms share an edge, a window on each room's outer (unshared) wall, and
 * an entry door on the front-most room. Deterministic — geometry comes from the drawn
 * positions, never a model — which is what lets it be honest about what it produces.
 */
import type { Material, OpeningNode, Scene, Vec2, WallNode, ZoneNode } from './types'
import { isOutdoorZone, DEFAULT_GARDEN_FLOOR } from './outdoor'

/** A room rectangle placed on the plan. All values in metres; (x,y) is the SW corner. */
export interface RoomRect {
  name: string
  /** living | kitchen | bedroom | bathroom | hallway | office */
  category: string
  x: number
  y: number
  w: number
  h: number
}

export const WALL_MAT: Material = { name: 'Plaster', color: '#E8E4DC' }
export const GARDEN_WALL_MAT: Material = { name: 'garden wall', color: '#CFC7B8' }
export const FLOOR_MAT: Material = { name: 'Oak', color: '#B89A73' }
export const WALL_HEIGHT = 2.8
const GARDEN_WALL_HEIGHT = 1.2 // a low boundary wall for the open edges of a garden
const EPS = 0.02

const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

const overlap = (a0: number, a1: number, b0: number, b1: number): number =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

/** A valid, empty scene — the honest starting point for a new project. */
export function emptyScene(name = 'Untitled'): Scene {
  return { id: uid(), name, walls: [], zones: [], openings: [], items: [], lighting: 'soft_diffuse' }
}

interface Edge {
  /** 'h' = horizontal wall (constant y), 'v' = vertical wall (constant x). */
  axis: 'h' | 'v'
  /** the constant coordinate (y for horizontal, x for vertical). */
  at: number
  /** span along the other axis. */
  lo: number
  hi: number
}

/** Does this room have a neighbour flush against the given edge (making it an interior wall)? */
function isShared(edge: Edge, self: number, rooms: RoomRect[]): boolean {
  for (let j = 0; j < rooms.length; j++) {
    if (j === self) continue
    const r = rooms[j]
    if (edge.axis === 'h') {
      const touches = Math.abs(r.y - edge.at) < EPS || Math.abs(r.y + r.h - edge.at) < EPS
      if (touches && overlap(edge.lo, edge.hi, r.x, r.x + r.w) > EPS) return true
    } else {
      const touches = Math.abs(r.x - edge.at) < EPS || Math.abs(r.x + r.w - edge.at) < EPS
      if (touches && overlap(edge.lo, edge.hi, r.y, r.y + r.h) > EPS) return true
    }
  }
  return false
}

export function buildScene(rooms: RoomRect[], name = 'My space'): Scene {
  if (rooms.length === 0) return emptyScene(name)

  const walls: WallNode[] = []
  const zones: ZoneNode[] = []
  const openings: OpeningNode[] = []
  let wn = 0
  let on = 0

  const wall = (start: Vec2, end: Vec2, exterior: boolean, semantic: string, garden = false): WallNode => {
    // A garden's OPEN (exterior) edges are a low boundary wall; a shared edge to an indoor room
    // stays full height so a patio door fits. Indoor rooms are always full height.
    const low = garden && exterior
    const w: WallNode = {
      id: `wall-${wn++}`, type: 'wall', start, end,
      height: low ? GARDEN_WALL_HEIGHT : WALL_HEIGHT, exterior,
      material: garden ? GARDEN_WALL_MAT : WALL_MAT, semantic,
    }
    walls.push(w)
    return w
  }
  const window = (wallId: string, span: number) =>
    openings.push({ id: `open-${on++}`, type: 'window', wallId, width: Math.min(1.4, span * 0.6), height: 1.4, position: 0.5, sill: 0.9 })
  const door = (wallId: string) =>
    openings.push({ id: `open-${on++}`, type: 'door', wallId, width: 0.9, height: 2.1, position: 0.5 })

  // Front-most room (lowest y) gets the entry door on its south wall.
  let frontRoom = 0
  rooms.forEach((r, i) => { if (r.y < rooms[frontRoom].y - EPS) frontRoom = i })

  rooms.forEach((room, i) => {
    const x0 = room.x, x1 = room.x + room.w, y0 = room.y, y1 = room.y + room.h
    const garden = isOutdoorZone(room)

    zones.push({
      id: `zone-${i}`,
      type: 'zone',
      name: room.name || `Room ${i + 1}`,
      category: room.category,
      polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
      floorMaterial: garden ? { ...DEFAULT_GARDEN_FLOOR } : FLOOR_MAT,
    })

    const southShared = isShared({ axis: 'h', at: y0, lo: x0, hi: x1 }, i, rooms)
    const northShared = isShared({ axis: 'h', at: y1, lo: x0, hi: x1 }, i, rooms)
    const westShared = isShared({ axis: 'v', at: x0, lo: y0, hi: y1 }, i, rooms)
    const eastShared = isShared({ axis: 'v', at: x1, lo: y0, hi: y1 }, i, rooms)

    const south = wall([x0, y0], [x1, y0], !southShared, `${room.name}_south`, garden)
    const north = wall([x0, y1], [x1, y1], !northShared, `${room.name}_north`, garden)
    const west = wall([x0, y0], [x0, y1], !westShared, `${room.name}_west`, garden)
    const east = wall([x1, y0], [x1, y1], !eastShared, `${room.name}_east`, garden)

    // Gardens are open to the sky — no windows punched in their low boundary walls.
    if (!garden) {
      // A window on the first available outer wall (prefer the longer street-facing ones).
      if (!northShared) window(north.id, room.w)
      else if (!southShared && i !== frontRoom) window(south.id, room.w)
      else if (!eastShared) window(east.id, room.h)
      else if (!westShared) window(west.id, room.h)
    }

    // A connecting door on each shared wall — but only the east/north sides, so a shared edge
    // between two rooms yields exactly one door (the neighbour handles its own other sides).
    if (eastShared) door(east.id)
    if (northShared) door(north.id)

    // The entry — never on a garden's low open wall.
    if (i === frontRoom && !garden) door(south.id)
  })

  return { id: uid(), name, walls, zones, openings, items: [], lighting: 'soft_diffuse' }
}
