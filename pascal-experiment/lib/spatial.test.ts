import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { buildWaypoints, resolveAt, resolveRegion, resolveWall } from './spatial'

describe('experiment spatial vocabulary', () => {
  const waypoints = buildWaypoints(DEFAULT_SCENE)

  it('exposes semantic rooms and wall names to the resolver', () => {
    expect(resolveRegion(waypoints, 'living')).toBe('zone_living')
    expect(resolveWall(waypoints, { name: 'window wall' })).toBe('wall_north')
    expect(waypoints.surfaces['wall:window_wall']?.adjacentContent).toContain('window')
  })

  it('turns semantic targets into bounded placement poses', () => {
    const centered = resolveAt(waypoints, { width: 2, depth: 0.9 }, 'region:living')
    expect('pose' in centered && centered.pose.position).toEqual([2.6, 3])

    const against = resolveAt(waypoints, { width: 2, depth: 0.9 }, { ref: 'wall:window_wall', align: 'center' })
    expect('pose' in against).toBe(true)
    if ('pose' in against) {
      expect(against.pose.position[1]).toBeLessThan(6)
      expect(against.pose.rotation).toBeCloseTo(180)
    }
  })
})
