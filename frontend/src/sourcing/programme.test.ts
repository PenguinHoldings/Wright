import { describe, it, expect } from 'vitest'
import { programmeFor, jobReference } from './programme'
import type { Scene, AnnotationNode, ItemNode } from '../scene/types'

const START = new Date('2026-08-01T00:00:00Z')

const scene = (over: Partial<Scene>): Scene => ({
  id: 't', name: 'Test',
  walls: [{ id: 'w1', type: 'wall', start: [0, 0], end: [4, 0], height: 3, exterior: false, material: { name: 'white plaster', color: '#fff' } }],
  zones: [{ id: 'z1', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [0, 4], [4, 4], [4, 0]], floorMaterial: { name: 'oak', color: '#c8a882' } }],
  openings: [],
  items: [],
  lighting: 'midday',
  ...over,
})

const item = (id: string): ItemNode => ({
  id, type: 'item', assetKey: 'sofa.leather_classic', position: [2, 2], rotation: 0,
  dimensions: { width: 2, depth: 0.9, height: 0.8 },
})

describe('programmeFor', () => {
  it('sequences phases end-to-end with no overlap', () => {
    const p = programmeFor(scene({ items: [item('i1')] }), START)
    expect(p.phases.length).toBeGreaterThan(0)
    let cursor = 0
    for (const phase of p.phases) {
      expect(phase.startDay).toBe(cursor)
      expect(phase.days).toBeGreaterThan(0)
      cursor += phase.days
    }
    expect(p.totalDays).toBe(cursor)
  })

  it('is deterministic for the same scene and start date', () => {
    const s = scene({ items: [item('i1'), item('i2')] })
    expect(programmeFor(s, START)).toEqual(programmeFor(s, START))
  })

  it('takes longer when there is more work', () => {
    const small = programmeFor(scene({ items: [item('i1')] }), START)
    const big = programmeFor(scene({ items: Array.from({ length: 20 }, (_, i) => item(`i${i}`)) }), START)
    expect(big.totalDays).toBeGreaterThan(small.totalDays)
  })

  it('flags the demolition phase as needing engineer sign-off', () => {
    const removal: AnnotationNode = { id: 'a1', type: 'annotation', kind: 'remove_wall', position: [2, 0], wallId: 'w1' }
    const p = programmeFor(scene({ annotations: [removal] }), START)
    const demo = p.phases.find((x) => x.milestone.id === 'demolition')
    expect(demo?.structural).toBe(true)
    // Demolition leads: nothing can start before the wall is out.
    expect(p.phases[0].milestone.id).toBe('demolition')
  })

  it('completes after the last phase ends', () => {
    const p = programmeFor(scene({ items: [item('i1')] }), START)
    expect(p.completesOn.getTime()).toBeGreaterThanOrEqual(p.phases[p.phases.length - 1].endsOn.getTime())
    expect(p.weeks).toBeGreaterThan(0)
  })
})

describe('jobReference', () => {
  it('is stable per project name and differs across projects', () => {
    expect(jobReference(scene({ name: 'Unit 402' }))).toBe(jobReference(scene({ name: 'Unit 402' })))
    expect(jobReference(scene({ name: 'Unit 402' }))).not.toBe(jobReference(scene({ name: 'Unit 403' })))
    expect(jobReference(scene({ name: 'Unit 402' }))).toMatch(/^WR-\d{5}$/)
  })
})
