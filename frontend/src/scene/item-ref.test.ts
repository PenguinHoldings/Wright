import { describe, it, expect } from 'vitest'
import { resolveItemRef, type RefContext } from './item-ref'
import type { ItemNode, Scene, Vec2 } from './types'
import type { WaypointRegistry } from './waypoints'

const item = (id: string, assetKey: string, position: Vec2 = [0, 0]): ItemNode => ({
  id, type: 'item', assetKey, position, rotation: 0,
  dimensions: { width: 1, depth: 1, height: 1 },
})

const items = [
  item('item_1', 'sofa.leather_classic'),
  item('item_2', 'chair.white_classic_armchair'),
  item('item_3', 'chair.leather_lounge'),
  item('item_4', 'lamp.floor_black_minimal'),
]

describe('resolveItemRef', () => {
  it('resolves an exact id', () => {
    expect(resolveItemRef(items, 'item_2')?.id).toBe('item_2')
  })

  it('resolves a category to the most recently added of that category', () => {
    // Two chairs; "chair" → the later one (item_3).
    expect(resolveItemRef(items, 'chair')?.id).toBe('item_3')
  })

  it('resolves "it"/"that"/"the last one" to the most recent placement', () => {
    expect(resolveItemRef(items, 'it')?.id).toBe('item_4')
    expect(resolveItemRef(items, 'that')?.id).toBe('item_4')
    expect(resolveItemRef(items, 'the last one')?.id).toBe('item_4')
  })

  it('matches a loose asset-key substring', () => {
    expect(resolveItemRef(items, 'leather_lounge')?.id).toBe('item_3')
  })

  it('honors a colour/material qualifier within a category', () => {
    const twoSofas = [
      item('s_leather', 'sofa.leather_classic'),
      item('s_white', 'sofa.white_linen'),
    ]
    // The bug this fixes: "the white sofa" must NOT fall back to most-recent-of-category.
    expect(resolveItemRef(twoSofas, 'the white sofa')?.id).toBe('s_white')
    expect(resolveItemRef(twoSofas, 'the leather sofa')?.id).toBe('s_leather')
    expect(resolveItemRef(twoSofas, 'white sofa')?.id).toBe('s_white')
    expect(resolveItemRef(twoSofas, 'linen sofa')?.id).toBe('s_white')
  })

  it('disambiguates two chairs by qualifier rather than recency', () => {
    expect(resolveItemRef(items, 'the white chair')?.id).toBe('item_2')
    expect(resolveItemRef(items, 'the leather chair')?.id).toBe('item_3')
  })

  it('returns null when a qualifier matches nothing among several candidates', () => {
    const twoSofas = [
      item('s_leather', 'sofa.leather_classic'),
      item('s_blue', 'sofa.blue_velvet'),
    ]
    // No white sofa exists and there are several — refuse to guess wrong.
    expect(resolveItemRef(twoSofas, 'the white sofa')).toBeNull()
  })

  it('still acts on the sole item of a category even if the qualifier is off', () => {
    const oneSofa = [item('s_leather', 'sofa.leather_classic')]
    expect(resolveItemRef(oneSofa, 'the white sofa')?.id).toBe('s_leather')
  })

  it('returns null for no match and empty input', () => {
    expect(resolveItemRef(items, 'bathtub')).toBeNull()
    expect(resolveItemRef(items, '')).toBeNull()
    expect(resolveItemRef([], 'sofa')).toBeNull()
  })
})

describe('resolveItemRef — context-aware (A3)', () => {
  // A two-room scene: living room on the left (x<5), kitchen on the right (x>=5).
  const scene = {
    zones: [
      { id: 'z_living', type: 'zone', name: 'Living Room', category: 'living', floorMaterial: { name: 'oak', color: '#000' },
        polygon: [[0, 0], [5, 0], [5, 5], [0, 5]] as Vec2[] },
      { id: 'z_kitchen', type: 'zone', name: 'Kitchen', category: 'kitchen', floorMaterial: { name: 'tile', color: '#000' },
        polygon: [[5, 0], [10, 0], [10, 5], [5, 5]] as Vec2[] },
    ],
  } as unknown as Scene

  const registry = {
    surfaces: {}, regions: {}, anchors: {}, views: {},
    focalPoints: {
      'focal_point:hearth': { position: [1, 4] as Vec2, description: 'the hearth', source: 'hearth' },
      'focal_point:window_1': { position: [9, 1] as Vec2, description: 'window 1 on the east side', source: 'window' },
    },
  } as unknown as WaypointRegistry

  const ctx: RefContext = { scene, registry }

  it('resolves class + region: "the sofa in the kitchen"', () => {
    const sofas = [item('s_living', 'sofa.leather_classic', [2, 2]), item('s_kitchen', 'sofa.white_linen', [8, 2])]
    expect(resolveItemRef(sofas, 'the sofa in the kitchen', ctx)?.id).toBe('s_kitchen')
    expect(resolveItemRef(sofas, 'the sofa in the living room', ctx)?.id).toBe('s_living')
  })

  it('returns null for a class+region with no such item there', () => {
    const sofas = [item('s_living', 'sofa.leather_classic', [2, 2])]
    expect(resolveItemRef(sofas, 'the sofa in the kitchen', ctx)).toBeNull()
  })

  it('resolves proximity: "the chair near the hearth"', () => {
    const chairs = [item('c_far', 'chair.leather_lounge', [9, 1]), item('c_near', 'chair.white_classic', [1, 3])]
    expect(resolveItemRef(chairs, 'the chair near the hearth', ctx)?.id).toBe('c_near')
    expect(resolveItemRef(chairs, 'the chair by the window', ctx)?.id).toBe('c_far')
  })

  it('resolves ordinal left-to-right: "the second chair"', () => {
    const chairs = [item('c_right', 'chair.a', [8, 0]), item('c_left', 'chair.b', [1, 0]), item('c_mid', 'chair.c', [4, 0])]
    expect(resolveItemRef(chairs, 'the first chair', ctx)?.id).toBe('c_left')
    expect(resolveItemRef(chairs, 'the second chair', ctx)?.id).toBe('c_mid')
    expect(resolveItemRef(chairs, 'the last chair', ctx)?.id).toBe('c_right')
  })

  it('resolves ordinal relative to a focal point: "the second chair from the window"', () => {
    // window_1 at [9,1]; nearest-first ordering.
    const chairs = [item('c_a', 'chair.a', [1, 0]), item('c_b', 'chair.b', [8, 1]), item('c_c', 'chair.c', [5, 1])]
    expect(resolveItemRef(chairs, 'the first chair from the window', ctx)?.id).toBe('c_b')
    expect(resolveItemRef(chairs, 'the second chair from the window', ctx)?.id).toBe('c_c')
  })

  it('resolves a selection ref: "this one"', () => {
    const items2 = [item('a', 'sofa.x', [0, 0]), item('b', 'chair.y', [1, 1])]
    expect(resolveItemRef(items2, 'this one', { ...ctx, selectionItemId: 'a' })?.id).toBe('a')
    // selection beats most-recent back-ref
    expect(resolveItemRef(items2, 'the selected one', { ...ctx, selectionItemId: 'a' })?.id).toBe('a')
  })
})
