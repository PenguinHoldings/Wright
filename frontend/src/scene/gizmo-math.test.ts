import { describe, it, expect } from 'vitest'
import { snapToWall, detent, bearing, WALL_THICKNESS } from './gizmo-math'
import type { WallNode } from './types'

const wall = (id: string, start: [number, number], end: [number, number]): WallNode => ({
  id, type: 'wall', start, end, height: 2.6, exterior: true, material: { name: 'plaster', color: '#fff' },
})

// A simple 8×5 room (x 0..8, y 4..9).
const walls: WallNode[] = [
  wall('back', [0, 9], [8, 9]),
  wall('front', [0, 4], [8, 4]),
  wall('left', [0, 4], [0, 9]),
  wall('right', [8, 4], [8, 9]),
]
const fp = { width: 2, depth: 0.9 }

describe('snapToWall', () => {
  it('snaps flush to the nearest wall within range, facing the room', () => {
    const snap = snapToWall([4, 8.7], fp, walls) // 0.3 m off the back wall (y=9)
    expect(snap).not.toBeNull()
    expect(snap!.wallId).toBe('back')
    // back face flush: centre = wall centreline − (half-thickness + half-depth) into the room
    expect(snap!.position[0]).toBeCloseTo(4, 5)
    expect(snap!.position[1]).toBeCloseTo(9 - WALL_THICKNESS / 2 - fp.depth / 2, 5)
    expect(snap!.rotation).toBe(180) // faces −Y (into the room from the north wall)
  })

  it('returns null when no wall is within SNAP_DIST', () => {
    expect(snapToWall([4, 8.5], fp, walls)).toBeNull() // 0.5 m off — too far
  })

  it('picks the genuinely nearest wall near a corner', () => {
    const snap = snapToWall([0.25, 8.8], fp, walls) // closer to left (0.25) than back (0.2)… back wins
    expect(snap).not.toBeNull()
    expect(snap!.wallId).toBe('back')
  })

  it('clamps the item along the wall so its width stays in the run', () => {
    // x=7.5 is 0.5 m from the right wall (out of snap range) but only 0.25 m from the back wall.
    const snap = snapToWall([7.5, 8.75], fp, walls)
    expect(snap!.wallId).toBe('back')
    // half-width (1) + half-thickness (0.06) from the corner → x ≤ 8 − 1.06
    expect(snap!.position[0]).toBeLessThanOrEqual(8 - 1.06 + 1e-6)
  })

  it('returns null when the nearest wall is too short for the item', () => {
    const stub = [wall('stub', [3, 9], [4, 9])] // 1 m wall, item is 2 m wide
    expect(snapToWall([3.5, 8.8], fp, stub)).toBeNull()
  })
})

describe('detent', () => {
  it('rounds to the nearest 15°', () => {
    expect(detent(7)).toBe(0)
    expect(detent(8)).toBe(15)
    expect(detent(100)).toBe(105)
    expect(detent(-15)).toBe(345)
    expect(detent(360)).toBe(0)
  })
})

describe('bearing', () => {
  it('is 0 toward +Y and 90 toward +X', () => {
    expect(bearing([0, 0], [0, 1])).toBeCloseTo(0, 5)
    expect(bearing([0, 0], [1, 0])).toBeCloseTo(90, 5)
  })
})
