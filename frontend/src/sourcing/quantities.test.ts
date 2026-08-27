import { describe, it, expect } from 'vitest'
import { zoneFloorArea, wallSolidArea, paintLitres, flooringM2, finishLines, FLOORING_WASTE } from './quantities'
import type { Scene, WallNode, ZoneNode, OpeningNode } from '../scene/types'

const wall = (over: Partial<WallNode> = {}): WallNode => ({
  id: 'w1', type: 'wall', start: [0, 0], end: [4, 0], height: 2.7, exterior: false,
  material: { name: 'white plaster', color: '#F2EDE8' }, ...over,
})
const zone = (over: Partial<ZoneNode> = {}): ZoneNode => ({
  id: 'z1', type: 'zone', name: 'Living Room', category: 'living',
  polygon: [[0, 0], [0, 5], [4, 5], [4, 0]],
  floorMaterial: { name: 'light oak planks', color: '#C8A882' }, ...over,
})

describe('zoneFloorArea', () => {
  it('computes a rectangle exactly', () => {
    expect(zoneFloorArea(zone())).toBeCloseTo(20)
  })
  it('computes an L-shape (hand-computed)', () => {
    // 4x4 square plus 2x2 notch = 16 + 4 = 20... use explicit L: (0,0)(4,0)(4,2)(2,2)(2,4)(0,4)
    const L = zone({ polygon: [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]] })
    expect(zoneFloorArea(L)).toBeCloseTo(12)
  })
  it('is orientation-independent (reversed winding)', () => {
    const rev = zone({ polygon: [[0, 0], [4, 0], [4, 5], [0, 5]] })
    expect(zoneFloorArea(rev)).toBeCloseTo(20)
  })
})

describe('wallSolidArea', () => {
  it('full wall with no openings = length × height', () => {
    expect(wallSolidArea(wall(), [])).toBeCloseTo(4 * 2.7)
  })
  it('subtracts a window void but keeps sill and lintel', () => {
    const openings: OpeningNode[] = [
      { id: 'o1', type: 'window', wallId: 'w1', width: 1.5, height: 1.5, position: 0.5, sill: 0.8 },
    ]
    // solid = full area minus the 1.5×1.5 window void
    expect(wallSolidArea(wall(), openings)).toBeCloseTo(4 * 2.7 - 1.5 * 1.5, 1)
  })
  it('subtracts a door void (no sill below doors)', () => {
    const openings: OpeningNode[] = [
      { id: 'o2', type: 'door', wallId: 'w1', width: 0.9, height: 2.1, position: 0.5 },
    ]
    expect(wallSolidArea(wall(), openings)).toBeCloseTo(4 * 2.7 - 0.9 * 2.1, 1)
  })
  it('ignores openings that belong to other walls', () => {
    const openings: OpeningNode[] = [
      { id: 'o3', type: 'window', wallId: 'OTHER', width: 1.5, height: 1.5, position: 0.5, sill: 0.8 },
    ]
    expect(wallSolidArea(wall(), openings)).toBeCloseTo(4 * 2.7)
  })
})

describe('purchase quantities', () => {
  it('paint litres round up to whole tins', () => {
    expect(paintLitres(31)).toBe(4) // 31 / 10 → 3.1 → 4
    expect(paintLitres(30)).toBe(3)
  })
  it('flooring includes the waste factor', () => {
    expect(flooringM2(20)).toBeCloseTo(Math.ceil(20 * FLOORING_WASTE * 10) / 10)
  })
})

describe('finishLines', () => {
  const scene = {
    id: 's', name: 'Test', lighting: 'soft_diffuse',
    walls: [
      wall(),
      wall({ id: 'w2', start: [0, 0], end: [0, 5], material: { name: 'white plaster', color: '#F2EDE8' } }),
      wall({ id: 'w3', start: [4, 0], end: [4, 5], material: { name: 'red brick', color: '#8E3B2F' } }),
    ],
    zones: [zone(), zone({ id: 'z2', name: 'Kitchen', polygon: [[4, 0], [4, 5], [7, 5], [7, 0]] })],
    openings: [] as OpeningNode[],
    items: [],
  } as unknown as Scene

  it('groups walls by material with counts, floors by material with zone names', () => {
    const lines = finishLines(scene)
    const plaster = lines.find((l) => l.material === 'white plaster')
    const brick = lines.find((l) => l.material === 'red brick')
    const oak = lines.find((l) => l.material === 'light oak planks')
    expect(plaster?.where).toBe('2 walls')
    expect(plaster?.unit).toBe('L') // paintable
    expect(brick?.unit).toBe('m²') // covering, not paint
    expect(oak?.surfaces).toBe('floors')
    expect(oak?.where).toContain('Living Room')
    expect(oak?.where).toContain('Kitchen')
    expect(oak?.areaM2).toBeCloseTo(20 + 15, 0)
  })

  it('carries a bound product from the material onto its finish line (B.3)', () => {
    const tile = { title: 'Pisa Grey', price_egp: 399, url: 'https://x', retailer: 'cleopatra_store', unit: 'm²' }
    const bound = {
      ...scene,
      zones: [zone({ floorMaterial: { name: 'porcelain tile', color: '#9a9a9a', product: tile } })],
    } as unknown as Scene
    const line = finishLines(bound).find((l) => l.surfaces === 'floors')
    expect(line?.product?.title).toBe('Pisa Grey')
    expect(line?.product?.price_egp).toBe(399)
  })
})
