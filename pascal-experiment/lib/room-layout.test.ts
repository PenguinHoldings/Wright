import { describe, expect, it } from 'vitest'
import { buildMeasuredRoomScene, validateRoomLayout, type RoomRect } from './room-layout'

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
})
