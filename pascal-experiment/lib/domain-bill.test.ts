import { describe, expect, it } from 'vitest'
import { projectBindingsBill, projectDocumentBill } from './domain-bill'
import type { ProjectSpecificationBinding } from './project-document'

const NOW = '2026-09-02T12:00:00.000Z'

function bind(overrides: Partial<ProjectSpecificationBinding> & { status: ProjectSpecificationBinding['status'] }): ProjectSpecificationBinding {
  const { priceEgp, deliveryEgp, installationEgp, ...rest } = overrides as never as {
    priceEgp?: number | null; deliveryEgp?: number | null; installationEgp?: number | null
  } & Partial<ProjectSpecificationBinding>
  return {
    id: `b_${Math.random().toString(36).slice(2, 7)}`, nodeId: 'node', kind: 'product',
    status: overrides.status, graphRevision: 1, label: 'Item', quantity: 1,
    offer: priceEgp !== undefined
      ? { priceEgp, deliveryEgp: deliveryEgp ?? null, installationEgp: installationEgp ?? null, asOf: NOW }
      : undefined,
    createdAt: NOW, updatedAt: NOW, ...(rest as Partial<ProjectSpecificationBinding>),
  }
}

describe('projectBindingsBill', () => {
  it('commits only exact lines and separates every other state', () => {
    const bill = projectBindingsBill([
      bind({ status: 'exact', quantity: 2, priceEgp: 1000, deliveryEgp: 100, installationEgp: 50 } as never),
      bind({ status: 'quoted', priceEgp: 500, deliveryEgp: 40 } as never),
      bind({ status: 'allowance', priceEgp: 300 } as never),
      bind({ status: 'stale', priceEgp: 400, deliveryEgp: 999 } as never),
      bind({ status: 'unresolved' }),
    ])
    expect(bill.committedTotalEgp).toBe(2000) // exact 2 x 1000 only
    expect(bill.estimatedTotalEgp).toBe(800) // quoted 500 + allowance 300
    expect(bill.staleTotalEgp).toBe(400)
    expect(bill.unresolvedCount).toBe(1)
    expect(bill.byState.exact).toBe(2000)
    expect(bill.counts).toMatchObject({ exact: 1, quoted: 1, allowance: 1, stale: 1, unresolved: 1 })
  })

  it('accrues delivery/installation only on orderable (exact/quoted/allowance) lines', () => {
    const bill = projectBindingsBill([
      bind({ status: 'exact', priceEgp: 1000, deliveryEgp: 100, installationEgp: 50 } as never),
      bind({ status: 'quoted', priceEgp: 500, deliveryEgp: 40, installationEgp: 10 } as never),
      bind({ status: 'stale', priceEgp: 400, deliveryEgp: 999, installationEgp: 999 } as never),
    ])
    expect(bill.deliveryTotal).toBe(140) // 100 + 40, stale excluded
    expect(bill.installationTotal).toBe(60) // 50 + 10, stale excluded
  })

  it('treats an unresolved line as count-only with no money', () => {
    const bill = projectBindingsBill([bind({ status: 'unresolved' })])
    expect(bill.committedTotalEgp).toBe(0)
    expect(bill.byState.unresolved).toBe(0)
    expect(bill.lines[0]!.priced).toBe(false)
    expect(bill.lines[0]!.subtotalEgp).toBeNull()
  })

  it('projects from a document with no bindings safely', () => {
    const bill = projectDocumentBill({ bindings: [] })
    expect(bill.lines).toEqual([])
    expect(bill.committedTotalEgp).toBe(0)
    expect(bill.unresolvedCount).toBe(0)
  })
})
