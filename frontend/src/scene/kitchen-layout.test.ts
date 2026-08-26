/**
 * Kitchen layout (pillar C) — converting the auto run into editable cabinet items, and knowing
 * when a zone has been laid out (so the baked decor steps aside).
 */
import { describe, it, expect } from 'vitest'
import { TEMPLATE_SCENE } from './template'
import { kitchenItemsFromRun, zoneHasCabinets, pointInPolygon } from './kitchen-layout'
import { isCabinetItem } from './kitchen-assets'
import type { ItemNode, ZoneNode } from './types'

const scene = () => structuredClone(TEMPLATE_SCENE)
const kitchen = (): ZoneNode => scene().zones.find((z) => z.id === 'zone_kitchen')!

describe('pointInPolygon', () => {
  const sq: [number, number][] = [[8, 4], [8, 9], [12, 9], [12, 4]]
  it('is true inside', () => expect(pointInPolygon([10, 6], sq)).toBe(true))
  it('is false outside', () => expect(pointInPolygon([2, 2], sq)).toBe(false))
})

describe('kitchenItemsFromRun', () => {
  it('produces cabinet items for the template kitchen', () => {
    const s = scene()
    const items = kitchenItemsFromRun(kitchen(), s.walls, s.openings)
    expect(items.length).toBeGreaterThan(0)
    expect(items.every((it) => isCabinetItem(it.assetKey))).toBe(true)
    expect(items.some((it) => it.assetKey === 'cabinet.base')).toBe(true)
  })

  it('places every base cabinet inside the kitchen polygon', () => {
    const s = scene()
    const k = kitchen()
    const bases = kitchenItemsFromRun(k, s.walls, s.openings).filter((it) => it.assetKey === 'cabinet.base')
    for (const b of bases) {
      expect(pointInPolygon(b.position, k.polygon), `${b.position} not in kitchen`).toBe(true)
    }
  })

  it('gives units a real footprint and a rotation', () => {
    const s = scene()
    const items = kitchenItemsFromRun(kitchen(), s.walls, s.openings)
    for (const it of items) {
      expect(it.dimensions.width).toBeGreaterThan(0)
      expect(it.dimensions.depth).toBeGreaterThan(0)
      expect(it.dimensions.height).toBeGreaterThan(0)
      expect(Number.isFinite(it.rotation)).toBe(true)
    }
  })

  it('returns nothing for a zone with no usable wall run', () => {
    const tiny: ZoneNode = { id: 'z', type: 'zone', name: 'nook', category: 'kitchen', polygon: [[0, 0], [0, 0.5], [0.5, 0.5], [0.5, 0]], floorMaterial: { name: 'x', color: '#000' } }
    expect(kitchenItemsFromRun(tiny, [], [])).toEqual([])
  })
})

describe('zoneHasCabinets', () => {
  it('is false before any cabinet, true after one is placed in the zone', () => {
    const s = scene()
    const k = kitchen()
    expect(zoneHasCabinets(s, k)).toBe(false)
    const cab: ItemNode = {
      id: 'c1', type: 'item', assetKey: 'cabinet.base', position: [10, 6], rotation: 0,
      dimensions: { width: 0.6, depth: 0.6, height: 0.9 }, placedBy: 'user',
    }
    s.items.push(cab)
    expect(zoneHasCabinets(s, k)).toBe(true)
  })

  it('ignores cabinets that fall in a different zone', () => {
    const s = scene()
    const k = kitchen()
    s.items.push({ id: 'c2', type: 'item', assetKey: 'cabinet.base', position: [2, 2], rotation: 0, dimensions: { width: 0.6, depth: 0.6, height: 0.9 }, placedBy: 'user' })
    expect(zoneHasCabinets(s, k)).toBe(false)
  })
})
