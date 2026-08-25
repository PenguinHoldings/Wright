/**
 * Manual room builder (Stage D) — the honest replacement for the faked floor-plan import.
 *
 * `buildScene` turns a list of room specs (name + category + width × length, in metres) into
 * a real Scene: each room is a rectangle with four walls, a north window, and a door (an
 * entry on the first room, a connecting door to the previous room after that). Rooms lay out
 * left-to-right sharing party walls. Deterministic — no model, no invented geometry — which
 * is exactly why it can be honest about what it produces.
 *
 * This is the near-term path; the VLM plan extractor drops in later behind the same Scene
 * output, changing nothing downstream.
 */
import type { Material, OpeningNode, Scene, Vec2, WallNode, ZoneNode } from './types'

export interface RoomSpec {
  name: string
  /** living | kitchen | bedroom | bathroom | hallway */
  category: string
  /** metres, east–west */
  width: number
  /** metres, north–south */
  length: number
}

const WALL_MAT: Material = { name: 'Plaster', color: '#E8E4DC' }
const FLOOR_MAT: Material = { name: 'Oak', color: '#B89A73' }
const WALL_HEIGHT = 2.8

const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

/** A valid, empty scene — the honest starting point for a new project. */
export function emptyScene(name = 'Untitled'): Scene {
  return { id: uid(), name, walls: [], zones: [], openings: [], items: [], lighting: 'soft_diffuse' }
}

export function buildScene(rooms: RoomSpec[], name = 'My space'): Scene {
  if (rooms.length === 0) return emptyScene(name)

  const walls: WallNode[] = []
  const zones: ZoneNode[] = []
  const openings: OpeningNode[] = []
  let cursorX = 0
  let wn = 0
  let zn = 0
  let on = 0

  rooms.forEach((room, i) => {
    const width = Math.max(1, room.width)
    const length = Math.max(1, room.length)
    const x0 = cursorX
    const x1 = cursorX + width
    const y0 = 0
    const y1 = length
    const first = i === 0
    const last = i === rooms.length - 1

    zones.push({
      id: `zone-${zn++}`,
      type: 'zone',
      name: room.name,
      category: room.category,
      polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
      floorMaterial: FLOOR_MAT,
    })

    const wall = (start: Vec2, end: Vec2, exterior: boolean, semantic: string): WallNode => ({
      id: `wall-${wn++}`,
      type: 'wall',
      start,
      end,
      height: WALL_HEIGHT,
      exterior,
      material: WALL_MAT,
      semantic,
    })

    const south = wall([x0, y0], [x1, y0], true, `${room.name}_south`)
    const north = wall([x0, y1], [x1, y1], true, `${room.name}_north`)
    const west = wall([x0, y0], [x0, y1], first, first ? `${room.name}_west` : `divider_${i}`)
    const east = wall([x1, y0], [x1, y1], last, `${room.name}_east`)
    walls.push(south, north, west, east)

    // A window centred on the north wall.
    openings.push({
      id: `open-${on++}`,
      type: 'window',
      wallId: north.id,
      width: Math.min(1.4, width * 0.6),
      height: 1.4,
      position: 0.5,
      sill: 0.9,
    })
    // A door: the entry (first room, south wall) or a link to the previous room (west wall).
    openings.push({
      id: `open-${on++}`,
      type: 'door',
      wallId: first ? south.id : west.id,
      width: 0.9,
      height: 2.1,
      position: 0.5,
    })

    cursorX = x1
  })

  return { id: uid(), name, walls, zones, openings, items: [], lighting: 'soft_diffuse' }
}
