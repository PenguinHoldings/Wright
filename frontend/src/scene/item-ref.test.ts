import { describe, it, expect } from 'vitest'
import { resolveItemRef } from './item-ref'
import type { ItemNode } from './types'

const item = (id: string, assetKey: string): ItemNode => ({
  id, type: 'item', assetKey, position: [0, 0], rotation: 0,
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

  it('returns null for no match and empty input', () => {
    expect(resolveItemRef(items, 'bathtub')).toBeNull()
    expect(resolveItemRef(items, '')).toBeNull()
    expect(resolveItemRef([], 'sofa')).toBeNull()
  })
})
