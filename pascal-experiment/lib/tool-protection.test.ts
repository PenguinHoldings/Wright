import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScene } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { wrightToPascal } from './wright-pascal'
import { setActiveApprovedDirection } from './direction-status'
import {
  collectProtections,
  currentExperimentScene,
  dispatchTools,
  protectionRefusal,
  setToolCatalog,
} from './wright-tools'

const sofa = {
  key: 'sofa.test', name: 'Test sofa', category: 'sofa', glb_url: '/assets/test.glb',
  dimensions: { width: 2, depth: 0.9, height: 0.8 }, price_egp: 12000,
  retailer: 'Test maker', product_url: 'https://example.test/sofa',
}

function boot() {
  const graph = wrightToPascal(DEFAULT_SCENE)
  useScene.getState().setScene(graph.nodes, graph.rootNodeIds, {
    collections: graph.collections, materials: graph.materials, installedPlugins: graph.installedPlugins,
  })
  useScene.temporal.getState().clear()
  useScene.temporal.getState().resume()
  setToolCatalog([sofa])
  setActiveApprovedDirection(null)
}

function placeAndKeep(): string {
  expect(
    dispatchTools([{ name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } }])[0],
  ).toMatchObject({ ok: true })
  const id = currentExperimentScene().items.find((item) => item.assetKey === sofa.key)!.id
  expect(
    dispatchTools([{ name: 'set_item_retained', arguments: { item_ref: id, retained: true } }])[0],
  ).toMatchObject({ ok: true })
  return id
}

describe('pre-dispatch protection gate', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    boot()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('refuses to remove a Kept item and mutates nothing', () => {
    const id = placeAndKeep()
    const before = structuredClone(currentExperimentScene().items)
    const result = dispatchTools([{ name: 'delete_object', arguments: { item_ref: id } }])[0]
    expect(result).toMatchObject({ ok: false })
    expect(result?.error).toContain('marked Keep')
    expect(currentExperimentScene().items).toEqual(before)
  })

  it('refuses move and replace on Kept items with an approval explanation', () => {
    const id = placeAndKeep()
    for (const call of [
      { name: 'move_object', arguments: { item_ref: id, by: [0.5, 0] } },
      { name: 'rotate_object', arguments: { item_ref: id, degrees: 45 } },
      { name: 'swap_object', arguments: { item_ref: id, new_asset_key: sofa.key } },
    ]) {
      const result = dispatchTools([call])[0]
      expect(result).toMatchObject({ ok: false })
      expect(result?.error).toContain('marked Keep')
      expect(result?.error).toContain('approval')
    }
    expect(currentExperimentScene().items).toHaveLength(1)
  })

  it('blocks an AI turn that tries to release Keep and then delete', () => {
    const id = placeAndKeep()
    const results = dispatchTools([
      { name: 'set_item_retained', arguments: { item_ref: id, retained: false } },
      { name: 'delete_object', arguments: { item_ref: id } },
    ])
    expect(results.every((result) => !result.ok)).toBe(true)
    expect(currentExperimentScene().items).toHaveLength(1)
  })

  it('lets a direct customer action release Keep before a later delete', () => {
    const id = placeAndKeep()
    expect(dispatchTools(
      [{ name: 'set_item_retained', arguments: { item_ref: id, retained: false } }],
      { protectedDecisionApproval: true },
    )[0]).toMatchObject({ ok: true })
    expect(dispatchTools([{ name: 'delete_object', arguments: { item_ref: id } }])[0]).toMatchObject({ ok: true })
    expect(currentExperimentScene().items).toHaveLength(0)
  })

  it('leaves reads, history, and Keep management exempt', () => {
    expect(protectionRefusal({ name: 'describe_scene', arguments: {} })).toBeNull()
    expect(protectionRefusal({ name: 'undo', arguments: {} })).toBeNull()
    expect(protectionRefusal({ name: 'set_item_retained', arguments: {} })).toBeNull()
  })

  it('leaves unknown refs to the case handler not-found error', () => {
    const result = dispatchTools([{ name: 'delete_object', arguments: { item_ref: 'no-such-item' } }])[0]
    expect(result).toMatchObject({ ok: false, error: 'item not found' })
  })

  it('collects retained ids and the approved direction from live state', () => {
    expect(collectProtections()).toEqual({ retainedItemIds: [], hasApprovedDirection: false })
    const id = placeAndKeep()
    const protections = collectProtections()
    expect(protections.retainedItemIds).toContain(id)
    expect(protections.hasApprovedDirection).toBe(false)
  })

  it('refuses a direction change once a direction is approved', () => {
    setActiveApprovedDirection({ version: 1 })
    expect(collectProtections().hasApprovedDirection).toBe(true)
    const result = dispatchTools([{ name: 'apply_style_profile', arguments: { profile_id: 'cool-classic' } }])[0]
    expect(result).toMatchObject({ ok: false })
    expect(result?.error).toContain('already approved')
  })

  it('protects approved surfaces but accepts a direct customer direction change', () => {
    setActiveApprovedDirection({ version: 1 })
    const call = { name: 'set_floor_material', arguments: { zone_waypoint: 'region:living', material_spec: { name: 'Stone' } } }
    expect(dispatchTools([call])[0]).toMatchObject({ ok: false })
    expect(dispatchTools([call], { protectedDecisionApproval: true })[0]).toMatchObject({ ok: true })
  })
})
