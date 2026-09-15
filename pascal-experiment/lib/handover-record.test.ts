import { describe, expect, it } from 'vitest'
import { assembleHandover, type HandoverInput } from './handover-record'
import type { ProjectSpecificationBinding, ProjectIssue, ProjectChangeOrder, ProjectWorkPackage } from './project-document'

const NOW = '2026-09-02T12:00:00.000Z'

const binding = (id: string, status: ProjectSpecificationBinding['status'], priceEgp: number): ProjectSpecificationBinding => ({
  id, nodeId: 'n', kind: 'product', status, graphRevision: 12, label: id, quantity: 1,
  offer: { priceEgp, asOf: NOW }, createdAt: NOW, updatedAt: NOW,
})
const issue = (id: string, status: ProjectIssue['status'], severity: ProjectIssue['severity'] = 'medium'): ProjectIssue => ({
  id, title: id, status, severity, graphRevision: 12, nodeIds: [], evidenceIds: [], createdAt: NOW,
})
const pkg = (id: string, status: ProjectWorkPackage['status']): ProjectWorkPackage => ({
  id, title: id, status, graphRevision: 12, nodeIds: [], bindingIds: [], assignedActorIds: [], dependencyPackageIds: [], acceptanceCriteria: [], createdAt: NOW, updatedAt: NOW,
})
const change = (costDeltaEgp: number, status: ProjectChangeOrder['status']): ProjectChangeOrder => ({
  id: `c_${costDeltaEgp}`, status, baseGraphRevision: 12, description: 'change', costDeltaEgp, scheduleDeltaDays: null, affectedNodeIds: [], createdAt: NOW,
})

const base: HandoverInput = { graphRevision: 12, bindings: [], issues: [], changeOrders: [], workPackages: [] }

describe('assembleHandover', () => {
  it('reconciles final cost from committed bindings plus approved change orders', () => {
    const summary = assembleHandover({ ...base, bindings: [binding('b1', 'exact', 1000), binding('b2', 'stale', 500)], changeOrders: [change(200, 'approved'), change(999, 'rejected')] })
    expect(summary.committedEgp).toBe(1000) // exact only, stale excluded
    expect(summary.changeOrderDeltaEgp).toBe(200) // approved only
    expect(summary.finalCostEgp).toBe(1200)
  })

  it('groups defects and lists open ones as outstanding', () => {
    const summary = assembleHandover({ ...base, issues: [issue('i1', 'open', 'blocking'), issue('i2', 'resolved'), issue('i3', 'accepted-as-is')] })
    expect(summary.defects).toEqual({ open: 1, resolved: 1, acceptedAsIs: 1 })
    expect(summary.outstanding[0]).toContain('Blocking defect')
    expect(summary.readyForAcceptance).toBe(false)
  })

  it('is ready for acceptance only when packages are all complete and nothing is outstanding', () => {
    const ready = assembleHandover({ ...base, workPackages: [pkg('w1', 'accepted'), pkg('w2', 'complete')] })
    expect(ready.readyForAcceptance).toBe(true)
    const notReady = assembleHandover({ ...base, workPackages: [pkg('w1', 'accepted'), pkg('w2', 'in-progress')] })
    expect(notReady.readyForAcceptance).toBe(false)
    expect(notReady.outstanding.some((line) => line.includes('w2'))).toBe(true)
  })

  it('reflects a recorded acceptance', () => {
    const summary = assembleHandover({ ...base, handover: { status: 'accepted', graphRevision: 12, finalCostEgp: 1200, defectIssueIds: [], warrantyEvidenceIds: [] } })
    expect(summary.accepted).toBe(true)
  })
})
