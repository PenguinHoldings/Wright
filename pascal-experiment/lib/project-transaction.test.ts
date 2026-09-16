import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument, updateProjectDocument } from './project-document'
import {
  commitProjectTransaction,
  previewProjectTransaction,
  ProjectTransactionError,
  rollbackProjectTransaction,
  type ProjectTransaction,
} from './project-transaction'
import { wrightToPascal } from './wright-pascal'

describe('governed project transactions', () => {
  const graph = wrightToPascal(DEFAULT_SCENE)
  const createdAt = '2026-09-02T10:00:00.000Z'

  it('dry-runs and atomically commits related records without mutating the source', () => {
    const current = createProjectDocument(graph, { name: 'Apartment', projectId: 'project-1' })
    const transaction: ProjectTransaction = {
      id: 'tx-proposal-1',
      baseGraphRevision: 0,
      baseDomainRevision: 0,
      actorId: 'actor-owner',
      reason: 'Prepare the living-room proposal for review.',
      createdAt,
      operations: [
        {
          operationId: 'op-actor', kind: 'put', collection: 'actors',
          record: { id: 'actor-owner', role: 'customer', displayName: 'Owner', createdAt },
        },
        {
          operationId: 'op-proposal', kind: 'put', collection: 'proposals',
          record: {
            id: 'proposal-1', title: 'Living room', summary: 'A reviewable seating direction',
            status: 'pending-approval', baseGraphRevision: 0, affectedNodeIds: [], operationIds: ['graph-op-1'],
            billDeltaEgp: 35_000, uncertainty: ['Supplier stock must be confirmed'],
            createdByActorId: 'actor-owner', createdAt,
          },
        },
      ],
    }

    const preview = previewProjectTransaction(current, transaction)
    expect(preview.ok).toBe(true)
    expect(preview.document?.domainRevision).toBe(1)
    expect(preview.document?.graphRevision).toBe(0)
    expect(preview.document?.auditEvents[0]?.action).toBe('project.transaction.domain')
    expect(current.actors).toEqual([])
    expect(current.proposals).toEqual([])

    const committed = commitProjectTransaction(current, transaction)
    expect(committed.document.proposals[0]?.status).toBe('pending-approval')
    expect(committed.inverse.baseDomainRevision).toBe(1)
  })

  it('rejects a decided proposal without immutable approval evidence', () => {
    const current = createProjectDocument(graph, { name: 'Apartment' })
    const transaction: ProjectTransaction = {
      id: 'tx-invalid-approval', baseGraphRevision: 0, baseDomainRevision: 0,
      reason: 'Attempt an unsupported direct approval.', createdAt,
      operations: [{
        operationId: 'op-proposal', kind: 'put', collection: 'proposals',
        record: {
          id: 'proposal-1', title: 'Living room', summary: 'Missing approval evidence',
          status: 'approved', baseGraphRevision: 0, affectedNodeIds: [], operationIds: [],
          billDeltaEgp: null, uncertainty: [], createdAt,
        },
      }],
    }
    const preview = previewProjectTransaction(current, transaction)
    expect(preview.ok).toBe(false)
    expect(preview.errors.map((error) => error.code)).toContain('DECISION_EVIDENCE_MISSING')
    expect(() => commitProjectTransaction(current, transaction)).toThrow(ProjectTransactionError)
  })

  it('makes approval and evidence records append-only', () => {
    const withRecords = updateProjectDocument(createProjectDocument(graph, { name: 'Apartment' }), graph, {
      actors: [{ id: 'actor-owner', role: 'customer', displayName: 'Owner', createdAt }],
      proposals: [{
        id: 'proposal-1', title: 'Living room', summary: 'Approved proposal', status: 'approved',
        baseGraphRevision: 0, affectedNodeIds: [], operationIds: [], billDeltaEgp: null,
        uncertainty: [], createdAt, decidedAt: createdAt,
      }],
      approvals: [{
        id: 'approval-1', subjectType: 'proposal', subjectId: 'proposal-1', status: 'approved',
        graphRevision: 0, actorId: 'actor-owner', createdAt,
      }],
    })
    const preview = previewProjectTransaction(withRecords, {
      id: 'tx-rewrite-approval', baseGraphRevision: 0, baseDomainRevision: 1,
      actorId: 'actor-owner', reason: 'Try to rewrite a recorded decision.', createdAt,
      operations: [{
        operationId: 'op-rewrite', kind: 'put', collection: 'approvals',
        record: {
          id: 'approval-1', subjectType: 'proposal', subjectId: 'proposal-1', status: 'rejected',
          graphRevision: 0, actorId: 'actor-owner', createdAt,
        },
      }],
    })
    expect(preview.ok).toBe(false)
    expect(preview.errors.map((error) => error.code)).toContain('APPEND_ONLY')
  })

  it('invalidates downstream commercial and build records after a graph change, then rolls back safely', () => {
    const nodeId = Object.keys(graph.nodes)[0]!
    const base = updateProjectDocument(createProjectDocument(graph, { name: 'Apartment', projectId: 'project-1' }), graph, {
      actors: [{ id: 'actor-supplier', role: 'supplier', displayName: 'Supplier', createdAt }],
      bindings: [{
        id: 'binding-1', nodeId, kind: 'product', status: 'exact', graphRevision: 0,
        label: 'Exact item', identity: { sku: 'SKU-1' }, createdAt, updatedAt: createdAt,
      }],
      quotes: [{
        id: 'quote-1', supplierActorId: 'actor-supplier', status: 'accepted', graphRevision: 0,
        bindingIds: ['binding-1'], subtotalEgp: 10_000, deliveryEgp: 500,
        installationEgp: 750, taxEgp: null, createdAt,
      }],
      workPackages: [{
        id: 'package-1', title: 'Install item', status: 'issued', graphRevision: 0,
        nodeIds: [nodeId], bindingIds: ['binding-1'], assignedActorIds: [], dependencyPackageIds: [],
        acceptanceCriteria: ['Installed item matches SKU-1'], createdAt, updatedAt: createdAt,
      }],
    })
    const transaction: ProjectTransaction = {
      id: 'tx-graph-1', baseGraphRevision: 0, baseDomainRevision: 1,
      reason: 'Move an item after the supplier quote was accepted.', createdAt,
      operations: [], graphChange: { changedNodeIds: [nodeId], summary: 'Moved exact item.' },
    }
    const committed = commitProjectTransaction(base, transaction, structuredClone(graph))
    expect(committed.document.graphRevision).toBe(1)
    expect(committed.document.domainRevision).toBe(2)
    expect(committed.document.bindings[0]?.status).toBe('stale')
    expect(committed.document.quotes[0]?.status).toBe('expired')
    expect(committed.document.workPackages[0]?.status).toBe('blocked')
    expect(committed.invalidations.map((entry) => entry.kind)).toEqual(['binding', 'quote', 'work-package'])

    const rolledBack = rollbackProjectTransaction(committed.document, committed.inverse, undefined, '2026-09-02T10:05:00.000Z')
    expect(rolledBack.graphRevision).toBe(2)
    expect(rolledBack.domainRevision).toBe(3)
    expect(rolledBack.bindings[0]?.status).toBe('exact')
    expect(rolledBack.quotes[0]?.status).toBe('accepted')
    expect(rolledBack.workPackages[0]?.status).toBe('issued')
    expect(rolledBack.auditEvents.map((event) => event.action)).toEqual([
      'project.transaction.graph-domain', 'project.transaction.rollback',
    ])
  })

  it('rejects a stale transaction before applying any operation', () => {
    const current = createProjectDocument(graph, { name: 'Apartment' })
    const preview = previewProjectTransaction(current, {
      id: 'tx-stale', baseGraphRevision: 0, baseDomainRevision: 2,
      reason: 'Stale edit.', createdAt,
      operations: [{ operationId: 'op-handover', kind: 'set-handover', handover: null }],
    })
    expect(preview.ok).toBe(false)
    expect(preview.document).toBeNull()
    expect(preview.errors.map((error) => error.code)).toContain('REVISION_CONFLICT')
  })

  it('commits metadata patches in the same revision as the proposal transaction', () => {
    const current = createProjectDocument(graph, { name: 'Apartment' })
    const preview = previewProjectTransaction(current, {
      id: 'tx-budget', baseGraphRevision: 0, baseDomainRevision: 0,
      reason: 'Set the reviewed target budget.', createdAt, operations: [],
      projectPatch: { brief: { targetBudgetEgp: 400_000 } },
    })
    expect(preview.ok).toBe(true)
    expect(preview.document?.brief.targetBudgetEgp).toBe(400_000)
    expect(preview.document?.domainRevision).toBe(1)
    expect(current.brief.targetBudgetEgp).toBeNull()
  })

  it('restores metadata changed by a transaction through its inverse', () => {
    const current = createProjectDocument(graph, { name: 'Apartment' })
    const committed = commitProjectTransaction(current, {
      id: 'tx-budget-rollback', baseGraphRevision: 0, baseDomainRevision: 0,
      reason: 'Set a temporary target.', createdAt, operations: [],
      projectPatch: { brief: { targetBudgetEgp: 200_000 } },
    })
    const rolledBack = rollbackProjectTransaction(committed.document, committed.inverse, undefined, createdAt)
    expect(rolledBack.brief.targetBudgetEgp).toBeNull()
  })
})
