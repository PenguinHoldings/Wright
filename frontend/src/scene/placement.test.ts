import { describe, it, expect } from 'vitest'
import { resolveAt, type AtResult } from './placement'
import { buildWaypoints } from './waypoints'
import { TEMPLATE_SCENE } from './template'
import type { Scene } from './types'

const clone = (s: Scene): Scene => JSON.parse(JSON.stringify(s))
const fp = { width: 1, depth: 0.5 }

/** Assert success and return the label; fails loudly with the error otherwise. */
const label = (r: AtResult): string => {
  if ('error' in r) throw new Error(`expected a pose, got error: ${r.error}`)
  return r.label
}

describe('resolveAt', () => {
  it('resolves a bare wall ref to an against-the-wall pose', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    expect(label(resolveAt(reg, fp, 'wall:window_wall'))).toContain('wall:window_wall')
  })

  it('resolves a relational wall', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    expect(label(resolveAt(reg, fp, { ref: 'wall:back', relation: 'opposite' }))).toContain('opposite')
  })

  it('resolves a focal point to its facing anchor', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    expect(label(resolveAt(reg, fp, 'focal_point:window_1'))).toBe('anchor:facing_window_1')
  })

  it('flanks a focal point with left_of/right_of', () => {
    const scene = clone(TEMPLATE_SCENE)
    scene.items.push({
      id: 'item_fp', type: 'item', assetKey: 'fireplace.cast_iron',
      position: [4, 8.7], rotation: 180, dimensions: { width: 1.2, depth: 0.3, height: 1.1 },
    })
    const reg = buildWaypoints(scene)
    expect(label(resolveAt(reg, fp, { ref: 'focal_point:hearth', relation: 'left_of' }))).toBe('anchor:flank_hearth_left')
    expect(label(resolveAt(reg, fp, { ref: 'focal_point:hearth', relation: 'right_of' }))).toBe('anchor:flank_hearth_right')
  })

  it('resolves a region ref to its centre', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    expect(label(resolveAt(reg, fp, 'region:living_room'))).toContain('centre')
  })

  it('returns a model-readable error for an unknown ref', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    expect(resolveAt(reg, fp, 'wall:does_not_exist')).toHaveProperty('error')
    expect(resolveAt(reg, fp, 'gibberish')).toHaveProperty('error')
  })

  it('rejects an asset too wide for the wall with a specific, recoverable message', () => {
    const reg = buildWaypoints(TEMPLATE_SCENE)
    // wall:hallway_south_wall is the [6,0]→[8,0] run (~2 m, ~1.9 m usable). A 2.4 m sofa
    // can't fit — the error must say so (not just "couldn't place") so the model can retry
    // on a wider wall. Asset width is invisible to the model, so this is a real loop trigger.
    const r = resolveAt(reg, { width: 2.4, depth: 0.9 }, 'wall:hallway_south_wall')
    expect('error' in r).toBe(true)
    if ('error' in r) {
      expect(r.error).toMatch(/won't fit|wide/)
      expect(r.error).toMatch(/wider wall|free-standing/)
    }
  })
})
