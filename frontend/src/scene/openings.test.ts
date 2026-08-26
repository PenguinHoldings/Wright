import { describe, it, expect } from 'vitest'
import { openingFits, clampOpeningPosition, findOpeningSlot, makeOpening, wallLength, PIER } from './openings'
import type { OpeningNode, WallNode } from './types'

const wall = (over: Partial<WallNode> = {}): WallNode => ({
  id: 'w1', type: 'wall', start: [0, 0], end: [4, 0], height: 2.7, exterior: true,
  material: { name: 'plaster', color: '#eee' }, ...over,
})
const op = (over: Partial<OpeningNode>): OpeningNode => ({
  id: 'o1', type: 'window', wallId: 'w1', width: 1, height: 1.4, position: 0.5, ...over,
})

describe('openings geometry', () => {
  it('measures wall length', () => {
    expect(wallLength(wall())).toBe(4)
    expect(wallLength(wall({ end: [0, 3] }))).toBe(3)
    expect(wallLength(wall({ end: [3, 4] }))).toBe(5)
  })

  it('a centered opening that fits returns true', () => {
    expect(openingFits(wall(), [], { position: 0.5, width: 1 })).toBe(true)
  })

  it('rejects an opening wider than the wall (piers included)', () => {
    expect(openingFits(wall(), [], { position: 0.5, width: 4 })).toBe(false)
  })

  it('rejects an opening pushed past the wall end', () => {
    // width 1 centered at 0.98 → right edge past L - PIER
    expect(openingFits(wall(), [], { position: 0.98, width: 1 })).toBe(false)
  })

  it('rejects an opening overlapping an existing one on the same wall', () => {
    const existing = [op({ position: 0.5, width: 1 })] // occupies [1.5, 2.5]
    expect(openingFits(wall(), existing, { position: 0.55, width: 1 })).toBe(false)
  })

  it('allows a second opening clear of the first', () => {
    const existing = [op({ position: 0.25, width: 1 })] // [0.5, 1.5]
    expect(openingFits(wall(), existing, { position: 0.75, width: 1 })).toBe(true) // [2.5, 3.5]
  })

  it('ignores the opening being edited when checking fit', () => {
    const existing = [op({ id: 'me', position: 0.5, width: 1 })]
    // Same position would "overlap itself" unless ignored.
    expect(openingFits(wall(), existing, { position: 0.5, width: 1 }, 'me')).toBe(true)
  })

  it('openings on OTHER walls never conflict', () => {
    const existing = [op({ wallId: 'other', position: 0.5, width: 1 })]
    expect(openingFits(wall(), existing, { position: 0.5, width: 1 })).toBe(true)
  })
})

describe('clampOpeningPosition', () => {
  it('keeps a fitting position unchanged', () => {
    expect(clampOpeningPosition(wall(), 1, 0.5)).toBe(0.5)
  })
  it('pulls an off-wall position back onto the wall', () => {
    const p = clampOpeningPosition(wall(), 1, 1.5)
    expect(p).toBeLessThan(1)
    expect(openingFits(wall(), [], { position: p, width: 1 })).toBe(true)
  })
  it('centres when the wall is too short to slide', () => {
    // wall length 1, opening width ~1 → only the middle works
    expect(clampOpeningPosition(wall({ end: [1, 0] }), 1, 0.1)).toBe(0.5)
  })
})

describe('findOpeningSlot', () => {
  it('finds the centre on an empty wall', () => {
    expect(findOpeningSlot(wall(), [], 1)).toBe(0.5)
  })
  it('finds a clear slot beside an existing opening', () => {
    const existing = [op({ position: 0.5, width: 1 })]
    const p = findOpeningSlot(wall(), existing, 1)
    expect(p).not.toBeNull()
    expect(openingFits(wall(), existing, { position: p!, width: 1 })).toBe(true)
  })
  it('returns null when the wall cannot hold the opening', () => {
    expect(findOpeningSlot(wall({ end: [0.5, 0] }), [], 1)).toBeNull()
  })
})

describe('makeOpening', () => {
  it('builds a default door in a free slot', () => {
    const d = makeOpening('door', wall(), [])
    expect(d).not.toBeNull()
    expect(d!.type).toBe('door')
    expect(d!.width).toBe(0.9)
    expect(d!.sill).toBeUndefined()
  })
  it('builds a default window with a sill', () => {
    const w = makeOpening('window', wall(), [])
    expect(w!.type).toBe('window')
    expect(w!.sill).toBe(0.9)
  })
  it('honours overrides and validates them', () => {
    const w = makeOpening('window', wall(), [], { width: 1.6, sill: 0.4, position: 0.5 })
    expect(w!.width).toBe(1.6)
    expect(w!.sill).toBe(0.4)
  })
  it('returns null when the requested opening cannot fit', () => {
    expect(makeOpening('door', wall({ end: [0.5, 0] }), [])).toBeNull()
  })
  it('gives each opening a unique id', () => {
    const a = makeOpening('door', wall(), [])
    const b = makeOpening('window', wall(), a ? [a] : [])
    expect(a!.id).not.toBe(b!.id)
  })

  it('reserves the pier at wall ends', () => {
    // An opening exactly at the wall end must be rejected.
    expect(openingFits(wall(), [], { position: 0, width: 0.5 })).toBe(false)
    expect(PIER).toBeGreaterThan(0)
  })
})
