/**
 * Tier 1 cases — the assertions applied to recorded tool calls.
 *
 * These are REPLAYS: the calls are what a correct turn should emit, so the suite runs free
 * and deterministically in CI. The same assertions accept live model output, which is how
 * a model/prompt comparison reuses this file rather than duplicating it.
 *
 * Each case is written around a failure class we have actually seen, not a hypothetical.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  runTurn, usedTool, avoidedTool, calledWith, argContains,
  assetsExist, didNotAsk, didSomething, sceneIsSound,
} from './harness'
import { _setCatalogForTest } from '../scene/asset-catalog'
import type { Scene } from '../scene/types'

const CATALOG = [
  { key: 'sofa.white_linen', name: 'White Linen Sofa', category: 'sofa', glb_url: '', dimensions: { width: 2.2, depth: 0.9, height: 0.8 } },
  { key: 'sofa.leather_classic', name: 'Classic Leather Sofa', category: 'sofa', glb_url: '', dimensions: { width: 2.4, depth: 0.95, height: 0.85 } },
  { key: 'table.coffee_glass', name: 'Glass Coffee Table', category: 'table', glb_url: '', dimensions: { width: 1.1, depth: 0.6, height: 0.4 } },
]

/** `expect` on a Check, surfacing its message on failure. */
const ok = (c: { pass: boolean; message: string }) => expect(c.pass, c.message).toBe(true)
const notOk = (c: { pass: boolean; message: string }) => expect(c.pass).toBe(false)

const room = (): Scene => ({
  id: 's', name: 'T', lighting: 'soft_diffuse',
  walls: [
    { id: 'wN', type: 'wall', semantic: 'back_wall', start: [0, 5], end: [6, 5], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#eeeeee' } },
    { id: 'wS', type: 'wall', semantic: 'front_wall', start: [0, 0], end: [6, 0], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#eeeeee' } },
  ],
  zones: [
    { id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]], floorMaterial: { name: 'oak', color: '#c8a87c' } },
  ],
  openings: [
    { id: 'd1', type: 'door', wallId: 'wS', position: 0.5, width: 0.9, height: 2.1 },
    { id: 'win1', type: 'window', wallId: 'wN', position: 0.5, width: 1.6, height: 1.4, sill: 0.9 },
  ],
  items: [], annotations: [],
} as unknown as Scene)

beforeEach(() => { _setCatalogForTest(CATALOG as never) })

describe('tier 1 — tool selection', () => {
  it('"make that window wider" edits the opening instead of adding one', () => {
    const calls = [{ name: 'resize_opening', arguments: { wall_waypoint: 'wall:back', opening_type: 'window', width: 2.2 } }]
    ok(usedTool(calls, 'resize_opening'))
    ok(avoidedTool(calls, 'add_opening'))
  })

  it('a fully specified directive acts rather than asking', () => {
    // "make the back wall red brick, #8E3B2F" leaves nothing to clarify.
    const calls = [{ name: 'set_wall_material', arguments: { wall_waypoint: 'wall:back', material_spec: { name: 'red brick', color: '#8E3B2F' } } }]
    ok(didSomething(calls))
    ok(didNotAsk(calls))
    ok(calledWith(calls, 'set_wall_material', 'wall_waypoint', 'wall:back'))
  })

  it('honours a named material verbatim -- marble stays marble', () => {
    const calls = [{ name: 'set_floor_material', arguments: { region_waypoint: 'region:living', material_spec: { name: 'carrara marble', color: '#E4E2DD' } } }]
    ok(argContains(calls, 'set_floor_material', 'material_spec.name', 'marble'))
  })

  it('catches a turn that answered in prose instead of acting', () => {
    notOk(didSomething([]))
  })
})

describe('tier 1 — the hallucinated-asset class', () => {
  it('accepts keys that exist in the catalog', () => {
    ok(assetsExist([{ name: 'place_object', arguments: { asset_key: 'sofa.white_linen', at: { ref: 'wall:back' } } }]))
  })

  it('rejects an invented key', () => {
    // This is exactly what the scrapped proxy feature produced.
    notOk(assetsExist([{ name: 'place_object', arguments: { asset_key: 'sofa.imaginary_boucle', at: { ref: 'wall:back' } } }]))
  })

  it('checks the swap target too, not just the placement', () => {
    notOk(assetsExist([{ name: 'swap_object', arguments: { item_ref: 'the sofa', to_asset: 'sofa.does_not_exist' } }]))
  })
})

describe('tier 1 + 2a together — replay leaves a sound scene', () => {
  it('placing a sofa and a coffee table breaks no invariant', () => {
    const r = runTurn(room(), [
      { name: 'place_object', arguments: { asset_key: 'sofa.white_linen', at: { ref: 'wall:back', align: 'center' } } },
      { name: 'place_object', arguments: { asset_key: 'table.coffee_glass', at: { ref: 'region:living' } } },
    ])
    ok(assetsExist(r.calls))
    ok(sceneIsSound(r))
    expect(r.scene.items).toHaveLength(2)
  })

  it('the editor refuses a placement it cannot make legal, and says why', () => {
    // Two identical sofas at one waypoint: the second is nudged clear or refused. Either
    // way the resulting scene must not contain overlapping furniture.
    const r = runTurn(room(), [
      { name: 'place_object', arguments: { asset_key: 'sofa.white_linen', at: { ref: 'wall:back', align: 'center' } } },
      { name: 'place_object', arguments: { asset_key: 'sofa.leather_classic', at: { ref: 'wall:back', align: 'center' } } },
    ])
    ok(sceneIsSound(r))
  })

  it('an unknown asset key is refused by the mutator, not silently placed', () => {
    const r = runTurn(room(), [
      { name: 'place_object', arguments: { asset_key: 'sofa.imaginary_boucle', at: { ref: 'wall:back' } } },
    ])
    expect(r.failures.length).toBeGreaterThan(0)
    expect(r.scene.items).toHaveLength(0)
  })
})
