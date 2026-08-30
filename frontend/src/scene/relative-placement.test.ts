import { describe, it, expect, beforeEach } from 'vitest'
import { dispatch } from './mutators'
import { useScene } from './store'
import { flat } from '../eval/fixtures'
import { _setCatalogForTest, type Asset } from './asset-catalog'

const A = (k: string, c: string, w: number, d: number): Asset => ({ key: k, name: k, category: c,
  profile_tags: [], glb_url: '/a.glb', dimensions: { width: w, depth: d, height: 0.8 }, description: '' } as Asset)

beforeEach(() => {
  _setCatalogForTest([A('table.t','dining_table',1.8,0.9), A('chair.t','dining_chair',0.45,0.5)])
  useScene.setState({ scene: { ...structuredClone(flat()), items: [
    { id: 'tbl', type: 'item', assetKey: 'table.t', position: [3, 2.5], rotation: 0,
      dimensions: { width: 1.8, depth: 0.9, height: 0.75 } },
  ] as never } })
})

describe('six at a table', () => {
  it('seats them along the sides, squared to the table and tucked in', () => {
    const r = dispatch([{ name: 'place_object', arguments: { asset_key: 'chair.t', at: { of: 'tbl', relation: 'around', count: 6 } } }] as never)
    expect(r[0].ok).toBe(true)
    const chairs = useScene.getState().scene.items.filter((i) => i.assetKey === 'chair.t')
    expect(chairs).toHaveLength(6)

    for (const c of chairs) {
      const rot = ((Math.round(c.rotation) % 360) + 360) % 360
      const dx = (c.position[0] - 3).toFixed(2), dy = (c.position[1] - 2.5).toFixed(2)
      console.log(`chair at [${dx}, ${dy}] rot ${rot}`)
      // Squared to a side: every heading is a cardinal, never a diagonal.
      expect([0, 90, 180, 270]).toContain(rot)
    }
    // Two per long side, one at each end — without anything knowing what a table is.
    const north = chairs.filter((c) => c.position[1] > 2.5 + 0.3).length
    const south = chairs.filter((c) => c.position[1] < 2.5 - 0.3).length
    const ends = chairs.filter((c) => Math.abs(c.position[0] - 3) > 0.8).length
    console.log(`long sides: ${north} + ${south}, ends: ${ends}`)
    expect(north).toBe(2)
    expect(south).toBe(2)
    expect(ends).toBe(2)

    // Tucked: the nearest edge gap should be small, not half a metre.
    const gaps = chairs.map((c) => Math.max(Math.abs(c.position[1] - 2.5) - 0.45 - 0.25,
                                            Math.abs(c.position[0] - 3) - 0.9 - 0.25))
    console.log('edge gaps:', gaps.map((g) => g.toFixed(2)).join(', '))
    expect(Math.max(...gaps)).toBeLessThan(0.2)
  })
})
