import { describe, it, expect, beforeEach } from 'vitest'
import { compositionOfZone } from './composition'
import { flat } from '../eval/fixtures'
import { _setCatalogForTest, type Asset } from './asset-catalog'
import type { Scene, ItemNode } from './types'

const A = (k: string, w: number, d: number): Asset => ({ key: k, name: k, category: k.split('.')[0],
  profile_tags: [], glb_url: '/a.glb', dimensions: { width: w, depth: d, height: 0.8 }, description: '' } as Asset)

let base: Scene
beforeEach(() => {
  _setCatalogForTest([A('sofa.t', 2.0, 0.9), A('table.t', 1.1, 0.6), A('lamp.t', 0.4, 0.4), A('chair.t', 0.7, 0.7)])
  base = structuredClone(flat()) as Scene
})

const zone = () => base.zones[0].name
const put = (key: string, position: [number, number], rotation = 0): ItemNode => {
  const it: ItemNode = { id: `i${base.items.length}`, type: 'item', assetKey: key, position, rotation,
    dimensions: { width: 1, depth: 1, height: 0.8 } }
  base.items.push(it)
  return it
}
/** A point comfortably inside the first zone, offset by [dx, dy]. */
const near = (dx: number, dy: number): [number, number] => {
  const poly = base.zones[0].polygon
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1])
  return [(Math.min(...xs) + Math.max(...xs)) / 2 + dx, (Math.min(...ys) + Math.max(...ys)) / 2 + dy]
}

describe('composition read', () => {
  it('says nothing about a room with one piece — silence has to mean something', () => {
    put('sofa.t', near(0, 0))
    expect(compositionOfZone(base, zone())).toBeNull()
  })

  it('reports a sofa and coffee table as one group', () => {
    put('sofa.t', near(0, 0))
    put('table.t', near(0, 0.9))
    const r = compositionOfZone(base, zone())!
    console.log(r)
    expect(r).toMatch(/groups: .*sofa.*\+.*table/)
  })

  it('names a piece marooned away from everything', () => {
    put('sofa.t', near(0, 0))
    put('table.t', near(0, 0.9))
    put('lamp.t', near(-2.6, -2.2))
    const r = compositionOfZone(base, zone())!
    console.log(r)
    expect(r).toMatch(/alone, more than/)
    expect(r).toMatch(/lamp/)
  })

  it('does not call a piece marooned when it merely sits outside the grouping gap', () => {
    put('sofa.t', near(0, 0))
    put('table.t', near(0, 0.9))
    put('lamp.t', near(1.4, 0.9))          // close by, just not clustered
    const r = compositionOfZone(base, zone())!
    console.log(r)
    expect(r).not.toMatch(/alone, more than/)
  })

  it('flags a piece pointed at a blank wall, even when pushed right up against it', () => {
    // A bare box with no openings: the demo flat's south wall carries the entry door, and a
    // sofa facing a door is NOT facing a blank wall - which the first version of this test got
    // wrong, blaming the code for a correct answer.
    const box: Scene = {
      ...base,
      walls: [
        { id: 'w_s', type: 'wall', start: [0, 0], end: [5, 0], height: 2.7 },
        { id: 'w_e', type: 'wall', start: [5, 0], end: [5, 5], height: 2.7 },
        { id: 'w_n', type: 'wall', start: [5, 5], end: [0, 5], height: 2.7 },
        { id: 'w_w', type: 'wall', start: [0, 5], end: [0, 0], height: 2.7 },
      ] as Scene['walls'],
      openings: [],
      zones: [{ id: 'z', type: 'zone', name: 'Box', polygon: [[0, 0], [5, 0], [5, 5], [0, 5]] }] as Scene['zones'],
      items: [
        { id: 'a', type: 'item', assetKey: 'sofa.t', position: [2.5, 0.7], rotation: 180,
          dimensions: { width: 2, depth: 0.9, height: 0.8 } },
        { id: 'b', type: 'item', assetKey: 'table.t', position: [2.5, 1.9], rotation: 0,
          dimensions: { width: 1.1, depth: 0.6, height: 0.4 } },
      ] as ItemNode[],
    }
    const r = compositionOfZone(box, 'Box')!
    console.log(r)
    expect(r).toMatch(/facing a blank wall/)
    expect(r).toMatch(/sofa/)
  })

  it('does not call it blind when it is looking at another piece', () => {
    const box: Scene = {
      ...base,
      walls: [
        { id: 'w_s', type: 'wall', start: [0, 0], end: [5, 0], height: 2.7 },
        { id: 'w_n', type: 'wall', start: [5, 5], end: [0, 5], height: 2.7 },
      ] as Scene['walls'],
      openings: [],
      zones: [{ id: 'z', type: 'zone', name: 'Box', polygon: [[0, 0], [5, 0], [5, 5], [0, 5]] }] as Scene['zones'],
      items: [
        { id: 'a', type: 'item', assetKey: 'sofa.t', position: [2.5, 1.0], rotation: 0,
          dimensions: { width: 2, depth: 0.9, height: 0.8 } },
        { id: 'b', type: 'item', assetKey: 'chair.t', position: [2.5, 2.6], rotation: 180,
          dimensions: { width: 0.7, depth: 0.7, height: 0.8 } },
      ] as ItemNode[],
    }
    const r = compositionOfZone(box, 'Box')!
    console.log(r)
    expect(r).not.toMatch(/facing a blank wall/)
  })

  it('names untouched floor as an observation, not a fault', () => {
    const poly = base.zones[0].polygon
    const xs = poly.map((p) => p[0])
    const west = Math.min(...xs) + 0.9
    put('sofa.t', [west, near(0, 0)[1]])
    put('table.t', [west + 0.3, near(0, 1.0)[1]])
    put('chair.t', [west + 0.2, near(0, -1.0)[1]])
    const r = compositionOfZone(base, zone())!
    console.log(r)
    expect(r).toMatch(/m2 of floor is untouched/)
    // Explicitly NOT phrased as a defect: one group in a big room is normal.
    expect(r).not.toMatch(/DEFECT|wrong|fix/i)
  })
})
