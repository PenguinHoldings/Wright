import { describe, it, expect } from 'vitest'
import { scopeOfWork, scopeItemCount } from './scope'
import type { Scene, AnnotationNode, ItemNode } from '../scene/types'

const scene = (over: Partial<Scene>): Scene => ({
  id: 't', name: 'Test',
  walls: [{ id: 'w1', type: 'wall', start: [0, 0], end: [4, 0], height: 3, exterior: false, material: { name: 'white plaster', color: '#fff' } }],
  zones: [{ id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [0, 4], [4, 4], [4, 0]], floorMaterial: { name: 'oak', color: '#c8a882' } }],
  openings: [],
  items: [],
  lighting: 'midday',
  ...over,
})

describe('scopeOfWork', () => {
  it('yields finishes + fit-out for a plain furnished flat (no annotations)', () => {
    const item: ItemNode = { id: 'i1', type: 'item', assetKey: 'sofa.leather_classic', position: [2, 2], rotation: 0, dimensions: { width: 2, depth: 0.9, height: 0.8 } }
    const ms = scopeOfWork(scene({ items: [item] }))
    const ids = ms.map((m) => m.id)
    expect(ids).toContain('finishes')
    expect(ids).toContain('fit_out')
    expect(ids).not.toContain('demolition')
    expect(ids).not.toContain('first_fix_mep')
  })

  it('adds demolition (structural) and MEP milestones when annotations exist', () => {
    const anns: AnnotationNode[] = [
      { id: 'a1', type: 'annotation', kind: 'remove_wall', position: [2, 0], wallId: 'w1' },
      { id: 'a2', type: 'annotation', kind: 'add_outlet', position: [1, 0], wallId: 'w1' },
    ]
    const ms = scopeOfWork(scene({ annotations: anns }))
    const demolition = ms.find((m) => m.id === 'demolition')!
    expect(demolition.order).toBe(1)
    expect(demolition.items.some((i) => i.structural)).toBe(true)
    expect(ms.find((m) => m.id === 'first_fix_mep')).toBeTruthy()
  })

  it('orders milestones demolition → MEP → finishes → fit-out', () => {
    const anns: AnnotationNode[] = [
      { id: 'a1', type: 'annotation', kind: 'remove_wall', position: [2, 0], wallId: 'w1' },
      { id: 'a2', type: 'annotation', kind: 'add_switch', position: [1, 0], wallId: 'w1' },
    ]
    const item: ItemNode = { id: 'i1', type: 'item', assetKey: 'sofa.x', position: [2, 2], rotation: 0, dimensions: { width: 2, depth: 1, height: 1 } }
    const ms = scopeOfWork(scene({ annotations: anns, items: [item] }))
    expect(ms.map((m) => m.order)).toEqual([...ms.map((m) => m.order)].sort((a, b) => a - b))
    expect(scopeItemCount(ms)).toBeGreaterThan(0)
  })
})
