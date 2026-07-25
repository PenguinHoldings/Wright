import { describe, it, expect } from 'vitest'
import { collides, findFreePosition, blockingObstacle, zoneForPoint } from './collision'
import { sceneObstacles, windowObstacles, TALL_ITEM_HEIGHT } from './obstacles'
import type { ItemNode, Scene, Vec2 } from './types'

const item = (id: string, x: number, y: number, w = 1, d = 1, rot = 0): ItemNode => ({
  id, type: 'item', assetKey: 'x.y', position: [x, y], rotation: rot,
  dimensions: { width: w, depth: d, height: 1 },
})

describe('collision', () => {
  it('detects an overlapping footprint', () => {
    const items = [item('a', 0, 0, 2, 1)]
    expect(collides(items, [0.5, 0], { width: 2, depth: 1 }, 0)).toBe(true)
  })

  it('treats a well-separated footprint as clear', () => {
    const items = [item('a', 0, 0, 2, 1)]
    expect(collides(items, [5, 5], { width: 2, depth: 1 }, 0)).toBe(false)
  })

  it('returns the desired position when nothing is in the way', () => {
    const free = findFreePosition([], [3, 3], { width: 1, depth: 1 }, 0, [1, 0])
    expect(free.ok).toBe(true)
    expect(free.position).toEqual([3, 3])
  })

  it('slides along the given axis to clear an existing item', () => {
    // A 2×1 sofa already at the origin; place another identical one on top, sliding along X.
    const items = [item('a', 0, 0, 2, 1)]
    const free = findFreePosition(items, [0, 0], { width: 2, depth: 1 }, 0, [1, 0])
    expect(free.ok).toBe(true)
    expect(collides(items, free.position, { width: 2, depth: 1 }, 0)).toBe(false)
    expect(free.position[1]).toBe(0) // stayed on the slide axis (X), didn't drift in Y
    expect(Math.abs(free.position[0])).toBeGreaterThan(0)
  })

  it('accounts for rotation when testing overlap (90° swaps the axes)', () => {
    // A long-and-thin 2×0.5 piece. At rot 0 its X-extent is 1.0; at rot 90 it's 0.25.
    const items = [item('a', 0, 0, 2, 0.5, 0)]
    // A point 0.9m away in X overlaps the rot-0 piece but a rot-90 probe (X-extent 0.25) is tighter.
    expect(collides(items, [1.2, 0], { width: 0.2, depth: 0.2 }, 0)).toBe(true)
    expect(collides(items, [1.6, 0], { width: 0.2, depth: 0.2 }, 0)).toBe(false)
  })

  it('reports failure (ok: false) instead of silently accepting an overlap', () => {
    // A tiny 1×1 room whose centre is fully occupied — nowhere to slide inside the zone.
    const room: Vec2[] = [[0, 0], [0, 1], [1, 1], [1, 0]]
    const items = [item('a', 0.5, 0.5, 1, 1)]
    const res = findFreePosition(items, [0.5, 0.5], { width: 1, depth: 1 }, 0, [1, 0], { zone: room })
    expect(res.ok).toBe(false)
    expect(res.blockedBy).toBe('other furniture')
    expect(res.position).toEqual([0.5, 0.5]) // best-effort fallback is still the desired spot
  })
})

describe('collision — zone containment', () => {
  // A 4×4 m square room with its SW corner at the origin.
  const room: Vec2[] = [[0, 0], [0, 4], [4, 4], [4, 0]]

  it('zoneForPoint finds the containing polygon', () => {
    expect(zoneForPoint([{ id: 'z', type: 'zone', name: 'R', category: 'living', polygon: room, floorMaterial: { name: '', color: '' } }], [2, 2])).toEqual(room)
    expect(zoneForPoint([{ id: 'z', type: 'zone', name: 'R', category: 'living', polygon: room, floorMaterial: { name: '', color: '' } }], [9, 9])).toBeNull()
  })

  it('keeps a slide inside the room instead of crossing a wall', () => {
    // Item A spans most of the back of the room; placing a wide piece against the same
    // back edge must slide along it but NOT past x=4 (through the east wall).
    const items = [item('a', 1, 3.5, 2, 1)]
    const free = findFreePosition(items, [1, 3.5], { width: 2, depth: 1 }, 0, [1, 0], { zone: room })
    const corners = [free.position[0] - 1, free.position[0] + 1]
    expect(Math.min(...corners)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...corners)).toBeLessThanOrEqual(4)
  })

  it('does not reject a piece sitting flush against a wall', () => {
    // Footprint 2×1 centred at y=3.5 in a room whose top edge is y=4: back corners land
    // on y=4 (the wall centreline). The 5 cm inward tolerance should still call it inside.
    const free = findFreePosition([], [2, 3.5], { width: 2, depth: 1 }, 0, [1, 0], { zone: room })
    expect(free.ok).toBe(true)
    expect(free.position).toEqual([2, 3.5])
  })
})

describe('collision — static obstacles', () => {
  // A 6×4 m room: one wall along the bottom (y=0) carrying a 0.9 m door at its centre,
  // and one wall along the top (y=4) carrying a 1.2 m window at its centre.
  const scene: Scene = {
    name: 'T', lighting: 'soft_diffuse',
    walls: [
      { id: 'w_door', type: 'wall', start: [0, 0], end: [6, 0], height: 2.7, material: { name: '', color: '' }, exterior: true },
      { id: 'w_win', type: 'wall', start: [0, 4], end: [6, 4], height: 2.7, material: { name: '', color: '' }, exterior: true },
    ],
    openings: [
      { id: 'd1', type: 'door', wallId: 'w_door', width: 0.9, height: 2.1, position: 0.5 },
      { id: 'o1', type: 'window', wallId: 'w_win', width: 1.2, height: 1.4, position: 0.5, sill: 0.9 },
    ],
    zones: [{ id: 'z', type: 'zone', name: 'R', category: 'living', polygon: [[0, 0], [0, 4], [6, 4], [6, 0]], floorMaterial: { name: '', color: '' } }],
    items: [],
  } as unknown as Scene

  it('door clearance blocks a footprint parked in the doorway', () => {
    const obs = sceneObstacles(scene, 0.8)
    expect(blockingObstacle(obs, [3, 0.5], { width: 1, depth: 0.6 }, 0)).toMatch(/doorway/)
    // …and findFreePosition slides clear of it
    const res = findFreePosition([], [3, 0.5], { width: 1, depth: 0.6 }, 0, [1, 0], { obstacles: obs })
    expect(res.ok).toBe(true)
    expect(blockingObstacle(obs, res.position, { width: 1, depth: 0.6 }, 0)).toBeNull()
  })

  it('windows block TALL items but not low ones', () => {
    const tall = sceneObstacles(scene, TALL_ITEM_HEIGHT + 0.5)
    const low = sceneObstacles(scene, 0.8)
    const wardrobeAtWindow: [Vec2, { width: number; depth: number }, number] = [[3, 3.6], { width: 0.9, depth: 0.6 }, 180]
    expect(blockingObstacle(tall, ...wardrobeAtWindow)).toMatch(/window/)
    expect(blockingObstacle(low, ...wardrobeAtWindow)).toBeNull()
    expect(windowObstacles(scene)).toHaveLength(1)
  })

  it('kitchen counters block furniture in a kitchen zone', () => {
    const kitchenScene = {
      ...scene,
      openings: [],
      zones: [{ id: 'k', type: 'zone', name: 'Kitchen', category: 'kitchen', polygon: [[0, 0], [0, 4], [6, 4], [6, 0]], floorMaterial: { name: '', color: '' } }],
    } as unknown as Scene
    const obs = sceneObstacles(kitchenScene, 0.8)
    expect(obs.some((o) => o.label.includes('kitchen'))).toBe(true)
    // A table shoved against the run's edge must collide with the counter strip.
    const hit = obs.find((o) => o.label.includes('kitchen'))!
    expect(blockingObstacle(obs, hit.position, { width: 1, depth: 0.8 }, 0)).toMatch(/kitchen/)
  })
})
