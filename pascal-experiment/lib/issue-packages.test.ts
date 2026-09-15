import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument } from './project-document'
import { wrightToPascal } from './wright-pascal'
import { previewProjectTransaction, commitProjectTransaction } from './project-transaction'
import { buildBindingTransaction } from './bind-design'
import { buildWorkPackageTransaction } from './issue-packages'
import { assembleHandover } from './handover-record'
import type { WrightScene, Vec2 } from './wright-types'

const NOW = '2026-09-02T12:00:00.000Z'

function centroid(polygon: Vec2[]): Vec2 {
  const x = polygon.reduce((sum, p) => sum + p[0], 0) / polygon.length
  const y = polygon.reduce((sum, p) => sum + p[1], 0) / polygon.length
  return [x, y]
}

describe('buildWorkPackageTransaction', () => {
  const zone = DEFAULT_SCENE.zones[0]!
  const at = centroid(zone.polygon)
  const scene: WrightScene = {
    ...DEFAULT_SCENE,
    items: [
      { id: 'i-sofa', type: 'item', assetKey: 'sofa.rocksjon', position: at, rotation: 0, dimensions: { width: 1.4, depth: 0.8, height: 0.8 }, product: { title: 'ROCKSJÖN sofa', price_egp: 12995, url: '', retailer: 'IKEA' } },
      { id: 'i-rug', type: 'item', assetKey: 'rug.plain', position: at, rotation: 0, dimensions: { width: 2, depth: 1.4, height: 0.02 }, product: { title: 'Wool rug', price_egp: 4500, url: '', retailer: 'IKEA' } },
    ],
  }
  const graph = wrightToPascal(scene)
  const base = createProjectDocument(graph, { name: 'Apartment', projectId: 'p1' })
  // Bind first so real bindings exist for packages to reference.
  const bound = commitProjectTransaction(base, buildBindingTransaction(base, { now: NOW }).transaction).document

  it('issues packages that the engine accepts and that reference real bindings', () => {
    const { transaction, packageCount } = buildWorkPackageTransaction(bound, { now: NOW })
    expect(packageCount).toBeGreaterThan(0)
    const preview = previewProjectTransaction(bound, transaction)
    expect(preview.errors).toEqual([])
    expect(preview.ok).toBe(true)

    const committed = commitProjectTransaction(bound, transaction)
    expect(committed.document.workPackages.length).toBe(packageCount)
    expect(committed.document.workPackages.every((p) => p.status === 'issued')).toBe(true)
    const bindingIds = new Set(bound.bindings.map((b) => b.id))
    expect(committed.document.workPackages.every((p) => p.bindingIds.every((id) => bindingIds.has(id)))).toBe(true)
    // nodeIds are real graph keys
    const nodeKeys = new Set(Object.keys((graph as unknown as { nodes: Record<string, unknown> }).nodes))
    expect(committed.document.workPackages.every((p) => p.nodeIds.every((id) => nodeKeys.has(id)))).toBe(true)
  })

  it('feeds the handover package count once issued', () => {
    const committed = commitProjectTransaction(bound, buildWorkPackageTransaction(bound, { now: NOW }).transaction)
    const summary = assembleHandover({
      graphRevision: committed.document.graphRevision,
      bindings: committed.document.bindings,
      issues: committed.document.issues,
      changeOrders: committed.document.changeOrders,
      workPackages: committed.document.workPackages,
      handover: committed.document.handover,
    })
    expect(summary.packagesTotal).toBe(committed.document.workPackages.length)
    expect(summary.finalCostEgp).toBeGreaterThan(0)
  })
})
