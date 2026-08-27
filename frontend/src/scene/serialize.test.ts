import { describe, it, expect, beforeEach } from 'vitest'
import { renderDescription } from './serialize'
import { _setCatalogForTest } from './asset-catalog'
import type { Scene } from './types'

beforeEach(() => {
  _setCatalogForTest([
    { key: 'sofa.grey', name: 'Grey Modular Chaise Sofa', category: 'sofa', profile_tags: [], glb_url: 'g.glb', dimensions: { width: 2.5, depth: 1, height: 0.9 }, description: '' },
  ])
})

const base = (over: Partial<Scene> = {}): Scene => ({
  id: 's', name: 'T', lighting: 'soft_diffuse',
  walls: [{ id: 'w1', type: 'wall', start: [0, 0], end: [4, 0], height: 2.7, exterior: false, material: { name: 'white plaster', color: '#eee' } }],
  zones: [{ id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [4, 0], [4, 5], [0, 5]], floorMaterial: { name: 'porcelain tile', color: '#999' } }],
  openings: [], items: [], annotations: [],
  ...over,
} as unknown as Scene)

describe('renderDescription — B.3 product/colour steering', () => {
  it('names a bound wall product next to its material', () => {
    const s = base({
      walls: [{ id: 'w1', type: 'wall', semantic: 'back_wall', start: [0, 0], end: [4, 0], height: 2.7, exterior: false, material: { name: 'red brick', color: '#8E3B2F', product: { title: 'Sylva Grey Brick', price_egp: 318, url: 'x', retailer: 'cleopatra_store', unit: 'm²' } } }] as Scene['walls'],
    })
    expect(renderDescription(s)).toContain('back wall in red brick (Sylva Grey Brick)')
  })

  it('names a bound floor product next to its material', () => {
    const s = base({
      zones: [{ ...base().zones[0], floorMaterial: { name: 'porcelain tile', color: '#999', product: { title: 'Pisa Grey', price_egp: 399, url: 'x', retailer: 'cleopatra_store', unit: 'm²' } } }] as Scene['zones'],
    })
    expect(renderDescription(s)).toContain('porcelain tile floor (Pisa Grey)')
  })

  it('uses the asset display name for furniture, not the bare key', () => {
    const s = base({ items: [{ id: 'i1', type: 'item', assetKey: 'sofa.grey', position: [2, 2], rotation: 0, dimensions: { width: 2.5, depth: 1, height: 0.9 } }] as Scene['items'] })
    const d = renderDescription(s)
    expect(d).toContain('Grey Modular Chaise Sofa')
    expect(d).not.toContain('Furnished with: grey.')
  })

  it("prefers a bound product's title and adds a colour word from the item colour", () => {
    const s = base({ items: [{ id: 'i1', type: 'item', assetKey: 'sofa.grey', position: [2, 2], rotation: 0, dimensions: { width: 2.5, depth: 1, height: 0.9 }, color: '#1c2f5a', product: { title: 'Nido 3-Seater', price_egp: 30000, url: 'x', retailer: 'ariika' } }] as Scene['items'] })
    const d = renderDescription(s)
    expect(d).toContain('Nido 3-Seater in navy')
  })
})
