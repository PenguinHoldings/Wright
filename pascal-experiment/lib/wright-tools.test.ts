import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useScene } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { wrightToPascal } from './wright-pascal'
import { currentExperimentScene, dispatchTools, setToolCatalog } from './wright-tools'

const sofa = {
  key: 'sofa.test', name: 'Test sofa', category: 'sofa', glb_url: '/assets/test.glb',
  dimensions: { width: 2, depth: 0.9, height: 0.8 }, price_egp: 12000,
  retailer: 'Test maker', product_url: 'https://example.test/sofa',
}

describe('Wright AI executor against the Pascal store', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    const graph = wrightToPascal(DEFAULT_SCENE)
    useScene.getState().setScene(graph.nodes, graph.rootNodeIds, {
      collections: graph.collections, materials: graph.materials, installedPlugins: graph.installedPlugins,
    })
    setToolCatalog([sofa])
  })

  it('applies architecture, product, and construction tools to one scene', () => {
    const results = dispatchTools([
      { name: 'set_floor_material', arguments: { zone_waypoint: 'region:living', material_spec: { name: 'smoked oak', color: '#72543d' } } },
      { name: 'add_opening', arguments: { wall_waypoint: 'wall:left_wall', type: 'door', width: 0.9, height: 2.1, position: 0.5 } },
      { name: 'place_object', arguments: { asset_key: 'sofa.test', at: 'region:living' } },
      { name: 'annotate_construction', arguments: { kind: 'add_outlet', at: { ref: 'wall:left_wall' }, note: 'sofa outlet' } },
      { name: 'set_lighting', arguments: { preset: 'evening' } },
    ])

    expect(results).toEqual(results.map((result) => expect.objectContaining({ tool: result.tool, ok: true })))
    const scene = currentExperimentScene()
    expect(scene.zones.find((zone) => zone.id === 'zone_living')?.floorMaterial.name).toBe('smoked oak')
    expect(scene.openings).toHaveLength(DEFAULT_SCENE.openings.length + 1)
    expect(scene.items[0]?.assetKey).toBe('sofa.test')
    expect(scene.items[0]?.product?.price_egp).toBe(12000)
    expect(scene.annotations?.[0]?.kind).toBe('add_outlet')
    expect(scene.lighting).toBe('evening')
  })
})
