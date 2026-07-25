import { describe, it, expect } from 'vitest'
import { constructionLines, removalArea, isAnnotationKind, ANNOTATION_META } from './construction'
import type { Scene, AnnotationNode } from './types'

const baseScene = (annotations: AnnotationNode[]): Scene => ({
  id: 't', name: 'Test',
  walls: [
    { id: 'w1', type: 'wall', start: [0, 0], end: [4, 0], height: 3, exterior: false, material: { name: 'white plaster', color: '#fff' } },
  ],
  zones: [
    { id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [0, 4], [4, 4], [4, 0]], floorMaterial: { name: 'oak', color: '#c8a882' } },
  ],
  openings: [],
  items: [],
  annotations,
  lighting: 'midday',
})

describe('isAnnotationKind', () => {
  it('accepts known kinds and rejects unknown', () => {
    expect(isAnnotationKind('remove_wall')).toBe(true)
    expect(isAnnotationKind('add_outlet')).toBe(true)
    expect(isAnnotationKind('teleporter')).toBe(false)
  })
})

describe('removalArea', () => {
  it('is the wall face area (length × height)', () => {
    const scene = baseScene([{ id: 'a1', type: 'annotation', kind: 'remove_wall', position: [2, 0], wallId: 'w1' }])
    expect(removalArea(scene, scene.annotations![0])).toBe(12) // 4 × 3
  })
  it('is zero when the wall is missing', () => {
    const scene = baseScene([{ id: 'a1', type: 'annotation', kind: 'remove_wall', position: [2, 0], wallId: 'ghost' }])
    expect(removalArea(scene, scene.annotations![0])).toBe(0)
  })
})

describe('constructionLines', () => {
  it('returns nothing for a scene with no annotations', () => {
    expect(constructionLines(baseScene([]))).toEqual([])
  })

  it('sums wall removals into one structural line by demolition area', () => {
    const scene = baseScene([
      { id: 'a1', type: 'annotation', kind: 'remove_wall', position: [2, 0], wallId: 'w1' },
    ])
    const lines = constructionLines(scene)
    const removal = lines.find((l) => l.kind === 'remove_wall')!
    expect(removal.qty).toBe(12)
    expect(removal.unit).toBe('m²')
    expect(removal.structural).toBe(true)
  })

  it('counts point kinds separately, one line each', () => {
    const scene = baseScene([
      { id: 'o1', type: 'annotation', kind: 'add_outlet', position: [1, 0], wallId: 'w1' },
      { id: 'o2', type: 'annotation', kind: 'add_outlet', position: [3, 0], wallId: 'w1' },
      { id: 's1', type: 'annotation', kind: 'add_switch', position: [0.5, 0], wallId: 'w1' },
    ])
    const lines = constructionLines(scene)
    expect(lines.find((l) => l.kind === 'add_outlet')!.qty).toBe(2)
    expect(lines.find((l) => l.kind === 'add_switch')!.qty).toBe(1)
    // point kinds are not structural
    expect(lines.find((l) => l.kind === 'add_outlet')!.structural).toBe(false)
  })

  it('every kind has render + scope metadata', () => {
    for (const meta of Object.values(ANNOTATION_META)) {
      expect(meta.label).toBeTruthy()
      expect(meta.color).toMatch(/^#[0-9A-Fa-f]{6}$/)
      expect(meta.unit).toBeTruthy()
    }
  })
})
