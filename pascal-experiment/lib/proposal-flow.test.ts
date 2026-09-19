import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useScene } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument, migrateProjectDocument } from './project-document'
import { commitProjectTransaction } from './project-transaction'
import { sceneGraphSnapshot, wrightToPascal } from './wright-pascal'
import { dispatchTools, setToolCatalog } from './wright-tools'
import {
  applyProposal,
  dispatchAskReadOnly,
  proposeToolCalls,
  rejectProposal,
} from './proposal-flow'
import { currentProject, saveProjectTransaction } from './wright-api'

vi.mock('./wright-api', () => ({
  currentProject: vi.fn(),
  saveProjectTransaction: vi.fn(),
}))

const sofa = {
  key: 'sofa.proposal-fixture', name: 'Proposal fixture sofa', category: 'sofa', glb_url: '/assets/sofa.glb',
  dimensions: { width: 2, depth: 0.9, height: 0.8 }, price_egp: 12_000,
  retailer: 'Fixture maker', product_url: 'https://example.test/sofa',
}

function loadScene(withRetainedSofa = false) {
  const scene = structuredClone(DEFAULT_SCENE)
  if (withRetainedSofa) scene.items = [{
    id: 'sofa-1', type: 'item', assetKey: sofa.key, position: [2, 3], rotation: 0,
    dimensions: sofa.dimensions, retained: true, product: {
      title: sofa.name, price_egp: sofa.price_egp, retailer: sofa.retailer, url: sofa.product_url,
    },
  }]
  const graph = wrightToPascal(scene, [sofa])
  useScene.getState().setScene(graph.nodes, graph.rootNodeIds, {
    collections: graph.collections, materials: graph.materials, installedPlugins: graph.installedPlugins,
  })
  useScene.temporal.getState().clear()
  useScene.temporal.getState().resume()
  return graph
}

describe('governed Ask → Propose → Apply flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1 })
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    loadScene()
    setToolCatalog([sofa])
  })

  it('keeps Ask read-only and refuses a mutation before dispatch', () => {
    const before = sceneGraphSnapshot()
    expect(dispatchAskReadOnly([{ name: 'describe_scene', arguments: {} }])[0]).toMatchObject({ ok: true })
    expect(sceneGraphSnapshot()).toEqual(before)
    expect(dispatchAskReadOnly([{ name: 'place_object', arguments: { asset_key: sofa.key } }])[0]).toMatchObject({ ok: false })
    expect(sceneGraphSnapshot()).toEqual(before)
  })

  it('simulates a complete batch in isolation and exposes room, product, and bill evidence', () => {
    const graph = sceneGraphSnapshot()
    const document = createProjectDocument(graph, { name: 'Proposal home', projectId: 'proposal-home' })
    const outcome = proposeToolCalls([
      { name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } },
      { name: 'set_lighting', arguments: { preset: 'evening' } },
    ], document, [sofa])

    expect(outcome.proposal).not.toBeNull()
    expect(sceneGraphSnapshot()).toEqual(graph)
    expect(document.proposals).toEqual([])
    expect(outcome.proposal?.changedNodeIds.length).toBeGreaterThan(0)
    expect(outcome.proposal?.affectedRooms.map((room) => room.id)).toContain('zone_living')
    expect(outcome.proposal?.products[0]).toMatchObject({ assetKey: sofa.key, name: sofa.name, priceEgp: sofa.price_egp, change: 'added' })
    expect(outcome.proposal?.billDeltaEgp).toBe(sofa.price_egp)
    expect(outcome.proposal?.candidateDocument?.proposals[0]?.status).toBe('pending-approval')
  })

  it('rejects a no-op without creating a reviewable transaction', () => {
    const graph = sceneGraphSnapshot()
    const document = createProjectDocument(graph, { name: 'No-op home' })
    const outcome = proposeToolCalls([{ name: 'set_lighting', arguments: { preset: 'soft_diffuse' } }], document)
    expect(outcome.noOp).toBe(true)
    expect(outcome.proposal).toBeNull()
    expect(outcome.error).toContain('no effective change')
    expect(sceneGraphSnapshot()).toEqual(graph)
  })

  it('rejects locally and leaves both graph and document untouched', () => {
    const graph = sceneGraphSnapshot()
    const document = createProjectDocument(graph, { name: 'Reject home' })
    const outcome = proposeToolCalls([{ name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } }], document, [sofa])
    expect(outcome.proposal).not.toBeNull()
    const rejected = rejectProposal(outcome.proposal!)
    expect(rejected.changed).toBe(false)
    expect(sceneGraphSnapshot()).toEqual(graph)
    expect(document.proposals).toEqual([])
  })

  it('shows protected Keep conflicts while previewing the explicit customer approval path', () => {
    const graph = loadScene(true)
    const document = createProjectDocument(graph, { name: 'Protected home', projectId: 'protected-home' })
    const before = sceneGraphSnapshot()
    const outcome = proposeToolCalls([{ name: 'move_object', arguments: { item_ref: 'sofa-1', by: [0.3, 0] } }], document, [sofa])
    expect(outcome.proposal?.protectionConflicts).toEqual([expect.objectContaining({ kind: 'retained-item', ref: 'sofa-1', severity: 'approval' })])
    expect(outcome.proposal?.validationFailures).toEqual([])
    expect(outcome.proposal?.proposedGraph).not.toEqual(before)
    expect(sceneGraphSnapshot()).toEqual(before)
  })

  it('applies only after a successful save, creates one undo checkpoint, and supports redo', async () => {
    const graph = sceneGraphSnapshot()
    const document = createProjectDocument(graph, { name: 'Apply home', projectId: 'apply-home' })
    const outcome = proposeToolCalls([{ name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } }], document, [sofa])
    const proposal = outcome.proposal!
    vi.mocked(currentProject).mockReturnValue(document)
    vi.mocked(saveProjectTransaction).mockResolvedValue({
      document: proposal.candidateDocument!, remote: 'saved', warnings: [], invalidations: [],
      inverse: { transactionId: proposal.id, baseGraphRevision: 1, baseDomainRevision: 1, graph, domain: document as never, changedNodeIds: proposal.changedNodeIds },
    })
    const result = await applyProposal(proposal)
    expect(result.ok).toBe(true)
    expect(saveProjectTransaction).toHaveBeenCalledWith(expect.objectContaining({ graphChange: expect.objectContaining({ changedNodeIds: proposal.changedNodeIds }) }), proposal.proposedGraph, { commitOnOffline: false })
    expect(useScene.temporal.getState().pastStates).toHaveLength(1)
    expect(Object.values(sceneGraphSnapshot().nodes).some((node) => node.type === 'item')).toBe(true)
    useScene.temporal.getState().undo()
    expect(sceneGraphSnapshot()).toEqual(graph)
    useScene.temporal.getState().redo()
    expect(Object.values(sceneGraphSnapshot().nodes).some((node) => node.type === 'item')).toBe(true)

    const savedTransaction = vi.mocked(saveProjectTransaction).mock.calls[0]?.[0]
    const persisted = commitProjectTransaction(document, savedTransaction!, proposal.proposedGraph).document
    const reloaded = migrateProjectDocument(JSON.parse(JSON.stringify(persisted)), [sofa])!
    expect(Object.keys(reloaded.graph.nodes).sort()).toEqual(Object.keys(proposal.proposedGraph.nodes).sort())
    expect(reloaded.proposals[0]?.status).toBe('approved')
    expect(reloaded.approvals[0]?.subjectId).toBe(proposal.id)
  })

  it('rebases a revision-only autosave when persisted and live graphs still exactly match the reviewed base', async () => {
    const graph = sceneGraphSnapshot()
    const document = createProjectDocument(graph, { name: 'No-op autosave home', projectId: 'noop-home' })
    const outcome = proposeToolCalls([{ name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } }], document, [sofa])
    const proposal = outcome.proposal!
    const revisionOnly = { ...document, graphRevision: document.graphRevision + 1 }
    vi.mocked(currentProject).mockReturnValue(revisionOnly)
    vi.mocked(saveProjectTransaction).mockResolvedValue({
      document: proposal.candidateDocument!, remote: 'saved', warnings: [], invalidations: [],
      inverse: { transactionId: proposal.id, baseGraphRevision: 2, baseDomainRevision: 1, graph, domain: revisionOnly as never, changedNodeIds: proposal.changedNodeIds },
    })

    await expect(applyProposal(proposal)).resolves.toMatchObject({ ok: true, remote: 'saved' })
    expect(saveProjectTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ baseGraphRevision: revisionOnly.graphRevision }),
      proposal.proposedGraph,
      { commitOnOffline: false },
    )
  })

  it('keeps the live graph unchanged when save is offline or the proposal is stale', async () => {
    const graph = sceneGraphSnapshot()
    const document = createProjectDocument(graph, { name: 'Failure home', projectId: 'failure-home' })
    const outcome = proposeToolCalls([{ name: 'place_object', arguments: { asset_key: sofa.key, at: 'region:living' } }], document, [sofa])
    const proposal = outcome.proposal!
    vi.mocked(currentProject).mockReturnValue(document)
    vi.mocked(saveProjectTransaction).mockResolvedValue({
      document, remote: 'offline', warnings: [], invalidations: [],
      inverse: { transactionId: proposal.id, baseGraphRevision: 1, baseDomainRevision: 1, graph, domain: document as never, changedNodeIds: proposal.changedNodeIds },
    })
    await expect(applyProposal(proposal)).resolves.toMatchObject({ ok: false, remote: 'offline' })
    expect(sceneGraphSnapshot()).toEqual(graph)

    vi.mocked(currentProject).mockReturnValue({ ...document, graphRevision: 1, graph: proposal.proposedGraph })
    await expect(applyProposal(proposal)).resolves.toMatchObject({ ok: false, error: expect.stringContaining('stale') })
    expect(saveProjectTransaction).toHaveBeenCalledTimes(1)
    expect(sceneGraphSnapshot()).toEqual(graph)
  })
})
