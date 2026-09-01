import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useScene } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { wrightToPascal } from './wright-pascal'
import { currentExperimentScene, dispatchTools, dispatchToolsAsTurn, setToolCatalog } from './wright-tools'
import { polygonArea, roomReadiness } from './wright-scene'

const sofa = {
  key: 'sofa.test', name: 'Test sofa', category: 'sofa', glb_url: '/assets/test.glb',
  dimensions: { width: 2, depth: 0.9, height: 0.8 }, price_egp: 12000,
  retailer: 'Test maker', product_url: 'https://example.test/sofa',
}
const armchair = { ...sofa, key: 'armchair.test', name: 'Test armchair', category: 'armchair', dimensions: { width: 0.75, depth: 0.75, height: 0.85 } }
const rug = { ...sofa, key: 'rug.test', name: 'Test rug', category: 'rug', dimensions: { width: 1.6, depth: 2.3, height: 0.02 } }
const table = { ...sofa, key: 'table.test', name: 'Test coffee table', category: 'table', dimensions: { width: 1.1, depth: 0.6, height: 0.4 } }
const consoleAsset = { ...sofa, key: 'console.test', name: 'Test console', category: 'console', dimensions: { width: 1.4, depth: 0.4, height: 0.75 } }
const lamp = { ...sofa, key: 'floor_lamps.test', name: 'Test floor lamp', category: 'floor_lamps', dimensions: { width: 0.35, depth: 0.35, height: 1.6 } }

describe('Wright AI executor against the Pascal store', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    const graph = wrightToPascal(DEFAULT_SCENE)
    useScene.getState().setScene(graph.nodes, graph.rootNodeIds, {
      collections: graph.collections, materials: graph.materials, installedPlugins: graph.installedPlugins,
    })
    useScene.temporal.getState().clear()
    useScene.temporal.getState().resume()
    setToolCatalog([sofa, armchair, rug, table, consoleAsset, lamp])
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
    const slab = Object.values(useScene.getState().nodes).find((node) => node.type === 'slab' && node.name === 'Living room floor') as { slots?: { surface?: string } } | undefined
    expect(slab?.slots?.surface).toMatch(/^scene:mat_wright-smoked-oak-/)
    expect(useScene.getState().materials[slab?.slots?.surface?.replace('scene:', '') as `mat_${string}`]?.material.properties?.color).toBe('#72543d')
    expect(scene.openings).toHaveLength(DEFAULT_SCENE.openings.length + 1)
    expect(scene.items[0]?.assetKey).toBe('sofa.test')
    expect(scene.items[0]?.product?.price_egp).toBe(12000)
    expect(scene.annotations?.[0]?.kind).toBe('add_outlet')
    expect(scene.lighting).toBe('evening')
  })

  it('groups a resolver round into one undoable Pascal checkpoint', () => {
    const before = structuredClone(currentExperimentScene())
    const results = dispatchToolsAsTurn([
      { name: 'set_floor_material', arguments: { zone_waypoint: 'region:living', material_spec: { name: 'smoked oak', color: '#72543d' } } },
      { name: 'place_object', arguments: { asset_key: 'sofa.test', at: 'region:living' } },
      { name: 'set_lighting', arguments: { preset: 'evening' } },
    ])

    expect(results.every((result) => result.ok)).toBe(true)
    expect(useScene.temporal.getState().pastStates).toHaveLength(1)
    expect(currentExperimentScene().items).toHaveLength(1)

    useScene.temporal.getState().undo()
    expect(currentExperimentScene()).toEqual(before)
    useScene.temporal.getState().redo()
    expect(currentExperimentScene().items).toHaveLength(1)
    expect(currentExperimentScene().lighting).toBe('evening')
  })

  it('composes one complete living-room programme at measured role positions', () => {
    const result = dispatchToolsAsTurn([{ name: 'furnish_room', arguments: {
      region: 'region:living', groups: [{ template: 'seating_group', assets: {
        sofa: sofa.key, armchair: armchair.key, rug: rug.key,
        coffee_table: table.key, storage: consoleAsset.key, lighting: lamp.key,
      } }],
    } }])
    expect(result[0]?.ok).toBe(true)
    const items = currentExperimentScene().items
    expect(items.map((item) => item.assetKey).sort()).toEqual([armchair.key, consoleAsset.key, lamp.key, rug.key, sofa.key, table.key].sort())
    expect(new Set(items.map((item) => item.position.map((value) => value.toFixed(2)).join(','))).size).toBe(5)
    const placedSofa = items.find((item) => item.assetKey === sofa.key)!
    const placedChair = items.find((item) => item.assetKey === armchair.key)!
    const placedRug = items.find((item) => item.assetKey === rug.key)!
    expect(placedSofa.position[0]).toBeLessThan(placedRug.position[0])
    expect(placedChair.position[0]).toBeGreaterThan(placedRug.position[0])
    expect(placedSofa.rotation).toBe(90)
    expect(placedChair.rotation).toBe(270)
    expect(roomReadiness(currentExperimentScene()).find((room) => room.category === 'living')?.complete).toBe(true)
    expect(useScene.temporal.getState().pastStates).toHaveLength(1)
  })

  it('creates, moves, resizes, joins, and removes Pascal-native walls', () => {
    expect(dispatchTools([{ name: 'create_wall', arguments: { start: [1, 1], end: [4, 1], name: 'partition a' } }])[0]?.ok).toBe(true)
    expect(dispatchTools([{ name: 'create_wall', arguments: { start: [5, 1], end: [5, 4], name: 'partition b' } }])[0]?.ok).toBe(true)
    const first = currentExperimentScene().walls.find((wall) => wall.semantic === 'partition a')!
    const second = currentExperimentScene().walls.find((wall) => wall.semantic === 'partition b')!

    expect(dispatchTools([{ name: 'move_wall', arguments: { wall_waypoint: `wall:${first.id}`, by: [1, 0] } }])[0]?.ok).toBe(true)
    expect(currentExperimentScene().walls.find((wall) => wall.id === first.id)?.start).toEqual([2, 1])

    expect(dispatchTools([{ name: 'resize_wall', arguments: { wall_waypoint: `wall:${first.id}`, end: [6, 1], height: 3 } }])[0]?.ok).toBe(true)
    expect(currentExperimentScene().walls.find((wall) => wall.id === first.id)?.end).toEqual([6, 1])

    expect(dispatchTools([{ name: 'join_walls', arguments: { wall_a: `wall:${first.id}`, endpoint_a: 'end', wall_b: `wall:${second.id}`, endpoint_b: 'start' } }])[0]?.ok).toBe(true)
    expect(currentExperimentScene().walls.find((wall) => wall.id === first.id)?.end).toEqual([5, 1])

    expect(dispatchTools([{ name: 'delete_wall', arguments: { wall_waypoint: `wall:${second.id}` } }])[0]?.ok).toBe(true)
    expect(currentExperimentScene().walls.some((wall) => wall.id === second.id)).toBe(false)
  })

  it('creates and edits room envelopes plus standalone slabs and ceilings', () => {
    const roomPolygon = [[20, 0], [24, 0], [24, 3], [20, 3]]
    expect(dispatchTools([{ name: 'create_zone', arguments: {
      name: 'Studio', category: 'office', polygon: roomPolygon,
      floor_material: { name: 'cork', color: '#a77d52' },
      ceiling_material: { name: 'white gypsum', color: '#f3f1eb' }, ceiling_height: 2.8,
    } }])[0]?.ok).toBe(true)
    const studio = currentExperimentScene().zones.find((zone) => zone.name === 'Studio')!
    expect(studio.category).toBe('office')
    expect(currentExperimentScene().slabs?.find((slab) => slab.zoneId === studio.id)?.material.name).toBe('cork')
    expect(currentExperimentScene().ceilings?.find((ceiling) => ceiling.zoneId === studio.id)?.height).toBe(2.8)

    expect(dispatchTools([{ name: 'update_zone', arguments: {
      zone_waypoint: `region:${studio.id}`, name: 'Shared studio',
      polygon: [[20, 0], [25, 0], [25, 3], [20, 3]], ceiling_height: 3,
    } }])[0]?.ok).toBe(true)
    const updated = currentExperimentScene().zones.find((zone) => zone.id === studio.id)!
    expect(updated.name).toBe('Shared studio')
    expect(polygonArea(updated.polygon)).toBe(15)
    expect(currentExperimentScene().slabs?.find((slab) => slab.zoneId === studio.id)?.polygon).toEqual(updated.polygon)
    expect(currentExperimentScene().ceilings?.find((ceiling) => ceiling.zoneId === studio.id)?.height).toBe(3)

    expect(dispatchTools([{ name: 'create_slab', arguments: {
      name: 'Balcony platform', polygon: [[26, 0], [28, 0], [28, 2], [26, 2]], elevation: 0.15, thickness: 0.2,
      material_spec: { name: 'sandstone', color: '#c7b28d' },
    } }])[0]?.ok).toBe(true)
    expect(dispatchTools([{ name: 'update_slab', arguments: { slab_ref: 'Balcony platform', elevation: 0.2 } }])[0]?.ok).toBe(true)
    expect(currentExperimentScene().slabs?.find((slab) => slab.name === 'Balcony platform')?.elevation).toBe(0.2)

    expect(dispatchTools([{ name: 'create_ceiling', arguments: {
      name: 'Entry soffit', polygon: [[26, 3], [28, 3], [28, 4], [26, 4]], height: 2.35,
      material_spec: { name: 'white gypsum', color: '#f3f1eb' },
    } }])[0]?.ok).toBe(true)
    expect(dispatchTools([{ name: 'update_ceiling', arguments: { ceiling_ref: 'Entry soffit', height: 2.4 } }])[0]?.ok).toBe(true)
    expect(currentExperimentScene().ceilings?.find((ceiling) => ceiling.name === 'Entry soffit')?.height).toBe(2.4)

    expect(dispatchTools([{ name: 'delete_slab', arguments: { slab_ref: 'Balcony platform' } }])[0]?.ok).toBe(true)
    expect(dispatchTools([{ name: 'delete_ceiling', arguments: { ceiling_ref: 'Entry soffit' } }])[0]?.ok).toBe(true)
    expect(dispatchTools([{ name: 'delete_zone', arguments: { zone_waypoint: `region:${studio.id}` } }])[0]?.ok).toBe(true)
    expect(currentExperimentScene().zones.some((zone) => zone.id === studio.id)).toBe(false)
    expect(currentExperimentScene().slabs?.some((slab) => slab.zoneId === studio.id)).toBe(false)
    expect(currentExperimentScene().ceilings?.some((ceiling) => ceiling.zoneId === studio.id)).toBe(false)
  })

  it('keeps door and window edits clear of wall ends and each other', () => {
    const wall = currentExperimentScene().walls.find((candidate) => candidate.id === 'wall_west')!
    expect(dispatchTools([{ name: 'add_opening', arguments: { wall_waypoint: `wall:${wall.id}`, type: 'window', width: 1.2, position: 0.3 } }])[0]).toMatchObject({ ok: true })
    expect(dispatchTools([{ name: 'add_opening', arguments: { wall_waypoint: `wall:${wall.id}`, type: 'door', width: 0.9, position: 0.3 } }])[0]).toMatchObject({ ok: false, error: expect.stringContaining('does not fit') })
    expect(dispatchTools([{ name: 'add_opening', arguments: { wall_waypoint: `wall:${wall.id}`, type: 'door', width: 0.9, position: 0.75 } }])[0]).toMatchObject({ ok: true })

    const before = structuredClone(currentExperimentScene().openings)
    expect(dispatchTools([{ name: 'move_opening', arguments: { wall_waypoint: `wall:${wall.id}`, opening_type: 'window', index: 0, position: 0.72 } }])[0]).toMatchObject({ ok: false, error: expect.stringContaining('collide') })
    expect(currentExperimentScene().openings).toEqual(before)
    expect(dispatchTools([{ name: 'resize_opening', arguments: { wall_waypoint: `wall:${wall.id}`, opening_type: 'window', index: 0, width: 4 } }])[0]).toMatchObject({ ok: false })
  })

  it('undoes and redoes a homeowner opening edit as one checkpoint', () => {
    const before = structuredClone(currentExperimentScene().openings)
    const result = dispatchToolsAsTurn([{ name: 'add_opening', arguments: { wall_waypoint: 'wall:left_wall', type: 'window', width: 1.2, position: 0.4 } }])
    expect(result[0]).toMatchObject({ ok: true })
    expect(useScene.temporal.getState().pastStates).toHaveLength(1)
    expect(currentExperimentScene().openings).toHaveLength(before.length + 1)

    useScene.temporal.getState().undo()
    expect(currentExperimentScene().openings).toEqual(before)
    useScene.temporal.getState().redo()
    expect(currentExperimentScene().openings).toHaveLength(before.length + 1)
  })

  it('treats retained furniture as a hard constraint for manual and AI-style edits', () => {
    expect(dispatchTools([
      { name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } },
      { name: 'place_object', arguments: { asset_key: armchair.key, at: 'region:living' } },
    ]).every((result) => result.ok)).toBe(true)
    const placedSofa = currentExperimentScene().items.find((item) => item.assetKey === sofa.key)!
    const placedChair = currentExperimentScene().items.find((item) => item.assetKey === armchair.key)!
    useScene.temporal.getState().clear()

    expect(dispatchToolsAsTurn([{ name: 'set_item_retained', arguments: { item_ref: placedSofa.id, retained: true } }])[0]).toMatchObject({ ok: true })
    expect(currentExperimentScene().items.find((item) => item.id === placedSofa.id)?.retained).toBe(true)
    expect(useScene.temporal.getState().pastStates).toHaveLength(1)
    useScene.temporal.getState().undo()
    expect(currentExperimentScene().items.find((item) => item.id === placedSofa.id)?.retained).not.toBe(true)
    useScene.temporal.getState().redo()

    const blocked = [
      { name: 'move_object', arguments: { item_ref: placedSofa.id, by: [0.2, 0] } },
      { name: 'rotate_object', arguments: { item_ref: placedSofa.id, degrees: 90 } },
      { name: 'swap_object', arguments: { item_ref: placedSofa.id, new_asset_key: armchair.key } },
      { name: 'scale_object', arguments: { item_ref: placedSofa.id, factor: 1.2 } },
      { name: 'move_group', arguments: { item_refs: [placedSofa.id, placedChair.id], by: [0.2, 0] } },
      { name: 'delete_object', arguments: { item_ref: placedSofa.id } },
    ]
    expect(blocked.map((call) => dispatchTools([call])[0])).toEqual(blocked.map(() => expect.objectContaining({ ok: false, error: expect.stringContaining('marked Keep') })))

    expect(dispatchToolsAsTurn([{ name: 'clear_region', arguments: { region: 'region:living' } }])[0]).toMatchObject({ ok: true, detail: expect.stringContaining('kept 1 retained') })
    expect(currentExperimentScene().items.map((item) => item.id)).toEqual([placedSofa.id])
    expect(dispatchToolsAsTurn([{ name: 'set_item_retained', arguments: { item_ref: placedSofa.id, retained: false } }, { name: 'delete_object', arguments: { item_ref: placedSofa.id } }]).every((result) => result.ok)).toBe(true)
    expect(currentExperimentScene().items).toHaveLength(0)
  })
})
