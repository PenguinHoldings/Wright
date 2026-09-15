import { describe, expect, it } from 'vitest'
import { assessProtectedChange } from './protected-decisions'

const inputs = { retainedItemIds: ['item_kept'], hasApprovedDirection: true }

describe('assessProtectedChange', () => {
  it('lets a small reversible edit on an unprotected item apply directly', () => {
    const result = assessProtectedChange(inputs, [{ op: 'move-item', itemId: 'item_free' }, { op: 'place-item' }])
    expect(result.autoApplicable).toBe(true)
    expect(result.requiresApproval).toBe(false)
    expect(result.violations).toEqual([])
  })

  it('hard-blocks removing a Kept item until it is released', () => {
    const result = assessProtectedChange(inputs, [{ op: 'remove-item', itemId: 'item_kept' }])
    expect(result.blocked).toHaveLength(1)
    expect(result.requiresApproval).toBe(true)
    expect(result.violations[0]).toMatchObject({ kind: 'retained-item', severity: 'block' })
  })

  it('escalates changing a Kept item to explicit approval, not a block', () => {
    const result = assessProtectedChange(inputs, [{ op: 'replace-item', itemId: 'item_kept' }])
    expect(result.blocked).toHaveLength(0)
    expect(result.requiresApproval).toBe(true)
    expect(result.violations[0]).toMatchObject({ kind: 'retained-item', severity: 'approval' })
  })

  it('requires approval to change an approved direction', () => {
    for (const op of [{ op: 'change-direction' as const }, { op: 'set-surface' as const, scope: 'floor' }]) {
      const result = assessProtectedChange(inputs, [op])
      expect(result.violations[0]).toMatchObject({ kind: 'approved-direction', severity: 'approval' })
      expect(result.requiresApproval).toBe(true)
    }
  })

  it('does not protect a direction change when none is approved yet', () => {
    const result = assessProtectedChange({ retainedItemIds: [], hasApprovedDirection: false }, [{ op: 'change-direction' }])
    expect(result.autoApplicable).toBe(true)
  })
})
