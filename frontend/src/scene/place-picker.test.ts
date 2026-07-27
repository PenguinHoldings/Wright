import { describe, it, expect, beforeEach } from 'vitest'
import { usePlacePicker, dropArmedAt, exportItemsAsCode, deleteItem } from './place-picker'
import { useScene } from './store'
import { useSelection } from './selection'
import { useUndoStack } from './undo-stack'
import { DEMO_SCENE } from './demo-template'
import { _setCatalogForTest, allAssets, type Asset } from './asset-catalog'

// The picker places from the catalog, so the catalog has to be populated. A small fixture
// rather than the real file: these tests are about the placement contract, not the catalog.
const FIXTURE: Asset[] = [
  {
    key: 'armchair.test', name: 'Test Armchair', category: 'armchair',
    profile_tags: [], glb_url: '/assets/test.glb',
    dimensions: { width: 0.85, depth: 0.77, height: 1.06 },
    description: 'test',
  } as Asset,
]

beforeEach(() => {
  _setCatalogForTest(FIXTURE)
  useScene.setState({ scene: { ...structuredClone(DEMO_SCENE), items: [] } })
  useSelection.getState().clear()
  useUndoStack.getState().clear()
  usePlacePicker.setState({ armed: null, rotation: 0 })
})

const someKey = () => allAssets()[0].key

describe('dropArmedAt', () => {
  it('places nothing when nothing is armed', () => {
    expect(dropArmedAt([3, 3])).toBeNull()
    expect(useScene.getState().scene.items).toHaveLength(0)
  })

  it('places the armed asset at exactly the point given', () => {
    usePlacePicker.getState().arm(someKey())
    const item = dropArmedAt([3.25, 6.5])
    expect(item).not.toBeNull()
    // Exactly — the human pointed at a spot, so nothing may nudge it.
    expect(item!.position).toEqual([3.25, 6.5])
    expect(useScene.getState().scene.items).toHaveLength(1)
  })

  it('applies the picker rotation', () => {
    usePlacePicker.getState().arm(someKey())
    usePlacePicker.getState().setRotation(90)
    expect(dropArmedAt([1, 1])!.rotation).toBe(90)
  })

  it('normalises rotation into 0..359', () => {
    usePlacePicker.getState().setRotation(-90)
    expect(usePlacePicker.getState().rotation).toBe(270)
    usePlacePicker.getState().setRotation(450)
    expect(usePlacePicker.getState().rotation).toBe(90)
  })

  it('takes its dimensions from the catalog, so collision and the bill agree', () => {
    const key = someKey()
    usePlacePicker.getState().arm(key)
    const item = dropArmedAt([2, 2])!
    expect(item.dimensions).toEqual(allAssets().find((a) => a.key === key)!.dimensions)
  })

  it('selects what it just placed, so the gizmo is already on it', () => {
    usePlacePicker.getState().arm(someKey())
    const item = dropArmedAt([2, 2])!
    expect(useSelection.getState().selection).toEqual({ kind: 'item', id: item.id })
  })

  it('is undoable like any other edit', () => {
    usePlacePicker.getState().arm(someKey())
    dropArmedAt([2, 2])
    expect(useScene.getState().scene.items).toHaveLength(1)
    useUndoStack.getState().undo()
    expect(useScene.getState().scene.items).toHaveLength(0)
  })

  it('ignores an unknown asset key rather than placing a broken item', () => {
    usePlacePicker.getState().arm('nope.not_a_real_asset')
    expect(dropArmedAt([2, 2])).toBeNull()
    expect(useScene.getState().scene.items).toHaveLength(0)
  })
})

describe('exportItemsAsCode', () => {
  it('emits a CURATED block keyed by zone id, with position and rotation', () => {
    usePlacePicker.getState().arm(someKey())
    usePlacePicker.getState().setRotation(180)
    // Inside zone_living of the demo plan (x 0-7.2, y 4.4-8).
    dropArmedAt([4.5, 6.25])
    const code = exportItemsAsCode()
    expect(code).toContain('zone_living: [')
    expect(code).toContain(`assetKey: '${someKey()}'`)
    expect(code).toContain('position: [4.50, 6.25]')
    expect(code).toContain('rotation: 180')
  })

  it('groups pieces under the room they stand in', () => {
    usePlacePicker.getState().arm(someKey())
    dropArmedAt([4.5, 6.25])   // living
    dropArmedAt([2.0, 2.0])    // master bedroom
    const code = exportItemsAsCode()
    expect(code).toContain('zone_living: [')
    expect(code).toContain('zone_master: [')
  })

  it('surfaces items outside every room instead of dropping them', () => {
    usePlacePicker.getState().arm(someKey())
    dropArmedAt([-50, -50])
    const code = exportItemsAsCode()
    expect(code).toContain('outside every room')
    // Commented out, so a bad export can never silently become valid config.
    expect(code).toContain("// { assetKey:")
  })
})

describe('deleteItem', () => {
  it('removes the item and is undoable', () => {
    usePlacePicker.getState().arm(someKey())
    const item = dropArmedAt([3, 6])!
    expect(useScene.getState().scene.items).toHaveLength(1)
    deleteItem(item.id)
    expect(useScene.getState().scene.items).toHaveLength(0)
    useUndoStack.getState().undo()
    expect(useScene.getState().scene.items).toHaveLength(1)
  })

  it('clears the selection when the deleted item was the selected one', () => {
    usePlacePicker.getState().arm(someKey())
    const item = dropArmedAt([3, 6])!
    // dropArmedAt selects what it placed.
    expect(useSelection.getState().selection).toEqual({ kind: 'item', id: item.id })
    deleteItem(item.id)
    // Otherwise the gizmo would point at something that no longer exists.
    expect(useSelection.getState().selection).toBeNull()
  })

  it('leaves a selection alone when a different item is deleted', () => {
    usePlacePicker.getState().arm(someKey())
    const a = dropArmedAt([3, 6])!
    const b = dropArmedAt([4, 6])!
    expect(useSelection.getState().selection).toEqual({ kind: 'item', id: b.id })
    deleteItem(a.id)
    expect(useSelection.getState().selection).toEqual({ kind: 'item', id: b.id })
  })
})
