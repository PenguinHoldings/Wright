import { describe, it, expect } from 'vitest'
import {
  easeInOutCubic, lerpVec3, pointInPolygon, distToPolygonEdge, insideFloorplate, frameBox,
  type Vec2, type Vec3,
} from './camera-rig'

const rect: Vec2[] = [[0, 0], [4, 0], [4, 3], [0, 3]] // 4×3 room
const lshape: Vec2[] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]

describe('easeInOutCubic', () => {
  it('pins endpoints and midpoint, stays in [0,1]', () => {
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(1)).toBe(1)
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5)
    for (let t = -0.5; t <= 1.5; t += 0.1) {
      const v = easeInOutCubic(t)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
  it('is monotonic and produces no NaN along a transition', () => {
    let prev = -1
    for (let i = 0; i <= 20; i++) {
      const v = easeInOutCubic(i / 20)
      expect(Number.isNaN(v)).toBe(false)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })
})

describe('lerpVec3', () => {
  it('interpolates each axis without teleporting past endpoints', () => {
    const a: Vec3 = [0, 0, 0], b: Vec3 = [10, -4, 2]
    expect(lerpVec3(a, b, 0)).toEqual(a)
    expect(lerpVec3(a, b, 1)).toEqual(b)
    expect(lerpVec3(a, b, 0.5)).toEqual([5, -2, 1])
  })
})

describe('pointInPolygon / floorplate clamp', () => {
  it('classifies inside vs outside a rectangle', () => {
    expect(pointInPolygon([2, 1.5], rect)).toBe(true)
    expect(pointInPolygon([5, 1.5], rect)).toBe(false)
    expect(pointInPolygon([-0.1, 1.5], rect)).toBe(false)
  })
  it('handles the L-shaped notch (outside the cut corner)', () => {
    expect(pointInPolygon([1, 1], lshape)).toBe(true)
    expect(pointInPolygon([3, 3], lshape)).toBe(false) // in the removed quadrant
  })
  it('distToPolygonEdge shrinks near a wall', () => {
    expect(distToPolygonEdge([2, 1.5], rect)).toBeCloseTo(1.5, 5)
    expect(distToPolygonEdge([0.1, 1.5], rect)).toBeCloseTo(0.1, 5)
  })
  it('insideFloorplate respects the 0.3 m inset and unions zones', () => {
    expect(insideFloorplate([2, 1.5], [rect])).toBe(true)
    expect(insideFloorplate([0.1, 1.5], [rect])).toBe(false) // < 0.3 m from wall
    expect(insideFloorplate([2, 1.5], [lshape, rect])).toBe(true) // inside at least one zone
  })
})

describe('frameBox', () => {
  it('targets the box centre and pulls back along the current azimuth (no NaN)', () => {
    const box = { min: [1, 0, 1] as Vec3, max: [3, 2, 3] as Vec3 }
    const { position, target } = frameBox(box, [10, 5, 10])
    expect(target).toEqual([2, 1, 2])
    // camera stays on the +x/+z side it came from and above the target
    expect(position[0]).toBeGreaterThan(target[0])
    expect(position[2]).toBeGreaterThan(target[2])
    expect(position[1]).toBeGreaterThan(target[1])
    for (const n of position) expect(Number.isNaN(n)).toBe(false)
  })
})
