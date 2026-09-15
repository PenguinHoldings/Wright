import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useScene } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument, migrateProjectDocument } from './project-document'
import { sceneGraphSnapshot, wrightToPascal } from './wright-pascal'
import { currentExperimentScene, dispatchToolsAsTurn, setToolCatalog } from './wright-tools'

const sofa = {
  key: 'sofa.mixed-fixture',
  name: 'Mixed fixture sofa',
  category: 'sofa',
  glb_url: '/assets/test.glb',
  dimensions: { width: 2, depth: 0.9, height: 0.8 },
  price_egp: 12_000,
  retailer: 'Fixture maker',
  product_url: 'https://example.test/sofa',
}

describe('mixed manual, AI, undo, and reload fixture', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    const graph = wrightToPascal(DEFAULT_SCENE)
    useScene.getState().setScene(graph.nodes, graph.rootNodeIds, {
      collections: graph.collections,
      materials: graph.materials,
      installedPlugins: graph.installedPlugins,
    })
    useScene.temporal.getState().clear()
    useScene.temporal.getState().resume()
    setToolCatalog([sofa])
  })

  it('preserves a manual edit around one undoable AI turn through three cold reloads', () => {
    const zone = Object.values(useScene.getState().nodes).find((node) => node.type === 'zone')!
    useScene.getState().updateNode(zone.id, { name: 'Living room — measured manually' })

    const aiResults = dispatchToolsAsTurn([
      { name: 'set_floor_material', arguments: { zone_waypoint: 'region:living', material_spec: { name: 'smoked oak', color: '#72543d' } } },
      { name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } },
      { name: 'set_lighting', arguments: { preset: 'evening' } },
    ])
    expect(aiResults.every((result) => result.ok)).toBe(true)
    expect(useScene.temporal.getState().pastStates).toHaveLength(2)

    useScene.temporal.getState().undo()
    expect(currentExperimentScene().zones.some((candidate) => candidate.name === 'Living room — measured manually')).toBe(true)
    expect(currentExperimentScene().items).toHaveLength(0)

    useScene.temporal.getState().redo()
    const completed = currentExperimentScene()
    expect(completed.items[0]?.assetKey).toBe(sofa.key)
    expect(completed.zones.find((candidate) => candidate.id === 'zone_living')?.floorMaterial.name).toBe('smoked oak')
    expect(completed.lighting).toBe('evening')

    const originalNodeIds = Object.keys(sceneGraphSnapshot().nodes).sort()
    let serialized = JSON.stringify(createProjectDocument(sceneGraphSnapshot(), {
      name: 'Mixed edit fixture',
      projectId: 'project-mixed-fixture',
    }))

    for (let coldStart = 1; coldStart <= 3; coldStart += 1) {
      const loaded = migrateProjectDocument(JSON.parse(serialized), [sofa])
      expect(loaded, `cold start ${coldStart} migrates`).not.toBeNull()
      useScene.getState().setScene(loaded!.graph.nodes, loaded!.graph.rootNodeIds, {
        collections: loaded!.graph.collections,
        materials: loaded!.graph.materials,
        installedPlugins: loaded!.graph.installedPlugins,
      })
      const restored = currentExperimentScene()
      expect(Object.keys(sceneGraphSnapshot().nodes).sort(), `cold start ${coldStart} keeps node ids`).toEqual(originalNodeIds)
      expect(restored.zones.some((candidate) => candidate.name === 'Living room — measured manually')).toBe(true)
      expect(restored.items[0]?.assetKey).toBe(sofa.key)
      expect(restored.lighting).toBe('evening')
      serialized = JSON.stringify(loaded)
    }
  })
})
