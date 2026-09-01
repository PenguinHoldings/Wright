import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument, isProjectDocument, migrateProjectDocument, updateProjectDocument } from './project-document'
import { wrightToPascal } from './wright-pascal'

describe('wright-project/2 document', () => {
  const graph = wrightToPascal(DEFAULT_SCENE)

  it('creates one typed document around the Pascal graph', () => {
    const document = createProjectDocument(graph, { name: 'Garden apartment', projectId: 'project-4', syncedGraphRevision: 0, legacyBudget: 800_000 })
    expect(isProjectDocument(document)).toBe(true)
    expect(document.format).toBe('wright-project/2')
    expect(document.schemaVersion).toBe(2)
    expect(document.graph).toBe(graph)
    expect(document.brief.targetBudgetEgp).toBe(800_000)
    expect(document.meta.projectId).toBe('project-4')
    expect(document.meta.syncedGraphRevision).toBe(0)
    expect(document.graphRevision).toBe(0)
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
    expect(next.graphRevision).toBe(1)
    expect(next.meta.syncedGraphRevision).toBeUndefined()
    expect(next.brief.targetBudgetEgp).toBe(1_200_000)
    expect(next.unresolved).toHaveLength(1)
    expect(next.meta.updatedAt).toBe('2026-09-01T13:00:00.000Z')
    expect(current.graphRevision).toBe(0)
  })
})
