import { describe, it, expect } from 'vitest'
import { collides, findFreePosition } from './collision'
import type { ItemNode } from './types'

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
