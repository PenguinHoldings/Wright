import { describe, it, expect, beforeEach } from 'vitest'
import { useScene } from './store'
import type { Scene, BoundProduct } from './types'

const tile: BoundProduct = { title: 'Pisa Grey', price_egp: 399, url: 'https://x', retailer: 'cleopatra_store', unit: 'm²' }

const scene = (): Scene => ({
  id: 's', name: 'T', lighting: 'soft_diffuse',
  walls: [
    { id: 'w1', type: 'wall', start: [0, 0], end: [4, 0], height: 2.7, exterior: false, material: { name: 'red brick', color: '#8E3B2F' } },
    { id: 'w2', type: 'wall', start: [4, 0], end: [4, 5], height: 2.7, exterior: false, material: { name: 'red brick', color: '#8E3B2F' } },
    { id: 'w3', type: 'wall', start: [0, 0], end: [0, 5], height: 2.7, exterior: false, material: { name: 'white plaster', color: '#eee' } },
  ],
  zones: [
    { id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [4, 0], [4, 5], [0, 5]], floorMaterial: { name: 'porcelain tile', color: '#999' } },
  ],
  openings: [], items: [], annotations: [],
} as unknown as Scene)

describe('bindFinishProduct', () => {
  beforeEach(() => { useScene.getState().setScene(scene()) })

  it('binds a product to every wall sharing the material name', () => {
    useScene.getState().bindFinishProduct('walls', 'red brick', tile)
    const walls = useScene.getState().scene.walls
    expect(walls.find((w) => w.id === 'w1')!.material.product?.title).toBe('Pisa Grey')
    expect(walls.find((w) => w.id === 'w2')!.material.product?.title).toBe('Pisa Grey')
    // A different material is untouched.
    expect(walls.find((w) => w.id === 'w3')!.material.product).toBeUndefined()
  })

  it('binds to a floor zone by its floor material', () => {
    useScene.getState().bindFinishProduct('floors', 'porcelain tile', tile)
    expect(useScene.getState().scene.zones[0].floorMaterial.product?.price_egp).toBe(399)
  })

  it('clears the binding with undefined', () => {
    useScene.getState().bindFinishProduct('walls', 'red brick', tile)
    useScene.getState().bindFinishProduct('walls', 'red brick', undefined)
    expect(useScene.getState().scene.walls[0].material.product).toBeUndefined()
  })
})
