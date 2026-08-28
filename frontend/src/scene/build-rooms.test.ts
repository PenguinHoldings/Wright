import { describe, it, expect } from 'vitest'
import { buildScene, emptyScene, type RoomRect } from './build-rooms'

// Two rooms drawn flush: Living [0..5]×[0..4], Bedroom [5..8]×[0..4] — they share A's east
// edge / B's west edge.
const A: RoomRect = { name: 'Living', category: 'living', x: 0, y: 0, w: 5, h: 4 }
const B: RoomRect = { name: 'Bedroom', category: 'bedroom', x: 5, y: 0, w: 3, h: 4 }

describe('emptyScene', () => {
  it('is a valid, empty scene', () => {
    const s = emptyScene('Untitled')
    expect(s.zones).toEqual([])
    expect(s.walls).toEqual([])
    expect(s.openings).toEqual([])
    expect(s.id).toBeTruthy()
  })
})

describe('buildScene (positioned rooms)', () => {
  it('one zone + four walls per room, at the drawn positions', () => {
    const s = buildScene([A, B], 'Flat')
    expect(s.name).toBe('Flat')
    expect(s.zones).toHaveLength(2)
    expect(s.walls).toHaveLength(8)
    expect(s.zones[0].polygon).toEqual([[0, 0], [5, 0], [5, 4], [0, 4]])
    expect(s.zones[1].polygon).toEqual([[5, 0], [8, 0], [8, 4], [5, 4]])
  })

  it('marks the shared wall interior and adds exactly one connecting door on it', () => {
    const s = buildScene([A, B])
    const aEast = s.walls.find((w) => w.semantic === 'Living_east')!
    const bWest = s.walls.find((w) => w.semantic === 'Bedroom_west')!
    expect(aEast.exterior).toBe(false) // shared → interior
    expect(bWest.exterior).toBe(false)
    const doorsOnShared = s.openings.filter((o) => o.type === 'door' && (o.wallId === aEast.id || o.wallId === bWest.id))
    expect(doorsOnShared).toHaveLength(1) // one door for the shared edge, not two
  })

  it('outer walls are exterior and carry windows; the front room gets an entry door', () => {
    const s = buildScene([A, B])
    const aWest = s.walls.find((w) => w.semantic === 'Living_west')!
    const aSouth = s.walls.find((w) => w.semantic === 'Living_south')!
    expect(aWest.exterior).toBe(true)
    expect(s.openings.some((o) => o.type === 'window')).toBe(true)
    expect(s.openings.some((o) => o.type === 'door' && o.wallId === aSouth.id)).toBe(true)
    // every opening references a real wall
    const wallIds = new Set(s.walls.map((w) => w.id))
    expect(s.openings.every((o) => wallIds.has(o.wallId))).toBe(true)
  })

  it('detached rooms have no shared walls (all exterior)', () => {
    const far: RoomRect = { name: 'Studio', category: 'office', x: 20, y: 20, w: 3, h: 3 }
    const s = buildScene([A, far])
    expect(s.walls.filter((w) => !w.exterior)).toHaveLength(0)
  })

  it('returns an empty scene for no rooms', () => {
    expect(buildScene([]).zones).toEqual([])
  })

  it('a garden gets a grass floor, low open boundary walls, and no windows', () => {
    const garden: RoomRect = { name: 'Garden', category: 'garden', x: 20, y: 20, w: 4, h: 4 }
    const s = buildScene([garden])
    const zone = s.zones[0]
    expect(zone.category).toBe('garden')
    expect(zone.floorMaterial.name.toLowerCase()).toContain('grass')
    // Open (exterior) garden edges are low boundary walls, not full-height room walls.
    const exterior = s.walls.filter((w) => w.exterior)
    expect(exterior.length).toBeGreaterThan(0)
    expect(exterior.every((w) => w.height < 2)).toBe(true)
    // Gardens are open to the sky — no windows punched in the boundary.
    expect(s.openings.some((o) => o.type === 'window')).toBe(false)
  })
})
