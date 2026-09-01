import { describe, expect, it } from 'vitest'
import { buildMeasuredRoomScene, reconcileMeasuredRoomScene, roomsFromScene, validateRoomLayout, type RoomRect } from './room-layout'

const living: RoomRect = { name: 'Living room', category: 'living', x: 0, y: 0, width: 5, depth: 4 }

describe('measured room layout', () => {
  it('builds a real room with an entry, window, floor and ceiling intent', () => {
    const scene = buildMeasuredRoomScene([living], { id: 'home', name: 'My home' })
    expect(scene.zones).toHaveLength(1)
    expect(scene.walls).toHaveLength(4)
    expect(scene.openings.filter((opening) => opening.type === 'door')).toHaveLength(1)
    expect(scene.openings.filter((opening) => opening.type === 'window')).toHaveLength(1)
    expect(scene.zones[0]?.floorMaterial.name).toContain('oak')
    expect(scene.zones[0]?.ceiling?.name).toContain('plaster')
  })

  it('splits a partial shared edge into unique physical walls and adds one connecting door', () => {
    const rooms = [living, { name: 'Kitchen', category: 'kitchen', x: 5, y: 0, width: 3, depth: 3 }]
    const scene = buildMeasuredRoomScene(rooms, { id: 'home', name: 'My home' })
    const wallKeys = scene.walls.map((wall) => JSON.stringify([wall.start, wall.end]))
    expect(new Set(wallKeys).size).toBe(wallKeys.length)
    expect(scene.walls.filter((wall) => !wall.exterior)).toHaveLength(1)
    expect(scene.openings.filter((opening) => opening.type === 'door')).toHaveLength(2)
  })

  it('blocks overlapping and detached plans before they replace the project', () => {
    expect(validateRoomLayout([living, { ...living, name: 'Kitchen', x: 4 }]).map((issue) => issue.code)).toContain('overlap')
    expect(validateRoomLayout([living, { ...living, name: 'Bedroom', x: 8 }]).map((issue) => issue.code)).toContain('detached')
  })

  it('extracts an existing rectangular shell for measured editing', () => {
    const scene = buildMeasuredRoomScene([living], { id: 'home', name: 'My home' })
    expect(roomsFromScene(scene)).toEqual({ rooms: [{ ...living, sourceZoneId: scene.zones[0]!.id }], issues: [] })
  })

  it('preserves exact products, keep decisions, finishes, openings and annotations when a room grows', () => {
    const scene = buildMeasuredRoomScene([living], { id: 'home', name: 'My home' })
    scene.zones[0]!.floorMaterial = { name: 'Galala limestone', color: '#c9bea8' }
    scene.walls[0]!.material = { name: 'muted sage paint', color: '#aeb3a0' }
    scene.items = [{ id: 'item_sofa', type: 'item', assetKey: 'ikea.rocksjon', position: [2, 2], rotation: 0, dimensions: { width: 2, depth: 0.9, height: 0.8 }, retained: true, product: { title: 'ROCKSJÖN sofa', price_egp: 12995, url: 'https://example.com', retailer: 'IKEA' } }]
    scene.annotations = [{ id: 'note_1', type: 'annotation', kind: 'add_outlet', position: [1, 0], wallId: scene.walls[0]!.id, note: 'Outlet behind sofa' }]
    const rooms = roomsFromScene(scene).rooms.map((room) => ({ ...room, width: 6 }))
    const result = reconcileMeasuredRoomScene(rooms, scene)
    expect(result.issues).toEqual([])
    expect(result.scene?.items[0]).toEqual(scene.items[0])
    expect(result.scene?.zones[0]?.id).toBe(scene.zones[0]?.id)
    expect(result.scene?.zones[0]?.floorMaterial.name).toBe('Galala limestone')
    expect(result.scene?.walls.find((wall) => wall.id === scene.walls[0]?.id)?.material.name).toBe('muted sage paint')
    expect(result.scene?.openings.map((opening) => opening.id)).toEqual(scene.openings.map((opening) => opening.id))
    expect(result.scene?.annotations?.[0]?.wallId).toBe(scene.annotations[0]?.wallId)
  })

  it('stops a boundary edit that would strand a kept product', () => {
    const scene = buildMeasuredRoomScene([living], { id: 'home', name: 'My home' })
    scene.items = [{ id: 'item_sofa', type: 'item', assetKey: 'ikea.rocksjon', position: [4, 2], rotation: 0, dimensions: { width: 2, depth: 0.9, height: 0.8 }, retained: true }]
    const rooms = roomsFromScene(scene).rooms.map((room) => ({ ...room, width: 3 }))
    const result = reconcileMeasuredRoomScene(rooms, scene)
    expect(result.scene).toBeNull()
    expect(result.issues[0]?.code).toBe('item_outside')
    expect(result.issues[0]?.message).toContain('marked Keep')
  })

  it('stops a boundary edit when an existing opening no longer fits', () => {
    const scene = buildMeasuredRoomScene([living], { id: 'home', name: 'My home' })
    const rooms = roomsFromScene(scene).rooms.map((room) => ({ ...room, width: 1.5 }))
    const result = reconcileMeasuredRoomScene(rooms, scene)
    expect(result.scene).toBeNull()
    expect(result.issues.some((issue) => issue.code === 'opening_invalid')).toBe(true)
  })

  it('keeps an opening by physical position when an older Wright wall is split by rooms', () => {
    const rooms: RoomRect[] = [
      { name: 'Living room', category: 'living', x: 0, y: 0, width: 5.2, depth: 6 },
      { name: 'Kitchen', category: 'kitchen', x: 5.2, y: 0, width: 2.8, depth: 6 },
    ]
    const scene = buildMeasuredRoomScene(rooms, { id: 'home', name: 'My home' })
    const south = scene.walls.filter((wall) => wall.start[1] === 0 && wall.end[1] === 0)
    scene.walls = [...scene.walls.filter((wall) => !south.includes(wall)), { ...south[0]!, id: 'entry_wall', end: [8, 0], semantic: 'entry_wall', material: { name: 'muted sage paint', color: '#aeb3a0' } }]
    scene.openings = [{ id: 'entry_door', type: 'door', wallId: 'entry_wall', width: 0.95, height: 2.15, position: 0.16 }]
    const edited = roomsFromScene(scene).rooms.map((room) => room.name === 'Living room' ? { ...room, depth: 5.5 } : room)
    const result = reconcileMeasuredRoomScene(edited, scene)
    expect(result.issues).toEqual([])
    expect(result.scene?.openings[0]).toMatchObject({ id: 'entry_door', type: 'door' })
    expect(result.scene?.walls.find((wall) => wall.id === result.scene?.openings[0]?.wallId)?.start[1]).toBe(0)
    expect(result.scene?.walls.filter((wall) => wall.start[1] === 0 && wall.end[1] === 0).every((wall) => wall.material.name === 'muted sage paint')).toBe(true)
  })

  it('refuses to simplify a freeform professional zone', () => {
    const scene = buildMeasuredRoomScene([living], { id: 'home', name: 'My home' })
    scene.zones[0]!.polygon = [[0, 0], [5, 0], [5, 2], [3, 2], [3, 4], [0, 4]]
    expect(roomsFromScene(scene).issues[0]?.code).toBe('unsupported_zone')
  })
})
