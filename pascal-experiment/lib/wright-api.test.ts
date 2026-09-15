import { describe, expect, it } from 'vitest'
import { graphWithRuntimeAssetUrls, runtimeAssetUrl } from './wright-api'
import { wrightToPascal } from './wright-pascal'
import { DEFAULT_SCENE } from './default-scene'

describe('Pascal runtime asset URLs', () => {
  it('makes Wright paths same-origin before Pascal can prepend its own CDN', () => {
    expect(runtimeAssetUrl('/assets/ikea/19270266.glb', 'http://127.0.0.1:5190')).toBe('http://127.0.0.1:5190/assets/ikea/19270266.glb')
    expect(runtimeAssetUrl('assets/ikea/19270266.glb', 'https://wright.example')).toBe('https://wright.example/assets/ikea/19270266.glb')
    expect(runtimeAssetUrl('https://cdn.example/item.glb', 'https://wright.example')).toBe('https://cdn.example/item.glb')
  })

  it('sends relative and previously-local Wright assets directly to the configured CDN', () => {
    const cdn = 'https://assets.wright.example/'
    expect(runtimeAssetUrl('/assets/ikea/19270266.glb', 'https://app.wright.example', cdn)).toBe('https://assets.wright.example/assets/ikea/19270266.glb')
    expect(runtimeAssetUrl('http://localhost:5190/assets/ikea/19270266.glb', 'https://app.wright.example', cdn)).toBe('https://assets.wright.example/assets/ikea/19270266.glb')
    expect(runtimeAssetUrl('https://other.example/item.glb', 'https://app.wright.example', cdn)).toBe('https://other.example/item.glb')
  })

  it('repairs item URLs already persisted by the experiment', () => {
    const scene = structuredClone(DEFAULT_SCENE)
    scene.items = [{ id: 'sofa', type: 'item', assetKey: 'sofa.test', position: [1, 1], rotation: 0, dimensions: { width: 2, depth: 1, height: 1 } }]
    const graph = wrightToPascal(scene, [{ key: 'sofa.test', name: 'Sofa', category: 'sofa', glb_url: '/assets/ikea/sofa.glb', dimensions: { width: 2, depth: 1, height: 1 } }])
    const repaired = graphWithRuntimeAssetUrls(graph, 'http://localhost:5190')
    const item = Object.values(repaired.nodes).find((node) => node.type === 'item') as { asset: { src: string } }
    expect(item.asset.src).toBe('http://localhost:5190/assets/ikea/sofa.glb')
  })
})
