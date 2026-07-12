import { describe, it, expect } from 'vitest'
import { decisionsPromptLines, DECISIONS_CAP, type Decision } from './decisions'

// The store itself needs a DOM (zustand persist → localStorage); the pure pieces are
// the contract worth pinning: latest-per-key formatting and the cap constant.

describe('decisionsPromptLines', () => {
  it('formats key=value with optional ref citation', () => {
    const decisions: Decision[] = [
      { key: 'wall_material', value: 'red brick', refId: 'ref_12', at: 1 },
      { key: 'sofa', value: 'sofa.leather_classic', at: 2 },
    ]
    expect(decisionsPromptLines(decisions)).toEqual([
      'wall_material=red brick (ref_12)',
      'sofa=sofa.leather_classic',
    ])
  })

  it('cap keeps the prompt block bounded', () => {
    expect(DECISIONS_CAP).toBeLessThanOrEqual(24)
  })
})
