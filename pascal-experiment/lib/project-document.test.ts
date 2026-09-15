import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument, isProjectDocument, migrateProjectDocument, updateProjectDocument } from './project-document'
import { wrightToPascal } from './wright-pascal'

describe('wright-project/3 document', () => {
  const graph = wrightToPascal(DEFAULT_SCENE)

  it('creates one typed document around the Pascal graph', () => {
    const document = createProjectDocument(graph, { name: 'Garden apartment', projectId: 'project-4', syncedGraphRevision: 0, legacyBudget: 800_000 })
    expect(isProjectDocument(document)).toBe(true)
    expect(document.format).toBe('wright-project/3')
    expect(document.schemaVersion).toBe(3)
    expect(document.graph).toBe(graph)
    expect(document.brief.targetBudgetEgp).toBe(800_000)
    expect(document.meta.projectId).toBe('project-4')
    expect(document.meta.syncedGraphRevision).toBe(0)
    expect(document.graphRevision).toBe(0)
    expect(document.domainRevision).toBe(0)
    expect(document.proposals).toEqual([])
    expect(document.bindings).toEqual([])
    expect(document.workPackages).toEqual([])
  })

  it('upgrades a canonical v2 document without losing its graph revision or domain basics', () => {
    const document = migrateProjectDocument({
      format: 'wright-project/2', schemaVersion: 2, graphRevision: 7, graph,
      meta: { name: 'Saved apartment', createdAt: '2026-09-01T10:00:00.000Z', updatedAt: '2026-09-01T11:00:00.000Z' },
      brief: { roomsInScope: ['living'], retainedNotes: ['Keep dining table'], targetBudgetEgp: 900_000 },
      direction: null,
      references: [{ id: 'ref-1', url: 'https://example.test/reference.jpg', label: 'Reference', pinned: true }],
      decisions: [{ id: 'd1', statement: 'Keep the dining table', status: 'confirmed', createdAt: '2026-09-01T11:00:00.000Z' }],
      unresolved: [{ id: 'u1', kind: 'measurement', label: 'Verify opening', nodeIds: [], createdAt: '2026-09-01T11:00:00.000Z' }],
    }, [])
    expect(document?.format).toBe('wright-project/3')
    expect(document?.graphRevision).toBe(7)
    expect(document?.domainRevision).toBe(0)
    expect(document?.brief.retainedNotes).toEqual(['Keep dining table'])
    expect(document?.decisions[0]?.id).toBe('d1')
    expect(document?.unresolved[0]?.id).toBe('u1')
    expect(document?.approvals).toEqual([])
  })

  it('migrates the experiment envelope without creating a second scene store', () => {
    const savedAt = '2026-09-01T12:00:00.000Z'
    const document = migrateProjectDocument({
      format: 'wright-pascal/1', graph,
      wrightMeta: { name: 'Existing apartment', sourceProjectId: 'legacy-7', savedAt },
    }, [], { references: [{ id: 'ref-1', url: 'https://example.test/ref.jpg', label: 'Warm oak', pinned: true }], decisions: ['keep_wall=true'] })
    expect(document?.meta.name).toBe('Existing apartment')
    expect(document?.meta.sourceProjectId).toBe('legacy-7')
    expect(document?.meta.createdAt).toBe(savedAt)
    expect(document?.references).toHaveLength(1)
    expect(document?.decisions[0]?.statement).toBe('keep_wall=true')
    expect(document?.graph).toBe(graph)
  })

  it('migrates a legacy Wright scene once into Pascal', () => {
    const document = migrateProjectDocument(DEFAULT_SCENE, [], { name: 'Imported apartment' })
    expect(document?.meta.name).toBe('Imported apartment')
    expect(Object.keys(document?.graph.nodes ?? {})).not.toHaveLength(0)
  })

  it('advances the revision and updates domain records atomically', () => {
    const current = createProjectDocument(graph, { name: 'Apartment' })
    const next = updateProjectDocument(current, graph, {
      brief: { targetBudgetEgp: 1_200_000 },
      unresolved: [{ id: 'u1', kind: 'measurement', label: 'Confirm kitchen width', nodeIds: [], createdAt: '2026-09-01T12:00:00.000Z' }],
    }, '2026-09-01T13:00:00.000Z')
    expect(next.graphRevision).toBe(0)
    expect(next.domainRevision).toBe(1)
    expect(next.meta.syncedGraphRevision).toBeUndefined()
    expect(next.brief.targetBudgetEgp).toBe(1_200_000)
    expect(next.unresolved).toHaveLength(1)
    expect(next.meta.updatedAt).toBe('2026-09-01T13:00:00.000Z')
    expect(current.graphRevision).toBe(0)
    expect(current.domainRevision).toBe(0)
  })

  it('keeps graph and domain revisions independent and ignores semantic no-ops', () => {
    const current = createProjectDocument(graph, { name: 'Apartment' })
    const graphOnly = updateProjectDocument(
      current,
      { ...graph },
      {},
      '2026-09-01T13:00:00.000Z',
      { graphChanged: true },
    )
    expect(graphOnly.graphRevision).toBe(1)
    expect(graphOnly.domainRevision).toBe(0)

    const noOp = updateProjectDocument(graphOnly, graphOnly.graph, {
      name: 'Apartment',
      brief: { targetBudgetEgp: null },
      references: [],
    })
    expect(noOp.graphRevision).toBe(1)
    expect(noOp.domainRevision).toBe(0)
  })

  it('commits proposal, approval, specification, and work-package records in one revision', () => {
    const current = createProjectDocument(graph, { name: 'Apartment' })
    const createdAt = '2026-09-01T14:00:00.000Z'
    const next = updateProjectDocument(current, graph, {
      actors: [{ id: 'actor-customer', role: 'customer', displayName: 'Owner', createdAt }],
      proposals: [{
        id: 'proposal-1', title: 'Living room package', summary: 'Replace seating and floor finish',
        status: 'approved', baseGraphRevision: 0, affectedNodeIds: ['zone-living'], operationIds: ['op-1'],
        billDeltaEgp: 42_000, uncertainty: [], createdByActorId: 'actor-customer', createdAt, decidedAt: createdAt,
      }],
      approvals: [{
        id: 'approval-1', subjectType: 'proposal', subjectId: 'proposal-1', status: 'approved',
        graphRevision: 1, actorId: 'actor-customer', createdAt,
      }],
      bindings: [{
        id: 'binding-1', nodeId: 'item-sofa', kind: 'product', status: 'exact', graphRevision: 1,
        label: 'Exact sofa', identity: { manufacturer: 'IKEA', sku: 'sku-1', retailer: 'IKEA Egypt' },
        offer: { priceEgp: 42_000, stock: 'in-stock', asOf: createdAt }, createdAt, updatedAt: createdAt,
      }],
      workPackages: [{
        id: 'package-1', title: 'Living room installation', status: 'draft', graphRevision: 1,
        nodeIds: ['zone-living', 'item-sofa'], bindingIds: ['binding-1'], assignedActorIds: [],
        dependencyPackageIds: [], acceptanceCriteria: ['Installed item matches approved SKU'], createdAt, updatedAt: createdAt,
      }],
    }, createdAt, { graphChanged: true })
    expect(next.graphRevision).toBe(1)
    expect(next.domainRevision).toBe(1)
    expect(next.proposals[0]?.id).toBe('proposal-1')
    expect(next.approvals[0]?.graphRevision).toBe(1)
    expect(next.bindings[0]?.identity?.sku).toBe('sku-1')
    expect(next.workPackages[0]?.bindingIds).toEqual(['binding-1'])
    expect(isProjectDocument(next)).toBe(true)
  })
})
