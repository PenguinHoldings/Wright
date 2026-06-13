import { describe, it, expect } from 'vitest'
import { buildWaypoints } from './waypoints'
import { TEMPLATE_SCENE } from './template'
import type { Scene } from './types'

const clone = (s: Scene): Scene => JSON.parse(JSON.stringify(s))

describe('buildWaypoints — content-aware surfaces', () => {
  it('is deterministic across builds', () => {
    const sig = (s: Scene) => {
      const r = buildWaypoints(s)
      return JSON.stringify(
        Object.fromEntries(Object.entries(r.surfaces).map(([k, v]) => [k, [v.wallId, v.description]])),
      )
    }
    expect(sig(TEMPLATE_SCENE)).toBe(sig(clone(TEMPLATE_SCENE)))
  })

  it('derives wall:window_wall on the most-windowed wall', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    // wall_top_lv holds win_lv1 + win_lv2 (two windows) — the dominant window wall.
    expect(reg.surfaces['wall:window_wall']?.wallId).toBe('wall_top_lv')
    expect(reg.surfaces['wall:window_wall']?.description).toMatch(/2 windows/)
  })

  it('records adjacentContent and width on every surface', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    const back = reg.surfaces['wall:back']
    expect(back?.adjacentContent).toContain('window')
    expect(back?.description).toMatch(/\d+\.\d m wide/)
  })

  it('keeps surface count within the prompt budget', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    expect(Object.keys(reg.surfaces).length).toBeLessThanOrEqual(24)
  })

  it('names a wall by the furniture against it (hearth_wall)', () => {
    // Drop a fireplace flush against the back wall (y=9 line, within its span).
    const scene = clone(TEMPLATE_SCENE)
    scene.items.push({
      id: 'item_fp', type: 'item', assetKey: 'fireplace.cast_iron',
      position: [4, 8.7], rotation: 180,
      dimensions: { width: 1.2, depth: 0.3, height: 1.1 }, placedBy: 'user',
    })
    const reg = buildWaypoints(scene)
    expect(reg.surfaces['wall:hearth_wall']?.wallId).toBe('wall_top_lv')
    expect(reg.surfaces['wall:hearth_wall']?.adjacentContent).toContain('fireplace')
  })
})

describe('buildWaypoints — focal points & derived anchors', () => {
  it('derives one focal point per window plus facing anchors', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    // Template has 5 windows.
    const windowFocals = Object.keys(reg.focalPoints).filter((k) => k.startsWith('focal_point:window_'))
    expect(windowFocals.length).toBe(5)
    // Back-compat: the window-facing anchor name is preserved.
    expect(reg.anchors['anchor:facing_window_1']).toBeTruthy()
  })

  it('derives a hearth focal point with facing + flanking anchors', () => {
    const scene = clone(TEMPLATE_SCENE)
    scene.items.push({
      id: 'item_fp', type: 'item', assetKey: 'fireplace.cast_iron',
      position: [4, 8.7], rotation: 180,
      dimensions: { width: 1.2, depth: 0.3, height: 1.1 }, placedBy: 'user',
    })
    const reg = buildWaypoints(scene)
    expect(reg.focalPoints['focal_point:hearth']?.wallId).toBe('wall_top_lv')
    expect(reg.anchors['anchor:facing_hearth']).toBeTruthy()
    expect(reg.anchors['anchor:flank_hearth_left']).toBeTruthy()
    expect(reg.anchors['anchor:flank_hearth_right']).toBeTruthy()
    // Flanking anchors sit either side of the hearth and inside the room (y < 9).
    const l = reg.anchors['anchor:flank_hearth_left']!.position
    const r = reg.anchors['anchor:flank_hearth_right']!.position
    expect(l[1]).toBeLessThan(9)
    expect(r[1]).toBeLessThan(9)
    expect(Math.abs(l[0] - r[0])).toBeGreaterThan(1) // separated along the wall
  })

  it('a free-standing hearth (not on a wall) gets facing but no flanking anchors', () => {
    const scene = clone(TEMPLATE_SCENE)
    scene.items.push({
      id: 'item_fp', type: 'item', assetKey: 'fireplace.island',
      position: [4, 6], rotation: 0, // middle of the living room, no wall within 0.75m
      dimensions: { width: 0.8, depth: 0.8, height: 1.1 }, placedBy: 'user',
    })
    const reg = buildWaypoints(scene)
    expect(reg.focalPoints['focal_point:hearth']?.wallId).toBeUndefined()
    expect(reg.anchors['anchor:facing_hearth']).toBeTruthy()
    expect(reg.anchors['anchor:flank_hearth_left']).toBeUndefined()
  })
})
