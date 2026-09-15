import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE } from './default-scene'
import { createProjectDocument, type WrightProjectDocument } from './project-document'
import { wrightToPascal } from './wright-pascal'
import { commitProjectTransaction, previewProjectTransaction } from './project-transaction'
import type { ProjectTransaction } from './project-transaction'
import { buildBindingTransaction } from './bind-design'
import { buildWorkPackageTransaction } from './issue-packages'
import {
  acceptIssueAsIs,
  acceptQuote,
  addMilestoneEvidence,
  assignContractor,
  createChangeOrder,
  decideChangeOrder,
  decideSubstitution,
  expireQuote,
  markSubstitutionApplied,
  placeOrder,
  raiseIssue,
  receiveQuote,
  rejectQuote,
  requestQuote,
  requestSubstitution,
  resolveIssue,
  reviewIssue,
  reviewMilestone,
  submitHandoverForReview,
  transitionOrder,
} from './commerce-operations'
import type { WrightScene, Vec2 } from './wright-types'

const NOW = '2026-09-14T12:00:00.000Z'

function centroid(polygon: Vec2[]): Vec2 {
  const x = polygon.reduce((sum, p) => sum + p[0], 0) / polygon.length
  const y = polygon.reduce((sum, p) => sum + p[1], 0) / polygon.length
  return [x, y]
}

function boundDocument(): WrightProjectDocument {
  const zone = DEFAULT_SCENE.zones[0]!
  const at = centroid(zone.polygon)
  const scene: WrightScene = {
    ...DEFAULT_SCENE,
    items: [
      { id: 'i-sofa', type: 'item', assetKey: 'sofa.rocksjon', position: at, rotation: 0, dimensions: { width: 1.4, depth: 0.8, height: 0.8 }, product: { title: 'ROCKSJÖN sofa', price_egp: 12995, url: '', retailer: 'IKEA' } },
      { id: 'i-rug', type: 'item', assetKey: 'rug.plain', position: at, rotation: 0, dimensions: { width: 2, depth: 1.4, height: 0.02 }, product: { title: 'Wool rug', price_egp: 4500, url: '', retailer: 'IKEA' } },
    ],
  }
  const base = createProjectDocument(wrightToPascal(scene), { name: 'Apartment', projectId: 'p1' })
  const bound = commitProjectTransaction(base, buildBindingTransaction(base, { now: NOW }).transaction).document
  return commitProjectTransaction(bound, buildWorkPackageTransaction(bound, { now: NOW }).transaction).document
}

function commit(doc: WrightProjectDocument, tx: ProjectTransaction): WrightProjectDocument {
  return commitProjectTransaction(doc, tx).document
}

describe('commerce operations', () => {
  it('runs substitution request → approve → apply with an audit trail', () => {
    let doc = boundDocument()
    const [from, to] = doc.bindings.map((b) => b.id)
    const audits = doc.auditEvents.length

    const req = requestSubstitution(doc, { fromBindingId: from!, toBindingId: to!, reason: 'Rug sheds; swap in flatweave.', costDeltaEgp: -1500, now: NOW })
    expect(previewProjectTransaction(doc, req.transaction).ok).toBe(true)
    doc = commit(doc, req.transaction)
    expect(doc.substitutions[0]).toMatchObject({ status: 'proposed' })

    const dec = decideSubstitution(doc, { substitutionId: req.id, decision: 'approve', note: 'Owner approved.', now: NOW })
    doc = commit(doc, dec.transaction)
    expect(doc.substitutions[0]?.status).toBe('approved')
    expect(doc.approvals.some((a) => a.subjectType === 'substitution' && a.status === 'approved')).toBe(true)

    doc = commit(doc, markSubstitutionApplied(doc, { substitutionId: req.id, now: NOW }).transaction)
    expect(doc.substitutions[0]?.status).toBe('applied')
    expect(doc.auditEvents.length).toBeGreaterThan(audits)
  })

  it('rejects substitution misuse: self-swap, unknown bindings, double decision, early apply', () => {
    const doc = boundDocument()
    const [from, to] = doc.bindings.map((b) => b.id)
    expect(() => requestSubstitution(doc, { fromBindingId: from!, toBindingId: from!, reason: 'x', now: NOW })).toThrow()
    expect(() => requestSubstitution(doc, { fromBindingId: 'nope', toBindingId: to!, reason: 'x', now: NOW })).toThrow()

    const req = requestSubstitution(doc, { fromBindingId: from!, toBindingId: to!, reason: 'x', now: NOW })
    const proposed = commit(doc, req.transaction)
    expect(() => markSubstitutionApplied(proposed, { substitutionId: req.id, now: NOW })).toThrow(/only approved/)
    const decided = commit(proposed, decideSubstitution(proposed, { substitutionId: req.id, decision: 'reject', now: NOW }).transaction)
    expect(decided.substitutions[0]?.status).toBe('rejected')
    expect(() => decideSubstitution(decided, { substitutionId: req.id, decision: 'approve', now: NOW })).toThrow(/only proposed/)
  })

  it('refuses an applied substitution without an approval record at preview', () => {
    const doc = boundDocument()
    const [from, to] = doc.bindings.map((b) => b.id)
    const preview = previewProjectTransaction(doc, {
      id: 'tx-sneaky', baseGraphRevision: doc.graphRevision, baseDomainRevision: doc.domainRevision,
      actorId: 'actor-customer', reason: 'sneak', createdAt: NOW,
      operations: [{
        operationId: 'op-1', kind: 'put', collection: 'substitutions',
        record: { id: 'sub-sneaky', fromBindingId: from!, toBindingId: to!, status: 'applied', baseGraphRevision: doc.graphRevision, reason: 'x', costDeltaEgp: null, scheduleDeltaDays: null, createdAt: NOW },
      }],
    })
    expect(preview.ok).toBe(false)
    expect(preview.errors.map((e) => e.code)).toContain('DECISION_EVIDENCE_MISSING')
  })

  it('walks quote request → receive → accept and orders from the accepted quote', () => {
    let doc = boundDocument()
    const bindingIds = doc.bindings.map((b) => b.id)
    const req = requestQuote(doc, { bindingIds, supplierName: 'IKEA Egypt', now: NOW })
    doc = commit(doc, req.transaction)
    expect(doc.quotes[0]).toMatchObject({ status: 'requested', subtotalEgp: null })
    expect(() => acceptQuote(doc, { quoteId: req.id, now: NOW })).toThrow(/only received quotes can be accepted/)

    doc = commit(doc, receiveQuote(doc, { quoteId: req.id, subtotalEgp: 17495, validUntil: '2026-10-14', now: NOW }).transaction)
    doc = commit(doc, acceptQuote(doc, { quoteId: req.id, now: NOW }).transaction)
    expect(doc.quotes[0]?.status).toBe('accepted')

    const order = placeOrder(doc, { quoteId: req.id, totalEgp: 17495, now: NOW })
    expect(order.transaction.operations.some((o) => o.kind === 'put' && o.collection === 'actors')).toBe(false) // supplier reused
    doc = commit(doc, order.transaction)
    for (const to of ['placed', 'confirmed', 'partially-delivered', 'delivered'] as const) {
      doc = commit(doc, transitionOrder(doc, { orderId: order.id, to, now: NOW }).transaction)
    }
    expect(doc.orders[0]?.status).toBe('delivered')
    expect(() => transitionOrder(doc, { orderId: order.id, to: 'cancelled', now: NOW })).toThrow(/cannot move/)
  })

  it('rejects and expires quotes, and refuses orders from unaccepted quotes', () => {
    let doc = boundDocument()
    const bindingIds = doc.bindings.map((b) => b.id)
    const q1 = requestQuote(doc, { bindingIds, now: NOW })
    doc = commit(doc, q1.transaction)
    doc = commit(doc, rejectQuote(doc, { quoteId: q1.id, now: NOW }).transaction)
    expect(doc.quotes.find((q) => q.id === q1.id)?.status).toBe('rejected')

    const q2 = requestQuote(doc, { bindingIds, now: NOW })
    doc = commit(doc, q2.transaction)
    doc = commit(doc, expireQuote(doc, { quoteId: q2.id, now: NOW }).transaction)
    expect(doc.quotes.find((q) => q.id === q2.id)?.status).toBe('expired')
    expect(() => placeOrder(doc, { quoteId: q2.id, now: NOW })).toThrow(/only accepted/)
  })

  it('assigns a contractor to an issued package', () => {
    let doc = boundDocument()
    const pkg = doc.workPackages[0]!
    const { transaction, contractorActorId } = assignContractor(doc, { workPackageId: pkg.id, contractorName: 'Cairo Fit-Out Co.', now: NOW })
    expect(previewProjectTransaction(doc, transaction).ok).toBe(true)
    doc = commit(doc, transaction)
    expect(doc.workPackages[0]?.assignedActorIds).toContain(contractorActorId)
    expect(doc.actors.find((a) => a.id === contractorActorId)?.role).toBe('contractor')
  })

  it('runs issue → change order → approval and milestone evidence → pass', () => {
    let doc = boundDocument()
    const pkg = doc.workPackages[0]!
    const milestone = doc.milestones[0]!

    const issue = raiseIssue(doc, { title: 'Soffit level off by 2cm', severity: 'medium', workPackageId: pkg.id, now: NOW })
    doc = commit(doc, issue.transaction)
    doc = commit(doc, reviewIssue(doc, { issueId: issue.id, now: NOW }).transaction)
    expect(doc.issues[0]?.status).toBe('in-review')

    const co = createChangeOrder(doc, { description: 'Re-level soffit', costDeltaEgp: 1800, issueId: issue.id, now: NOW })
    doc = commit(doc, co.transaction)
    doc = commit(doc, decideChangeOrder(doc, { changeOrderId: co.id, decision: 'approve', now: NOW }).transaction)
    expect(doc.changeOrders[0]?.status).toBe('approved')

    const ev = addMilestoneEvidence(doc, { milestoneId: milestone.id, url: 'https://cdn/ev1.jpg', mediaType: 'image/jpeg', now: NOW })
    doc = commit(doc, ev.transaction)
    doc = commit(doc, reviewMilestone(doc, { milestoneId: milestone.id, verdict: 'pass', reviewerName: 'Site engineer', now: NOW }).transaction)
    expect(doc.milestones[0]).toMatchObject({ status: 'passed' })
    expect(doc.milestones[0]?.reviewedByActorId).toBeTruthy()
    expect(() => reviewMilestone(doc, { milestoneId: milestone.id, verdict: 'fail', now: NOW })).toThrow(/only milestones ready/)
  })

  it('resolves and accepts issues as-is, and submits handover with exceptions', () => {
    let doc = boundDocument()
    const r1 = raiseIssue(doc, { title: 'Paint touch-up', severity: 'low', now: NOW })
    doc = commit(doc, r1.transaction)
    doc = commit(doc, resolveIssue(doc, { issueId: r1.id, now: NOW }).transaction)
    expect(doc.issues[0]).toMatchObject({ status: 'resolved' })

    const r2 = raiseIssue(doc, { title: 'Hairline grout crack', severity: 'low', now: NOW })
    doc = commit(doc, r2.transaction)
    doc = commit(doc, acceptIssueAsIs(doc, { issueId: r2.id, now: NOW }).transaction)

    const ho = submitHandoverForReview(doc, { defectIssueIds: [r2.id], finalCostEgp: 912500, now: NOW })
    expect(previewProjectTransaction(doc, ho.transaction).ok).toBe(true)
    doc = commit(doc, ho.transaction)
    expect(doc.handover).toMatchObject({ status: 'ready-for-review', finalCostEgp: 912500, defectIssueIds: [r2.id] })
  })
})
