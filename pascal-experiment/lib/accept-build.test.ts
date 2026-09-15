import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument } from './project-document'
import { wrightToPascal } from './wright-pascal'
import { commitProjectTransaction, previewProjectTransaction } from './project-transaction'
import { buildBindingTransaction } from './bind-design'
import { buildWorkPackageTransaction } from './issue-packages'
import { buildAcceptBuildTransaction, buildAcceptHandoverTransaction } from './accept-build'
import { assembleHandover } from './handover-record'
import type { WrightScene, Vec2 } from './wright-types'

const NOW = '2026-09-02T12:00:00.000Z'
const centroid = (polygon: Vec2[]): Vec2 => [polygon.reduce((s, p) => s + p[0], 0) / polygon.length, polygon.reduce((s, p) => s + p[1], 0) / polygon.length]

describe('governed build & handover acceptance', () => {
  const zone = DEFAULT_SCENE.zones[0]!
  const at = centroid(zone.polygon)
  const scene: WrightScene = {
    ...DEFAULT_SCENE,
    items: [{ id: 'i-sofa', type: 'item', assetKey: 'sofa.x', position: at, rotation: 0, dimensions: { width: 1.4, depth: 0.8, height: 0.8 }, product: { title: 'Sofa', price_egp: 12995, url: '', retailer: 'IKEA' } }],
  }
  const graph = wrightToPascal(scene)
  const base = createProjectDocument(graph, { name: 'Apartment', projectId: 'p1' })
  const bound = commitProjectTransaction(base, buildBindingTransaction(base, { now: NOW }).transaction).document
  const issued = commitProjectTransaction(bound, buildWorkPackageTransaction(bound, { now: NOW }).transaction).document

  it('accepts packages with milestone evidence, unblocking handover', () => {
    const { transaction, acceptedCount } = buildAcceptBuildTransaction(issued, { now: NOW })
    expect(acceptedCount).toBeGreaterThan(0)
    const preview = previewProjectTransaction(issued, transaction)
    expect(preview.errors).toEqual([])

    const accepted = commitProjectTransaction(issued, transaction).document
    expect(accepted.workPackages.every((p) => p.status === 'accepted')).toBe(true)
    expect(accepted.milestones.every((m) => m.status === 'passed' && m.reviewedByActorId)).toBe(true)
    expect(accepted.evidence.length).toBe(accepted.workPackages.length)

    const summary = assembleHandover({
      graphRevision: accepted.graphRevision, bindings: accepted.bindings, issues: accepted.issues,
      changeOrders: accepted.changeOrders, workPackages: accepted.workPackages, handover: accepted.handover,
    })
    expect(summary.readyForAcceptance).toBe(true)
  })

  it('records customer acceptance of the finished home once ready', () => {
    const accepted = commitProjectTransaction(issued, buildAcceptBuildTransaction(issued, { now: NOW }).transaction).document
    const { transaction, ready, finalCostEgp } = buildAcceptHandoverTransaction(accepted, { now: NOW })
    expect(ready).toBe(true)
    expect(finalCostEgp).toBe(12995)
    const preview = previewProjectTransaction(accepted, transaction)
    expect(preview.errors).toEqual([])
    const done = commitProjectTransaction(accepted, transaction).document
    expect(done.handover?.status).toBe('accepted')
    expect(done.handover?.acceptedByActorId).toBeTruthy()
    expect(done.handover?.finalCostEgp).toBe(12995)
  })

  it('is not ready to accept the home before packages are accepted', () => {
    const { ready } = buildAcceptHandoverTransaction(issued, { now: NOW })
    expect(ready).toBe(false)
  })
})
