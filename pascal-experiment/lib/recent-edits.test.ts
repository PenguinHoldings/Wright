import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { diffManualEdits } from './recent-edits'

describe('manual Pascal edit context', () => {
  it('reports a manual transform and finish change in resolver vocabulary', () => {
    const before = structuredClone(DEFAULT_SCENE)
    before.items = [{
      id: 'sofa_1', type: 'item', assetKey: 'sofa.test', position: [2, 2], rotation: 0,
      elevation: 0, dimensions: { width: 2, depth: 0.9, height: 0.8 }, placedBy: 'user',
    }]
    const after = structuredClone(before)
    after.items[0]!.position = [3.25, 1.5]
    after.items[0]!.rotation = 90
    after.items[0]!.retained = true
    after.zones[0]!.floorMaterial = { name: 'warm oak', color: '#8f6a45' }

    expect(diffManualEdits(before, after)).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'move_object', itemId: 'sofa_1', actor: 'user' }),
      expect.objectContaining({ kind: 'rotate_object', itemId: 'sofa_1', actor: 'user' }),
      expect.objectContaining({ kind: 'set_item_retained', itemId: 'sofa_1', retained: true, actor: 'user' }),
      expect.objectContaining({ kind: 'floor_material', material: 'warm oak', actor: 'user' }),
    ]))
  })

  it('reports manually authored rooms and standalone building surfaces', () => {
    const before = structuredClone(DEFAULT_SCENE)
    const after = structuredClone(before)
    after.zones.push({
      id: 'zone_studio', type: 'zone', name: 'Studio', category: 'office',
      polygon: [[20, 0], [24, 0], [24, 3], [20, 3]],
      floorMaterial: { name: 'cork', color: '#a77d52' },
    })
    after.slabs = [{
      id: 'slab_balcony', type: 'slab', name: 'Balcony platform',
      polygon: [[25, 0], [27, 0], [27, 2], [25, 2]], elevation: 0.15, thickness: 0.2,
      material: { name: 'sandstone', color: '#c7b28d' },
    }]

    expect(diffManualEdits(before, after)).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'geometry', target: 'zone_studio', change: expect.stringContaining('room added'), actor: 'user' }),
      expect.objectContaining({ kind: 'geometry', target: 'slab_balcony', change: expect.stringContaining('slab added'), actor: 'user' }),
    ]))
  })
})
