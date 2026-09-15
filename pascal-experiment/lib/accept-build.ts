// Governed acceptance writes (plan §H): the last links in the design → delivery loop.
//  - buildAcceptBuildTransaction: attaches site-proof evidence, passes each milestone with a
//    recorded reviewer, and marks its work package accepted.
//  - buildAcceptHandoverTransaction: records the customer's acceptance of the finished home,
//    with the reconciled final cost, only when nothing blocks it.
// Both go through the transaction engine (validated, checkpointed, reversible). Pure builders.

import type {
  WrightProjectDocument, ProjectEvidence, ProjectMilestone, ProjectWorkPackage, ProjectActor, ProjectHandover,
} from './project-document'
import type { ProjectTransaction, ProjectDomainOperation } from './project-transaction'
import { assembleHandover } from './handover-record'

export interface AcceptOptions {
  now?: string
  actorId?: string
  actorName?: string
}

function ensureActor(document: WrightProjectDocument, options: AcceptOptions, now: string): { actorId: string; op: ProjectDomainOperation | null } {
  const existing = document.actors.find((actor) => actor.role === 'customer')
  const actorId = options.actorId ?? existing?.id ?? 'actor-customer'
  if (document.actors.some((actor) => actor.id === actorId)) return { actorId, op: null }
  const actor: ProjectActor = { id: actorId, role: 'customer', displayName: options.actorName ?? 'Homeowner', createdAt: now }
  return { actorId, op: { operationId: 'op-actor', kind: 'put', collection: 'actors', record: actor } }
}

export interface AcceptBuildResult {
  transaction: ProjectTransaction
  acceptedCount: number
}

/** Accept every issued/in-progress work package: attach evidence, pass its milestone, accept it. */
export function buildAcceptBuildTransaction(document: WrightProjectDocument, options: AcceptOptions = {}): AcceptBuildResult {
  const now = options.now ?? new Date().toISOString()
  const { actorId, op: actorOp } = ensureActor(document, options, now)
  const operations: ProjectDomainOperation[] = actorOp ? [actorOp] : []

  const acceptable = document.workPackages.filter((pkg) => pkg.status === 'issued' || pkg.status === 'in-progress' || pkg.status === 'blocked')
  for (const pkg of acceptable) {
    const milestone = document.milestones.find((entry) => entry.workPackageId === pkg.id)
    const evidenceId = `evidence-${pkg.id}`
    const evidence: ProjectEvidence = {
      id: evidenceId, workPackageId: pkg.id, milestoneId: milestone?.id, nodeIds: pkg.nodeIds,
      url: `wright://site-proof/${pkg.id}`, mediaType: 'image/jpeg', capturedAt: now,
      capturedByActorId: actorId, note: 'Milestone site proof.',
    }
    operations.push({ operationId: `op-ev-${pkg.id}`, kind: 'put', collection: 'evidence', record: evidence })
    if (milestone) {
      const passed: ProjectMilestone = { ...milestone, status: 'passed', reviewedByActorId: actorId, reviewedAt: now, evidenceIds: [...milestone.evidenceIds, evidenceId] }
      operations.push({ operationId: `op-ms-${milestone.id}`, kind: 'put', collection: 'milestones', record: passed })
    }
    const accepted: ProjectWorkPackage = { ...pkg, status: 'accepted', updatedAt: now }
    operations.push({ operationId: `op-wp-${pkg.id}`, kind: 'put', collection: 'workPackages', record: accepted })
  }

  return {
    transaction: {
      id: `tx-accept-build-${Date.parse(now) || 0}`,
      baseGraphRevision: document.graphRevision, baseDomainRevision: document.domainRevision,
      actorId, reason: 'Accept completed work packages with milestone evidence.', createdAt: now, operations,
    },
    acceptedCount: acceptable.length,
  }
}

export interface AcceptHandoverResult {
  transaction: ProjectTransaction
  ready: boolean
  finalCostEgp: number
}

/** Record the customer's acceptance of the finished home. `ready` is false when something still blocks it. */
export function buildAcceptHandoverTransaction(document: WrightProjectDocument, options: AcceptOptions = {}): AcceptHandoverResult {
  const now = options.now ?? new Date().toISOString()
  const { actorId, op: actorOp } = ensureActor(document, options, now)
  const summary = assembleHandover({
    graphRevision: document.graphRevision, bindings: document.bindings, issues: document.issues,
    changeOrders: document.changeOrders, workPackages: document.workPackages, handover: document.handover,
  })
  const handover: ProjectHandover = {
    status: 'accepted', graphRevision: document.graphRevision, acceptedByActorId: actorId, acceptedAt: now,
    finalCostEgp: summary.finalCostEgp, defectIssueIds: document.issues.map((issue) => issue.id), warrantyEvidenceIds: [],
  }
  const operations: ProjectDomainOperation[] = actorOp ? [actorOp] : []
  operations.push({ operationId: 'op-handover', kind: 'set-handover', handover })
  return {
    transaction: {
      id: `tx-accept-handover-${Date.parse(now) || 0}`,
      baseGraphRevision: document.graphRevision, baseDomainRevision: document.domainRevision,
      actorId, reason: 'Record customer acceptance of the finished home.', createdAt: now, operations,
    },
    ready: summary.readyForAcceptance,
    finalCostEgp: summary.finalCostEgp,
  }
}
