import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { roomReadiness } from './wright-scene'

describe('room programme readiness', () => {
  it('requires a complete living-room role set from actual placed categories', () => {
    const scene = structuredClone(DEFAULT_SCENE)
    scene.items = [
      ['sofa', [0.7, 3]], ['armchair', [3.4, 3]], ['table', [2, 3]],
      ['rug', [2, 3]], ['console', [4.8, 3]], ['floor_lamps', [0.4, 5.5]],
    ].map(([category, position], index) => ({
      id: `item_${index}`, type: 'item' as const, assetKey: `${category}.test`, position: position as [number, number],
      rotation: 0, elevation: 0, dimensions: { width: 1, depth: 1, height: 1 }, placedBy: 'wright_ai' as const,
    }))
    const living = roomReadiness(scene).find((room) => room.category === 'living')!
    expect(living.complete).toBe(true)
    expect(living.missing).toEqual([])
    scene.items = scene.items.filter((item) => !item.assetKey.startsWith('floor_lamps.'))
    expect(roomReadiness(scene).find((room) => room.category === 'living')?.missing).toEqual(['room lighting'])
  })
})
