import { describe, it, expect } from 'vitest'
import { scaleObject, MAX_FACTOR, MIN_FACTOR } from './scale'
import type { ItemNode } from './types'

const item = (assetKey: string): ItemNode => ({
  id: 'i', type: 'item', assetKey, position: [0, 0], rotation: 0,
  dimensions: { width: 2, depth: 1, height: 0.5 },
})

describe('scaleObject', () => {
  it('scales a whitelisted category (art/rug/mirror)', () => {
    const res = scaleObject(item('art.framed_print'), 1.5)
    expect(res.ok).toBe(true)
    expect(res.dimensions).toEqual({ width: 3, depth: 1.5, height: 0.75 })
  })

  it('rejects non-whitelisted categories with a model-readable error', () => {
    const res = scaleObject(item('sofa.leather_classic'), 1.5)
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/only art, rugs, and mirrors/)
  })

  it('clamps the factor to the allowed band', () => {
    expect(scaleObject(item('rug.linen'), 10).dimensions?.width).toBe(2 * MAX_FACTOR)
    expect(scaleObject(item('rug.linen'), 0.1).dimensions?.width).toBe(2 * MIN_FACTOR)
  })

  it('rejects a non-positive or non-finite factor', () => {
    expect(scaleObject(item('mirror.round'), 0).ok).toBe(false)
    expect(scaleObject(item('mirror.round'), NaN).ok).toBe(false)
  })
})
