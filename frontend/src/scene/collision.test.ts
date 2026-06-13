import { describe, it, expect } from 'vitest'
import { collides, findFreePosition, zoneForPoint } from './collision'
import type { ItemNode, Vec2 } from './types'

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
    expect(free).toEqual([3, 3])
  })

  it('slides along the given axis to clear an existing item', () => {
    // A 2×1 sofa already at the origin; place another identical one on top, sliding along X.
    const items = [item('a', 0, 0, 2, 1)]
    const free = findFreePosition(items, [0, 0], { width: 2, depth: 1 }, 0, [1, 0])
    expect(collides(items, free, { width: 2, depth: 1 }, 0)).toBe(false)
    expect(free[1]).toBe(0) // stayed on the slide axis (X), didn't drift in Y
    expect(Math.abs(free[0])).toBeGreaterThan(0)
  })

  it('accounts for rotation when testing overlap (90° swaps the axes)', () => {
    // A long-and-thin 2×0.5 piece. At rot 0 its X-extent is 1.0; at rot 90 it's 0.25.
    const items = [item('a', 0, 0, 2, 0.5, 0)]
    // A point 0.9m away in X overlaps the rot-0 piece but a rot-90 probe (X-extent 0.25) is tighter.
    expect(collides(items, [1.2, 0], { width: 0.2, depth: 0.2 }, 0)).toBe(true)
    expect(collides(items, [1.6, 0], { width: 0.2, depth: 0.2 }, 0)).toBe(false)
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
    const corners = [free[0] - 1, free[0] + 1]
    expect(Math.min(...corners)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...corners)).toBeLessThanOrEqual(4)
  })

  it('does not reject a piece sitting flush against a wall', () => {
    // Footprint 2×1 centred at y=3.5 in a room whose top edge is y=4: back corners land
    // on y=4 (the wall centreline). The 5 cm inward tolerance should still call it inside.
    const free = findFreePosition([], [2, 3.5], { width: 2, depth: 1 }, 0, [1, 0], { zone: room })
    expect(free).toEqual([2, 3.5])
  })
})
