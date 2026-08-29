import { describe, it, expect, beforeEach } from 'vitest'
import { checkInvariants, type InvariantId } from './invariants'
import { _setCatalogForTest } from '../scene/asset-catalog'
import type { ItemNode, Scene } from '../scene/types'

const CATALOG = [
  { key: 'sofa.grey', name: 'Grey Sofa', category: 'sofa', glb_url: '', dimensions: { width: 2.2, depth: 0.9, height: 0.8 } },
  { key: 'bed.malm', name: 'Bed', category: 'bed', glb_url: '', dimensions: { width: 1.6, depth: 2.0, height: 0.9 } },
  { key: 'wardrobe.pax', name: 'Wardrobe', category: 'wardrobe', glb_url: '', dimensions: { width: 1.5, depth: 0.6, height: 2.0 } },
  { key: 'rug.white_round', name: 'Rug', category: 'rug', glb_url: '', dimensions: { width: 2.0, depth: 2.0, height: 0.02 } },
  { key: 'table.coffee_glass', name: 'Coffee Table', category: 'table', glb_url: '', dimensions: { width: 1.1, depth: 0.6, height: 0.4 } },
]

const item = (id: string, assetKey: string, position: [number, number], over: Partial<ItemNode> = {}): ItemNode => {
  const a = CATALOG.find((c) => c.key === assetKey)!
  return { id, type: 'item', assetKey, position, rotation: 0, dimensions: a.dimensions, ...over } as ItemNode
}

// A 6x5 living room with a door on the south wall and a window on the north.
const base = (over: Partial<Scene> = {}): Scene => ({
  id: 's', name: 'T', lighting: 'soft_diffuse',
  walls: [
    { id: 'wN', type: 'wall', semantic: 'back_wall', start: [0, 5], end: [6, 5], height: 2.7, exterior: true, material: { name: 'plaster', color: '#eee' } },
    { id: 'wS', type: 'wall', semantic: 'front_wall', start: [0, 0], end: [6, 0], height: 2.7, exterior: true, material: { name: 'plaster', color: '#eee' } },
  ],
  zones: [
    { id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]], floorMaterial: { name: 'oak', color: '#c8a87c' } },
  ],
  openings: [
    { id: 'd1', type: 'door', wallId: 'wS', position: 0.5, width: 0.9, height: 2.1 },
    { id: 'win1', type: 'window', wallId: 'wN', position: 0.5, width: 1.6, height: 1.4, sill: 0.9 },
  ],
  items: [item('i1', 'sofa.grey', [1.5, 2.5])],
  annotations: [],
  ...over,
} as unknown as Scene)

const ids = (s: Scene): InvariantId[] => checkInvariants(s).map((v) => v.id)

beforeEach(() => { _setCatalogForTest(CATALOG as never) })

describe('tier 2a invariants — a clean scene', () => {
  it('reports nothing on a well-formed room', () => {
    expect(checkInvariants(base())).toEqual([])
  })
})

describe('tier 2a invariants — real breakage', () => {
  it('catches two pieces occupying the same space', () => {
    const s = base({ items: [item('i1', 'sofa.grey', [3, 2.5]), item('i2', 'table.coffee_glass', [3, 2.5])] })
    expect(ids(s)).toContain('overlapping_items')
  })

  it('does NOT flag a rug under furniture — rugs lie beneath, by design', () => {
    const s = base({ items: [item('i1', 'sofa.grey', [3, 2.5]), item('i2', 'rug.white_round', [3, 2.5])] })
    expect(ids(s)).not.toContain('overlapping_items')
  })

  it('catches a piece with no floor under it', () => {
    const s = base({ items: [item('i1', 'sofa.grey', [50, 50])] })
    expect(ids(s)).toContain('item_outside_any_room')
  })

  it('catches furniture parked in the doorway', () => {
    // The door sits at x=3 on the south wall; a sofa on the threshold blocks the room.
    const s = base({ items: [item('i1', 'sofa.grey', [3, 0.4])] })
    expect(ids(s)).toContain('blocked_circulation')
  })

  it('catches a tall piece across the window', () => {
    const s = base({ items: [item('i1', 'wardrobe.pax', [3, 4.6])] })
    expect(ids(s)).toContain('tall_item_across_window')
  })

  it('does NOT flag a LOW piece under the same window', () => {
    const s = base({ items: [item('i1', 'table.coffee_glass', [3, 4.6])] })
    expect(ids(s)).not.toContain('tall_item_across_window')
  })

  it('catches an asset key the catalog does not have', () => {
    const s = base({ items: [item('i1', 'sofa.grey', [1.5, 2.5], { assetKey: 'sofa.imaginary' })] })
    expect(ids(s)).toContain('unknown_asset_key')
  })

  it('catches an opening pointing at a wall that does not exist', () => {
    const s = base({ openings: [{ id: 'd9', type: 'door', wallId: 'gone', position: 0.5, width: 0.9, height: 2.1 }] as Scene['openings'] })
    expect(ids(s)).toContain('orphan_opening')
  })

  it('catches a second bed in one bedroom', () => {
    const s = base({
      zones: [{ ...base().zones[0], category: 'bedroom' }] as Scene['zones'],
      items: [item('i1', 'bed.malm', [1.5, 1.5]), item('i2', 'bed.malm', [4.5, 3.5])],
    })
    expect(ids(s)).toContain('duplicate_anchor_piece')
  })

  it('allows one bed in a bedroom', () => {
    const s = base({
      zones: [{ ...base().zones[0], category: 'bedroom' }] as Scene['zones'],
      items: [item('i1', 'bed.malm', [1.5, 1.5])],
    })
    expect(ids(s)).not.toContain('duplicate_anchor_piece')
  })

  it('does NOT flag an unfurnished room', () => {
    // Tried and removed: "empty room" fired on every single-edit turn. A turn asked to
    // widen a window is not failing because the room has no sofa in it. Completeness is a
    // property of a session, not of a scene.
    expect(ids(base({ items: [] }))).toEqual([])
  })

  it('names the offending item so a failure is debuggable', () => {
    const s = base({ items: [item('bad', 'sofa.grey', [50, 50])] })
    const v = checkInvariants(s).find((x) => x.id === 'item_outside_any_room')!
    expect(v.itemId).toBe('bad')
    expect(v.detail).toContain('sofa.grey')
  })
})

describe('tier 2a invariants — exemptions that reality forced', () => {
  it('does NOT flag a rug lying across a doorway', () => {
    // Caught by a live session fixture: a 2m rug in a 6x5 room cannot avoid the door
    // clearance strip, and walking on a rug is not a blocked doorway.
    const s = base({ items: [item('i1', 'rug.white_round', [3, 0.5])] })
    expect(ids(s)).not.toContain('blocked_circulation')
  })

  it('still flags a SOFA across the same doorway', () => {
    const s = base({ items: [item('i1', 'sofa.grey', [3, 0.4])] })
    expect(ids(s)).toContain('blocked_circulation')
  })
})
