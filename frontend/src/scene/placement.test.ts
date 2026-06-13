import { describe, it, expect } from 'vitest'
import { resolveAt } from './placement'
import { buildWaypoints } from './waypoints'
import { TEMPLATE_SCENE } from './template'
import type { Scene } from './types'

const clone = (s: Scene): Scene => JSON.parse(JSON.stringify(s))
const fp = { width: 1, depth: 0.5 }

describe('resolveAt', () => {
  it('resolves a bare wall ref to an against-the-wall pose', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    const r = resolveAt(reg, fp, 'wall:window_wall')
    expect(r).not.toBeNull()
    expect(r!.label).toContain('wall:window_wall')
  })

  it('resolves a relational wall', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    const r = resolveAt(reg, fp, { ref: 'wall:back', relation: 'opposite' })
    expect(r).not.toBeNull()
    expect(r!.label).toContain('opposite')
  })

  it('resolves a focal point to its facing anchor', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    const r = resolveAt(reg, fp, 'focal_point:window_1')
    expect(r!.label).toBe('anchor:facing_window_1')
  })

  it('flanks a focal point with left_of/right_of', () => {
    const scene = clone(TEMPLATE_SCENE)
    scene.items.push({
      id: 'item_fp', type: 'item', assetKey: 'fireplace.cast_iron',
      position: [4, 8.7], rotation: 180, dimensions: { width: 1.2, depth: 0.3, height: 1.1 },
    })
    const reg = buildWaypoints(scene)
    expect(resolveAt(reg, fp, { ref: 'focal_point:hearth', relation: 'left_of' })!.label).toBe('anchor:flank_hearth_left')
    expect(resolveAt(reg, fp, { ref: 'focal_point:hearth', relation: 'right_of' })!.label).toBe('anchor:flank_hearth_right')
  })

  it('resolves a region ref to its centre', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    const r = resolveAt(reg, fp, 'region:living_room')
    expect(r).not.toBeNull()
    expect(r!.label).toContain('centre')
  })

  it('returns null for an unknown ref', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    expect(resolveAt(reg, fp, 'wall:does_not_exist')).toBeNull()
    expect(resolveAt(reg, fp, 'gibberish')).toBeNull()
  })
})
