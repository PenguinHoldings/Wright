import { describe, it, expect } from 'vitest'
import { buildScene, emptyScene, type RoomSpec } from './build-rooms'

describe('emptyScene', () => {
  it('is a valid, empty scene', () => {
    const s = emptyScene('Untitled')
    expect(s.zones).toEqual([])
    expect(s.walls).toEqual([])
    expect(s.openings).toEqual([])
    expect(s.items).toEqual([])
    expect(s.lighting).toBeTruthy()
    expect(s.id).toBeTruthy()
  })
})

describe('buildScene', () => {
  const rooms: RoomSpec[] = [
    { name: 'Living', category: 'living', width: 5, length: 4 },
    { name: 'Bedroom', category: 'bedroom', width: 3, length: 4 },
  ]

  it('emits one zone per room with the right rectangle and metadata', () => {
    const s = buildScene(rooms, 'Flat')
    expect(s.name).toBe('Flat')
    expect(s.zones).toHaveLength(2)
    expect(s.zones[0]).toMatchObject({ name: 'Living', category: 'living' })
    // Living room occupies x∈[0,5], y∈[0,4]; next room starts at x=5.
    expect(s.zones[0].polygon).toEqual([[0, 0], [5, 0], [5, 4], [0, 4]])
    expect(s.zones[1].polygon).toEqual([[5, 0], [8, 0], [8, 4], [5, 4]])
  })

  it('gives each room four walls, a window and a door', () => {
    const s = buildScene(rooms)
    expect(s.walls).toHaveLength(8) // 4 per room
    const windows = s.openings.filter((o) => o.type === 'window')
    const doors = s.openings.filter((o) => o.type === 'door')
    expect(windows).toHaveLength(2)
    expect(doors).toHaveLength(2)
    // Every opening references a real wall.
    const wallIds = new Set(s.walls.map((w) => w.id))
    expect(s.openings.every((o) => wallIds.has(o.wallId))).toBe(true)
  })

  it('puts the entry door on the first room and links the rest', () => {
    const s = buildScene(rooms)
    const firstDoor = s.openings.find((o) => o.type === 'door')!
    const firstSouth = s.walls.find((w) => w.semantic === 'Living_south')!
    expect(firstDoor.wallId).toBe(firstSouth.id) // entry on the south wall
    // The second room's door hangs on its (shared) west wall.
    const divider = s.walls.find((w) => w.semantic === 'divider_1')!
    expect(s.openings.some((o) => o.type === 'door' && o.wallId === divider.id)).toBe(true)
  })

  it('returns an empty scene for no rooms', () => {
    expect(buildScene([]).zones).toEqual([])
  })
})
