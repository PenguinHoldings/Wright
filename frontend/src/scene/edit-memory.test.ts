import { describe, it, expect, beforeEach } from 'vitest'
import { useEditMemory } from './edit-memory'
import { dispatch } from './mutators'
import { useScene } from './store'
import type { Scene } from './types'

const scene = (): Scene => ({
  id: 's', name: 'T', lighting: 'soft_diffuse',
  walls: [
    { id: 'w1', type: 'wall', semantic: 'back_wall', start: [0, 0], end: [5, 0], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#eee' } },
  ],
  zones: [
    { id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [5, 0], [5, 4], [0, 4]], floorMaterial: { name: 'oak', color: '#c8a87c' } },
  ],
  openings: [], items: [], annotations: [],
} as unknown as Scene)

beforeEach(() => {
  useScene.setState({ scene: scene() })
  useEditMemory.getState().clear()
})

describe('edit memory attribution', () => {
  it('defaults to the agent when no actor is given', () => {
    dispatch([{ name: 'set_lighting', arguments: { preset: 'evening' } }])
    const [e] = useEditMemory.getState().recent()
    expect(e.actor).toBe('agent')
  })

  it('attributes a dispatch to the user when told to', () => {
    // This is the canvas-gizmo path: the user's direct manipulation goes through the very
    // same mutators as a model tool call, so only the actor tells them apart.
    dispatch([{ name: 'set_lighting', arguments: { preset: 'evening' } }], undefined, 'user')
    const [e] = useEditMemory.getState().recent()
    expect(e.actor).toBe('user')
  })

  it('keeps both actors in one ordered log', () => {
    dispatch([{ name: 'set_lighting', arguments: { preset: 'evening' } }])
    dispatch([{ name: 'set_lighting_intensity', arguments: { level: 0.8 } }], undefined, 'user')
    const log = useEditMemory.getState().recent()
    expect(log.map((e) => e.actor)).toEqual(['agent', 'user'])
  })

  it('records a timestamp on every entry', () => {
    dispatch([{ name: 'set_lighting', arguments: { preset: 'evening' } }])
    expect(useEditMemory.getState().recent()[0].at).toBeGreaterThan(0)
  })
})
