import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument } from './project-document'
import { wrightToPascal } from './wright-pascal'
import { previewProjectTransaction, commitProjectTransaction } from './project-transaction'
import { projectBindingsBill } from './domain-bill'
import { buildBindingTransaction } from './bind-design'
import type { WrightScene } from './wright-types'

const NOW = '2026-09-02T12:00:00.000Z'

const scene: WrightScene = {
  ...DEFAULT_SCENE,
  items: [
    { id: 'i-sofa', type: 'item', assetKey: 'sofa.rocksjon', position: [1, 1], rotation: 0, dimensions: { width: 1.42, depth: 0.77, height: 0.8 }, product: { title: 'ROCKSJÖN 2-seat sofa', price_egp: 12995, url: 'https://ikea.com/eg/rocksjon', retailer: 'IKEA' } },
    { id: 'i-rug', type: 'item', assetKey: 'rug.plain', position: [2, 2], rotation: 0, dimensions: { width: 2, depth: 1.4, height: 0.02 } },
  ],
}

describe('buildBindingTransaction', () => {
  const graph = wrightToPascal(scene)
  const document = createProjectDocument(graph, { name: 'Apartment', projectId: 'p1' })
  const itemNodeCount = Object.values((graph as unknown as { nodes: Record<string, { metadata?: unknown }> }).nodes)
    .filter((node) => (node.metadata as { wright?: { kind?: string } } | undefined)?.wright?.kind === 'item').length

  it('derives a valid governed transaction that the engine accepts', () => {
    const { transaction, bindingCount } = buildBindingTransaction(document, { now: NOW })
    expect(bindingCount).toBe(2)
    const preview = previewProjectTransaction(document, transaction)
    expect(preview.errors).toEqual([])
    expect(preview.ok).toBe(true)
  })

  it('binds every placed product to real graph nodes on the current revision', () => {
    const { transaction } = buildBindingTransaction(document, { now: NOW })
    const committed = commitProjectTransaction(document, transaction)
    expect(committed.document.bindings).toHaveLength(itemNodeCount)
    expect(committed.document.bindings.every((b) => b.graphRevision === document.graphRevision)).toBe(true)
    const nodeKeys = new Set(Object.keys((graph as unknown as { nodes: Record<string, unknown> }).nodes))
    expect(committed.document.bindings.every((b) => nodeKeys.has(b.nodeId))).toBe(true)
  })

  it('lights up the governed bill with committed value once bound', () => {
    const { transaction } = buildBindingTransaction(document, { now: NOW })
    const committed = commitProjectTransaction(document, transaction)
    const bill = projectBindingsBill(committed.document.bindings)
    expect(bill.committedTotalEgp).toBe(12995) // priced sofa only; the rug is unresolved
    expect(bill.counts.exact).toBe(1)
    expect(bill.counts.unresolved).toBe(1)
  })

  it('reuses an existing customer actor instead of creating a duplicate', () => {
    const withActor = { ...document, actors: [{ id: 'actor-owner', role: 'customer' as const, displayName: 'Owner', createdAt: NOW }] }
    const { transaction } = buildBindingTransaction(withActor, { now: NOW })
    expect(transaction.actorId).toBe('actor-owner')
    expect(transaction.operations.some((op) => op.kind === 'put' && op.collection === 'actors')).toBe(false)
  })
})
