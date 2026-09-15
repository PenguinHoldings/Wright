// Governed commerce and build-domain operations (HANDOFF step 6).
//
// Every operation builds a ProjectTransaction — never mutates — naming the actor and base
// revisions; commit appends the audit event automatically. Status flows are enforced here
// (illegal transitions throw); document integrity (refs, approvals, actors) is enforced by
// preview/commit in project-transaction.ts. Pure builders, same pattern as bind-design.ts
// and issue-packages.ts.

import type {
  ProjectActor,
  ProjectActorRole,
  ProjectApproval,
  ProjectChangeOrder,
  ProjectEvidence,
  ProjectIssue,
  ProjectMilestone,
  ProjectOrder,
  ProjectQuote,
  ProjectSubstitution,
  WrightProjectDocument,
} from './project-document'
import type { ProjectDomainOperation, ProjectTransaction } from './project-transaction'

type PutOp = Extract<ProjectDomainOperation, { kind: 'put' }>
type HandoverOp = Extract<ProjectDomainOperation, { kind: 'set-handover' }>
type NewOperation = (Omit<PutOp, 'operationId'> | Omit<HandoverOp, 'operationId'>) & { operationId?: string }

let seq = 0
const nid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${seq++}`

interface Ctx {
  document: WrightProjectDocument
  now: string
  operations: ProjectDomainOperation[]
  opSeq: number
}

function ctxFor(document: WrightProjectDocument, now?: string): Ctx {
  return { document, now: now ?? new Date().toISOString(), operations: [], opSeq: 0 }
}

function op(ctx: Ctx, operation: NewOperation): void {
  ctx.operations.push({ operationId: operation.operationId ?? `op-${ctx.opSeq++}`, ...operation } as ProjectDomainOperation)
}

/** Put an actor when the document does not have it yet; returns the actor id. */
function ensureActor(ctx: Ctx, id: string | undefined, role: ProjectActorRole, displayName: string): string {
  const actorId = id ?? nid(`actor-${role}`)
  if (!ctx.document.actors.some((actor) => actor.id === actorId)) {
    const actor: ProjectActor = { id: actorId, role, displayName, createdAt: ctx.now }
    op(ctx, { kind: 'put', collection: 'actors', record: actor })
  }
  return actorId
}

function customerActor(ctx: Ctx, actorId?: string): string {
  const existing = ctx.document.actors.find((actor) => actor.role === 'customer')
  return ensureActor(ctx, actorId ?? existing?.id ?? 'actor-customer', 'customer', 'Homeowner')
}

function assemble(ctx: Ctx, txId: string, actorId: string, reason: string): ProjectTransaction {
  return {
    id: txId,
    baseGraphRevision: ctx.document.graphRevision,
    baseDomainRevision: ctx.document.domainRevision,
    actorId,
    reason,
    createdAt: ctx.now,
    operations: ctx.operations,
  }
}

function need<T>(value: T | undefined, message: string): T {
  if (!value) throw new Error(message)
  return value
}

// --- Substitutions -----------------------------------------------------------

export interface SubstitutionInput {
  fromBindingId: string
  toBindingId: string
  reason: string
  costDeltaEgp?: number | null
  scheduleDeltaDays?: number | null
  actorId?: string
  id?: string
  now?: string
}

export function requestSubstitution(document: WrightProjectDocument, input: SubstitutionInput) {
  const ctx = ctxFor(document, input.now)
  const bindings = new Set(document.bindings.map((binding) => binding.id))
  if (!bindings.has(input.fromBindingId) || !bindings.has(input.toBindingId)) {
    throw new Error(`Substitution must reference two existing bindings: ${input.fromBindingId} → ${input.toBindingId}.`)
  }
  if (input.fromBindingId === input.toBindingId) throw new Error('Substitution cannot replace a binding with itself.')
  const actorId = customerActor(ctx, input.actorId)
  const id = input.id ?? nid('sub')
  const substitution: ProjectSubstitution = {
    id,
    fromBindingId: input.fromBindingId,
    toBindingId: input.toBindingId,
    status: 'proposed',
    baseGraphRevision: document.graphRevision,
    reason: input.reason,
    costDeltaEgp: input.costDeltaEgp ?? null,
    scheduleDeltaDays: input.scheduleDeltaDays ?? null,
    createdAt: ctx.now,
  }
  op(ctx, { kind: 'put', collection: 'substitutions', record: substitution })
  return { transaction: assemble(ctx, `tx-${id}`, actorId, `Request substitution ${input.fromBindingId} → ${input.toBindingId}.`), id }
}

export function decideSubstitution(
  document: WrightProjectDocument,
  input: { substitutionId: string; decision: 'approve' | 'reject'; note?: string; actorId?: string; approvalId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const current = need(document.substitutions.find((s) => s.id === input.substitutionId), `Unknown substitution ${input.substitutionId}.`)
  if (current.status !== 'proposed') throw new Error(`Substitution ${current.id} is ${current.status}; only proposed substitutions can be decided.`)
  const actorId = customerActor(ctx, input.actorId)
  const status = input.decision === 'approve' ? 'approved' : 'rejected'
  op(ctx, { kind: 'put', collection: 'substitutions', record: { ...current, status } })
  const approval: ProjectApproval = {
    id: input.approvalId ?? nid('approval'),
    subjectType: 'substitution',
    subjectId: current.id,
    status: input.decision === 'approve' ? 'approved' : 'rejected',
    graphRevision: document.graphRevision,
    actorId,
    note: input.note,
    createdAt: ctx.now,
  }
  op(ctx, { kind: 'put', collection: 'approvals', record: approval })
  return { transaction: assemble(ctx, `tx-${current.id}-${status}`, actorId, `${status === 'approved' ? 'Approve' : 'Reject'} substitution ${current.id}.`), approvalId: approval.id }
}

export function markSubstitutionApplied(
  document: WrightProjectDocument,
  input: { substitutionId: string; actorId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const current = need(document.substitutions.find((s) => s.id === input.substitutionId), `Unknown substitution ${input.substitutionId}.`)
  if (current.status !== 'approved') throw new Error(`Substitution ${current.id} is ${current.status}; only approved substitutions can be applied.`)
  const actorId = customerActor(ctx, input.actorId)
  op(ctx, { kind: 'put', collection: 'substitutions', record: { ...current, status: 'applied' } })
  return { transaction: assemble(ctx, `tx-${current.id}-applied`, actorId, `Apply substitution ${current.id}.`) }
}

// --- Quotes ------------------------------------------------------------------

function quoteOf(document: WrightProjectDocument, quoteId: string): ProjectQuote {
  return need(document.quotes.find((q) => q.id === quoteId), `Unknown quote ${quoteId}.`)
}

export function requestQuote(
  document: WrightProjectDocument,
  input: { bindingIds: string[]; supplierActorId?: string; supplierName?: string; actorId?: string; id?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const bindings = new Set(document.bindings.map((binding) => binding.id))
  for (const id of input.bindingIds) if (!bindings.has(id)) throw new Error(`Quote references missing binding ${id}.`)
  const supplierActorId = ensureActor(ctx, input.supplierActorId, 'supplier', input.supplierName ?? 'Supplier')
  const actorId = customerActor(ctx, input.actorId)
  const id = input.id ?? nid('quote')
  const quote: ProjectQuote = {
    id, supplierActorId, status: 'requested', graphRevision: document.graphRevision,
    bindingIds: [...input.bindingIds], subtotalEgp: null, deliveryEgp: null, installationEgp: null, taxEgp: null,
    createdAt: ctx.now,
  }
  op(ctx, { kind: 'put', collection: 'quotes', record: quote })
  return { transaction: assemble(ctx, `tx-${id}`, actorId, `Request supplier quote ${id}.`), id }
}

export function receiveQuote(
  document: WrightProjectDocument,
  input: { quoteId: string; subtotalEgp: number; deliveryEgp?: number | null; installationEgp?: number | null; taxEgp?: number | null; validUntil?: string; actorId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const current = quoteOf(document, input.quoteId)
  if (current.status !== 'requested') throw new Error(`Quote ${current.id} is ${current.status}; only requested quotes can be received.`)
  const actorId = customerActor(ctx, input.actorId)
  op(ctx, {
    kind: 'put', collection: 'quotes',
    record: {
      ...current, status: 'received', subtotalEgp: input.subtotalEgp,
      deliveryEgp: input.deliveryEgp ?? null, installationEgp: input.installationEgp ?? null,
      taxEgp: input.taxEgp ?? null, validUntil: input.validUntil,
    },
  })
  return { transaction: assemble(ctx, `tx-${current.id}-received`, actorId, `Record received quote ${current.id}.`) }
}

function setQuoteStatus(
  document: WrightProjectDocument, quoteId: string, from: ProjectQuote['status'][], to: ProjectQuote['status'], verb: string, actorId?: string, now?: string,
) {
  const ctx = ctxFor(document, now)
  const current = quoteOf(document, quoteId)
  if (!from.includes(current.status)) throw new Error(`Quote ${current.id} is ${current.status}; only ${from.join(' or ')} quotes can be ${verb}ed.`)
  const actor = customerActor(ctx, actorId)
  op(ctx, { kind: 'put', collection: 'quotes', record: { ...current, status: to } })
  return { transaction: assemble(ctx, `tx-${current.id}-${to}`, actor, `${verb[0]?.toUpperCase()}${verb.slice(1)} quote ${current.id}.`) }
}

export const acceptQuote = (document: WrightProjectDocument, input: { quoteId: string; actorId?: string; now?: string }) =>
  setQuoteStatus(document, input.quoteId, ['received'], 'accepted', 'accept', input.actorId, input.now)
export const rejectQuote = (document: WrightProjectDocument, input: { quoteId: string; actorId?: string; now?: string }) =>
  setQuoteStatus(document, input.quoteId, ['requested', 'received'], 'rejected', 'reject', input.actorId, input.now)
export const expireQuote = (document: WrightProjectDocument, input: { quoteId: string; actorId?: string; now?: string }) =>
  setQuoteStatus(document, input.quoteId, ['requested', 'received'], 'expired', 'expire', input.actorId, input.now)

// --- Orders ------------------------------------------------------------------

const ORDER_FLOW: Record<ProjectOrder['status'], ProjectOrder['status'][]> = {
  draft: ['placed', 'cancelled'],
  placed: ['confirmed', 'cancelled'],
  confirmed: ['partially-delivered', 'cancelled'],
  'partially-delivered': ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
}

export function placeOrder(
  document: WrightProjectDocument,
  input: { quoteId?: string; supplierActorId?: string; supplierName?: string; bindingIds?: string[]; totalEgp?: number | null; actorId?: string; id?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  let supplierActorId = input.supplierActorId
  let bindingIds = input.bindingIds ?? []
  if (input.quoteId) {
    const quote = quoteOf(document, input.quoteId)
    if (quote.status !== 'accepted') throw new Error(`Quote ${quote.id} is ${quote.status}; only accepted quotes can be ordered.`)
    supplierActorId = quote.supplierActorId
    bindingIds = quote.bindingIds
  }
  const supplier = ensureActor(ctx, supplierActorId, 'supplier', input.supplierName ?? 'Supplier')
  const actorId = customerActor(ctx, input.actorId)
  const bindings = new Set(document.bindings.map((binding) => binding.id))
  for (const id of bindingIds) if (!bindings.has(id)) throw new Error(`Order references missing binding ${id}.`)
  const id = input.id ?? nid('order')
  const order: ProjectOrder = {
    id, quoteId: input.quoteId, supplierActorId: supplier, status: 'draft',
    graphRevision: document.graphRevision, bindingIds: [...bindingIds],
    totalEgp: input.totalEgp ?? null, createdAt: ctx.now, updatedAt: ctx.now,
  }
  op(ctx, { kind: 'put', collection: 'orders', record: order })
  return { transaction: assemble(ctx, `tx-${id}`, actorId, `Place order ${id}.`), id }
}

export function transitionOrder(
  document: WrightProjectDocument,
  input: { orderId: string; to: ProjectOrder['status']; actorId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const current = need(document.orders.find((o) => o.id === input.orderId), `Unknown order ${input.orderId}.`)
  if (!ORDER_FLOW[current.status].includes(input.to)) {
    throw new Error(`Order ${current.id} cannot move ${current.status} → ${input.to}.`)
  }
  const actorId = customerActor(ctx, input.actorId)
  op(ctx, { kind: 'put', collection: 'orders', record: { ...current, status: input.to, updatedAt: ctx.now } })
  return { transaction: assemble(ctx, `tx-${current.id}-${input.to}`, actorId, `Move order ${current.id} to ${input.to}.`) }
}

// --- Contractor assignment ----------------------------------------------------

export function assignContractor(
  document: WrightProjectDocument,
  input: { workPackageId: string; contractorActorId?: string; contractorName?: string; actorId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const current = need(document.workPackages.find((p) => p.id === input.workPackageId), `Unknown work package ${input.workPackageId}.`)
  const contractor = ensureActor(ctx, input.contractorActorId, 'contractor', input.contractorName ?? 'Contractor')
  const actorId = customerActor(ctx, input.actorId)
  op(ctx, {
    kind: 'put', collection: 'workPackages',
    record: {
      ...current,
      assignedActorIds: [...new Set([...current.assignedActorIds, contractor])],
      updatedAt: ctx.now,
    },
  })
  return { transaction: assemble(ctx, `tx-${current.id}-assign`, actorId, `Assign contractor to ${current.id}.`), contractorActorId: contractor }
}

// --- Issues -------------------------------------------------------------------

export function raiseIssue(
  document: WrightProjectDocument,
  input: { title: string; severity: ProjectIssue['severity']; workPackageId?: string; nodeIds?: string[]; evidenceIds?: string[]; ownerActorId?: string; actorId?: string; id?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  if (input.workPackageId && !document.workPackages.some((p) => p.id === input.workPackageId)) {
    throw new Error(`Issue references missing work package ${input.workPackageId}.`)
  }
  const actorId = customerActor(ctx, input.actorId)
  const id = input.id ?? nid('issue')
  const issue: ProjectIssue = {
    id, title: input.title, status: 'open', severity: input.severity,
    graphRevision: document.graphRevision, workPackageId: input.workPackageId,
    nodeIds: input.nodeIds ?? [], evidenceIds: input.evidenceIds ?? [],
    ownerActorId: input.ownerActorId, createdAt: ctx.now,
  }
  op(ctx, { kind: 'put', collection: 'issues', record: issue })
  return { transaction: assemble(ctx, `tx-${id}`, actorId, `Raise issue ${id}.`), id }
}

function setIssueStatus(
  document: WrightProjectDocument, issueId: string, from: ProjectIssue['status'][], to: ProjectIssue['status'], verb: string, actorId?: string, now?: string,
) {
  const ctx = ctxFor(document, now)
  const current = need(document.issues.find((i) => i.id === issueId), `Unknown issue ${issueId}.`)
  if (!from.includes(current.status)) throw new Error(`Issue ${current.id} is ${current.status}; cannot ${verb} from here.`)
  const actor = customerActor(ctx, actorId)
  const next: ProjectIssue = { ...current, status: to }
  if (to === 'resolved') next.resolvedAt = ctx.now
  op(ctx, { kind: 'put', collection: 'issues', record: next })
  return { transaction: assemble(ctx, `tx-${current.id}-${to}`, actor, `${verb} issue ${current.id}.`) }
}

export const reviewIssue = (document: WrightProjectDocument, input: { issueId: string; actorId?: string; now?: string }) =>
  setIssueStatus(document, input.issueId, ['open'], 'in-review', 'review', input.actorId, input.now)
export const resolveIssue = (document: WrightProjectDocument, input: { issueId: string; actorId?: string; now?: string }) =>
  setIssueStatus(document, input.issueId, ['open', 'in-review'], 'resolved', 'resolve', input.actorId, input.now)
export const acceptIssueAsIs = (document: WrightProjectDocument, input: { issueId: string; actorId?: string; now?: string }) =>
  setIssueStatus(document, input.issueId, ['open', 'in-review'], 'accepted-as-is', 'accept as-is', input.actorId, input.now)

// --- Change orders ---------------------------------------------------------------

export function createChangeOrder(
  document: WrightProjectDocument,
  input: { description: string; costDeltaEgp?: number | null; scheduleDeltaDays?: number | null; affectedNodeIds?: string[]; issueId?: string; actorId?: string; id?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  if (input.issueId && !document.issues.some((i) => i.id === input.issueId)) {
    throw new Error(`Change order references missing issue ${input.issueId}.`)
  }
  const actorId = customerActor(ctx, input.actorId)
  const id = input.id ?? nid('co')
  const changeOrder: ProjectChangeOrder = {
    id, issueId: input.issueId, status: 'pending-approval', baseGraphRevision: document.graphRevision,
    description: input.description, costDeltaEgp: input.costDeltaEgp ?? null,
    scheduleDeltaDays: input.scheduleDeltaDays ?? null, affectedNodeIds: input.affectedNodeIds ?? [],
    createdAt: ctx.now,
  }
  op(ctx, { kind: 'put', collection: 'changeOrders', record: changeOrder })
  return { transaction: assemble(ctx, `tx-${id}`, actorId, `Create change order ${id}.`), id }
}

export function decideChangeOrder(
  document: WrightProjectDocument,
  input: { changeOrderId: string; decision: 'approve' | 'reject'; note?: string; actorId?: string; approvalId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const current = need(document.changeOrders.find((c) => c.id === input.changeOrderId), `Unknown change order ${input.changeOrderId}.`)
  if (current.status !== 'pending-approval') throw new Error(`Change order ${current.id} is ${current.status}; only pending change orders can be decided.`)
  const actorId = customerActor(ctx, input.actorId)
  const status = input.decision === 'approve' ? 'approved' : 'rejected'
  op(ctx, { kind: 'put', collection: 'changeOrders', record: { ...current, status } })
  const approval: ProjectApproval = {
    id: input.approvalId ?? nid('approval'),
    subjectType: 'change-order', subjectId: current.id,
    status: input.decision === 'approve' ? 'approved' : 'rejected',
    graphRevision: document.graphRevision, actorId, note: input.note, createdAt: ctx.now,
  }
  op(ctx, { kind: 'put', collection: 'approvals', record: approval })
  return { transaction: assemble(ctx, `tx-${current.id}-${status}`, actorId, `${status === 'approved' ? 'Approve' : 'Reject'} change order ${current.id}.`), approvalId: approval.id }
}

// --- Milestones -------------------------------------------------------------------

export function addMilestoneEvidence(
  document: WrightProjectDocument,
  input: { milestoneId: string; url: string; mediaType: string; note?: string; actorId?: string; id?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const milestone = need(document.milestones.find((m) => m.id === input.milestoneId), `Unknown milestone ${input.milestoneId}.`)
  const actorId = customerActor(ctx, input.actorId)
  const id = input.id ?? nid('ev')
  const evidence: ProjectEvidence = {
    id, workPackageId: milestone.workPackageId, milestoneId: milestone.id, nodeIds: [],
    url: input.url, mediaType: input.mediaType, capturedAt: ctx.now, capturedByActorId: actorId, note: input.note,
  }
  op(ctx, { kind: 'put', collection: 'evidence', record: evidence })
  op(ctx, { kind: 'put', collection: 'milestones', record: { ...milestone, evidenceIds: [...milestone.evidenceIds, id] } })
  return { transaction: assemble(ctx, `tx-${id}`, actorId, `Attach evidence ${id} to milestone ${milestone.id}.`), id }
}

export function reviewMilestone(
  document: WrightProjectDocument,
  input: { milestoneId: string; verdict: 'pass' | 'fail' | 'waive'; reviewerActorId?: string; reviewerName?: string; actorId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const milestone = need(document.milestones.find((m) => m.id === input.milestoneId), `Unknown milestone ${input.milestoneId}.`)
  if (milestone.status !== 'ready-for-review') throw new Error(`Milestone ${milestone.id} is ${milestone.status}; only milestones ready for review can be reviewed.`)
  const reviewer = ensureActor(ctx, input.reviewerActorId, 'wright-operations', input.reviewerName ?? 'Reviewer')
  const actorId = customerActor(ctx, input.actorId)
  const status = input.verdict === 'pass' ? 'passed' : input.verdict === 'fail' ? 'failed' : 'waived'
  op(ctx, {
    kind: 'put', collection: 'milestones',
    record: { ...milestone, status, reviewedByActorId: reviewer, reviewedAt: ctx.now },
  })
  return { transaction: assemble(ctx, `tx-${milestone.id}-${status}`, actorId, `Mark milestone ${milestone.id} ${status}.`) }
}

// --- Handover ---------------------------------------------------------------------

export function submitHandoverForReview(
  document: WrightProjectDocument,
  input: { defectIssueIds?: string[]; warrantyEvidenceIds?: string[]; finalCostEgp?: number | null; actorId?: string; now?: string },
) {
  const ctx = ctxFor(document, input.now)
  const issues = new Set(document.issues.map((i) => i.id))
  for (const id of input.defectIssueIds ?? []) if (!issues.has(id)) throw new Error(`Handover references missing issue ${id}.`)
  const evidence = new Set(document.evidence.map((e) => e.id))
  for (const id of input.warrantyEvidenceIds ?? []) if (!evidence.has(id)) throw new Error(`Handover references missing evidence ${id}.`)
  const actorId = customerActor(ctx, input.actorId)
  op(ctx, {
    kind: 'set-handover',
    handover: {
      status: 'ready-for-review', graphRevision: document.graphRevision,
      finalCostEgp: input.finalCostEgp ?? null,
      defectIssueIds: input.defectIssueIds ?? [], warrantyEvidenceIds: input.warrantyEvidenceIds ?? [],
    },
  })
  return { transaction: assemble(ctx, `tx-handover-${Date.parse(ctx.now) || 0}`, actorId, 'Submit handover for review with recorded exceptions.') }
}
