import type { SceneGraph } from '@pascal-app/core'
import {
  updateProjectDocument,
  type ProjectActor,
  type ProjectApproval,
  type ProjectAuditEvent,
  type ProjectChangeOrder,
  type ProjectEvidence,
  type ProjectHandover,
  type ProjectIssue,
  type ProjectMilestone,
  type ProjectOrder,
  type ProjectProposal,
  type ProjectQuote,
  type ProjectSpecificationBinding,
  type ProjectSubstitution,
  type ProjectWorkPackage,
  type ProjectDocumentPatch,
  type WrightProjectDocument,
} from './project-document'

interface DomainRecordMap {
  actors: ProjectActor
  proposals: ProjectProposal
  approvals: ProjectApproval
  bindings: ProjectSpecificationBinding
  quotes: ProjectQuote
  orders: ProjectOrder
  substitutions: ProjectSubstitution
  workPackages: ProjectWorkPackage
  milestones: ProjectMilestone
  evidence: ProjectEvidence
  issues: ProjectIssue
  changeOrders: ProjectChangeOrder
}

export type DomainCollection = keyof DomainRecordMap

type PutOperation = {
  [Collection in DomainCollection]: {
    operationId: string
    kind: 'put'
    collection: Collection
    record: DomainRecordMap[Collection]
  }
}[DomainCollection]

type RemoveOperation = {
  [Collection in DomainCollection]: {
    operationId: string
    kind: 'remove'
    collection: Collection
    recordId: string
  }
}[DomainCollection]

export type ProjectDomainOperation = PutOperation | RemoveOperation | {
  operationId: string
  kind: 'set-handover'
  handover: ProjectHandover | null
}

export interface ProjectTransaction {
  id: string
  baseGraphRevision: number
  baseDomainRevision: number
  actorId?: string
  reason: string
  createdAt: string
  operations: ProjectDomainOperation[]
  /** Optional first-class project metadata changes that commit with the same revision. */
  projectPatch?: ProjectDocumentPatch
  graphChange?: {
    changedNodeIds: string[]
    summary: string
  }
}

export interface TransactionIssue {
  code: string
  message: string
  path?: string
}

export interface DerivedInvalidation {
  kind: 'binding' | 'quote' | 'work-package'
  id: string
  reason: string
}

interface DomainSnapshot {
  name: WrightProjectDocument['meta']['name']
  brief: WrightProjectDocument['brief']
  direction: WrightProjectDocument['direction']
  references: WrightProjectDocument['references']
  decisions: WrightProjectDocument['decisions']
  unresolved: WrightProjectDocument['unresolved']
  actors: ProjectActor[]
  proposals: ProjectProposal[]
  approvals: ProjectApproval[]
  bindings: ProjectSpecificationBinding[]
  quotes: ProjectQuote[]
  orders: ProjectOrder[]
  substitutions: ProjectSubstitution[]
  workPackages: ProjectWorkPackage[]
  milestones: ProjectMilestone[]
  evidence: ProjectEvidence[]
  issues: ProjectIssue[]
  changeOrders: ProjectChangeOrder[]
  handover: ProjectHandover | null
}

export interface ProjectTransactionInverse {
  transactionId: string
  baseGraphRevision: number
  baseDomainRevision: number
  graph: SceneGraph
  domain: DomainSnapshot
  changedNodeIds: string[]
}

export interface TransactionPreview {
  ok: boolean
  document: WrightProjectDocument | null
  errors: TransactionIssue[]
  warnings: TransactionIssue[]
  invalidations: DerivedInvalidation[]
  inverse: ProjectTransactionInverse | null
}

export class ProjectTransactionError extends Error {
  constructor(readonly issues: TransactionIssue[]) {
    super(issues.map((issue) => issue.message).join('; '))
  }
}

const APPEND_ONLY = new Set<DomainCollection>(['approvals', 'evidence'])

function snapshot(document: WrightProjectDocument): DomainSnapshot {
  return structuredClone({
    name: document.meta.name,
    brief: document.brief,
    direction: document.direction,
    references: document.references,
    decisions: document.decisions,
    unresolved: document.unresolved,
    actors: document.actors,
    proposals: document.proposals,
    approvals: document.approvals,
    bindings: document.bindings,
    quotes: document.quotes,
    orders: document.orders,
    substitutions: document.substitutions,
    workPackages: document.workPackages,
    milestones: document.milestones,
    evidence: document.evidence,
    issues: document.issues,
    changeOrders: document.changeOrders,
    handover: document.handover,
  })
}

function putRecord(
  state: DomainSnapshot,
  collection: DomainCollection,
  record: DomainRecordMap[DomainCollection],
): void {
  const records = state[collection] as Array<{ id: string }>
  const index = records.findIndex((candidate) => candidate.id === record.id)
  if (index < 0) records.push(structuredClone(record))
  else records[index] = structuredClone(record)
}

function removeRecord(state: DomainSnapshot, collection: DomainCollection, recordId: string): void {
  const records = state[collection] as Array<{ id: string }>
  const index = records.findIndex((candidate) => candidate.id === recordId)
  if (index >= 0) records.splice(index, 1)
}

function issue(code: string, message: string, path?: string): TransactionIssue {
  return { code, message, path }
}

function duplicateIds(records: Array<{ id: string }>): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const record of records) {
    if (seen.has(record.id)) duplicates.add(record.id)
    seen.add(record.id)
  }
  return [...duplicates]
}

function validateDocument(document: WrightProjectDocument): { errors: TransactionIssue[]; warnings: TransactionIssue[] } {
  const errors: TransactionIssue[] = []
  const warnings: TransactionIssue[] = []
  const nodeIds = new Set(Object.keys(document.graph.nodes))
  const ids = <RecordType extends { id: string }>(records: RecordType[]) => new Set(records.map((record) => record.id))
  const actorIds = ids(document.actors)
  const proposalIds = ids(document.proposals)
  const bindingIds = ids(document.bindings)
  const quoteIds = ids(document.quotes)
  const substitutionIds = ids(document.substitutions)
  const packageIds = ids(document.workPackages)
  const milestoneIds = ids(document.milestones)
  const evidenceIds = ids(document.evidence)
  const issueIds = ids(document.issues)
  const changeOrderIds = ids(document.changeOrders)

  const collections: Array<[DomainCollection, Array<{ id: string }>]> = [
    ['actors', document.actors], ['proposals', document.proposals], ['approvals', document.approvals],
    ['bindings', document.bindings], ['quotes', document.quotes], ['orders', document.orders],
    ['substitutions', document.substitutions], ['workPackages', document.workPackages],
    ['milestones', document.milestones], ['evidence', document.evidence], ['issues', document.issues],
    ['changeOrders', document.changeOrders],
  ]
  for (const [collection, records] of collections) {
    for (const id of duplicateIds(records)) errors.push(issue('DUPLICATE_ID', `Duplicate ${collection} id ${id}.`, `${collection}.${id}`))
    for (const record of records) if (!record.id.trim()) errors.push(issue('EMPTY_ID', `${collection} records require an id.`, collection))
  }

  for (const proposal of document.proposals) {
    if (proposal.baseGraphRevision > document.graphRevision) {
      errors.push(issue('FUTURE_REVISION', `Proposal ${proposal.id} targets a future graph revision.`, `proposals.${proposal.id}`))
    }
    for (const nodeId of proposal.affectedNodeIds) if (!nodeIds.has(nodeId)) {
      warnings.push(issue('HISTORICAL_NODE_MISSING', `Proposal ${proposal.id} references missing node ${nodeId}.`, `proposals.${proposal.id}`))
    }
  }

  for (const approval of document.approvals) {
    if (!actorIds.has(approval.actorId)) errors.push(issue('ACTOR_MISSING', `Approval ${approval.id} has no known actor.`, `approvals.${approval.id}`))
    if (approval.graphRevision > document.graphRevision) errors.push(issue('FUTURE_REVISION', `Approval ${approval.id} targets a future graph revision.`, `approvals.${approval.id}`))
    const subjectExists = approval.subjectType === 'direction'
      ? document.direction !== null
      : approval.subjectType === 'proposal'
        ? proposalIds.has(approval.subjectId)
        : approval.subjectType === 'quote'
          ? quoteIds.has(approval.subjectId)
          : approval.subjectType === 'substitution'
            ? substitutionIds.has(approval.subjectId)
            : approval.subjectType === 'milestone'
              ? milestoneIds.has(approval.subjectId)
              : approval.subjectType === 'change-order'
                ? changeOrderIds.has(approval.subjectId)
                : document.handover !== null
    if (!subjectExists) errors.push(issue('SUBJECT_MISSING', `Approval ${approval.id} references a missing ${approval.subjectType}.`, `approvals.${approval.id}`))
  }

  for (const proposal of document.proposals.filter((candidate) => ['approved', 'rejected'].includes(candidate.status))) {
    const expected = proposal.status === 'approved' ? 'approved' : 'rejected'
    if (!document.approvals.some((approval) => approval.subjectType === 'proposal' && approval.subjectId === proposal.id && approval.status === expected)) {
      errors.push(issue('DECISION_EVIDENCE_MISSING', `Proposal ${proposal.id} is ${proposal.status} without a matching approval record.`, `proposals.${proposal.id}`))
    }
  }

  for (const binding of document.bindings) {
    if (!nodeIds.has(binding.nodeId) && binding.status !== 'stale') {
      errors.push(issue('BOUND_NODE_MISSING', `Active binding ${binding.id} references missing node ${binding.nodeId}.`, `bindings.${binding.id}`))
    }
    if (binding.graphRevision > document.graphRevision) errors.push(issue('FUTURE_REVISION', `Binding ${binding.id} targets a future graph revision.`, `bindings.${binding.id}`))
    if (binding.status === 'exact' && !binding.identity?.sku && !binding.specification) {
      errors.push(issue('EXACT_IDENTITY_MISSING', `Exact binding ${binding.id} needs a SKU or written specification.`, `bindings.${binding.id}`))
    }
    if (binding.offer && !Number.isFinite(Date.parse(binding.offer.asOf))) {
      errors.push(issue('INVALID_TIMESTAMP', `Binding ${binding.id} has an invalid offer timestamp.`, `bindings.${binding.id}.offer.asOf`))
    }
  }

  for (const quote of document.quotes) {
    if (!actorIds.has(quote.supplierActorId)) errors.push(issue('SUPPLIER_MISSING', `Quote ${quote.id} has no known supplier actor.`, `quotes.${quote.id}`))
    for (const bindingId of quote.bindingIds) if (!bindingIds.has(bindingId)) errors.push(issue('BINDING_MISSING', `Quote ${quote.id} references missing binding ${bindingId}.`, `quotes.${quote.id}`))
  }

  for (const order of document.orders) {
    if (!actorIds.has(order.supplierActorId)) errors.push(issue('SUPPLIER_MISSING', `Order ${order.id} has no known supplier actor.`, `orders.${order.id}`))
    if (order.quoteId && !quoteIds.has(order.quoteId)) errors.push(issue('QUOTE_MISSING', `Order ${order.id} references missing quote ${order.quoteId}.`, `orders.${order.id}`))
    for (const bindingId of order.bindingIds) if (!bindingIds.has(bindingId)) errors.push(issue('BINDING_MISSING', `Order ${order.id} references missing binding ${bindingId}.`, `orders.${order.id}`))
  }

  for (const substitution of document.substitutions) {
    if (!bindingIds.has(substitution.fromBindingId) || !bindingIds.has(substitution.toBindingId)) {
      errors.push(issue('BINDING_MISSING', `Substitution ${substitution.id} must reference two existing bindings.`, `substitutions.${substitution.id}`))
    }
    if (substitution.fromBindingId === substitution.toBindingId) errors.push(issue('INVALID_SUBSTITUTION', `Substitution ${substitution.id} cannot replace a binding with itself.`, `substitutions.${substitution.id}`))
    if (substitution.status === 'applied' && !document.approvals.some((approval) => approval.subjectType === 'substitution' && approval.subjectId === substitution.id && approval.status === 'approved')) {
      errors.push(issue('DECISION_EVIDENCE_MISSING', `Applied substitution ${substitution.id} needs an approval record.`, `substitutions.${substitution.id}`))
    }
  }

  for (const workPackage of document.workPackages) {
    for (const actorId of workPackage.assignedActorIds) if (!actorIds.has(actorId)) errors.push(issue('ACTOR_MISSING', `Work package ${workPackage.id} references missing actor ${actorId}.`, `workPackages.${workPackage.id}`))
    for (const bindingId of workPackage.bindingIds) if (!bindingIds.has(bindingId)) errors.push(issue('BINDING_MISSING', `Work package ${workPackage.id} references missing binding ${bindingId}.`, `workPackages.${workPackage.id}`))
    for (const dependencyId of workPackage.dependencyPackageIds) {
      if (dependencyId === workPackage.id || !packageIds.has(dependencyId)) errors.push(issue('INVALID_DEPENDENCY', `Work package ${workPackage.id} has invalid dependency ${dependencyId}.`, `workPackages.${workPackage.id}`))
    }
    for (const nodeId of workPackage.nodeIds) if (!nodeIds.has(nodeId) && workPackage.status !== 'blocked') warnings.push(issue('PACKAGE_NODE_MISSING', `Work package ${workPackage.id} references missing node ${nodeId}.`, `workPackages.${workPackage.id}`))
  }

  for (const milestone of document.milestones) {
    if (!packageIds.has(milestone.workPackageId)) errors.push(issue('PACKAGE_MISSING', `Milestone ${milestone.id} references missing package ${milestone.workPackageId}.`, `milestones.${milestone.id}`))
    for (const evidenceId of milestone.evidenceIds) if (!evidenceIds.has(evidenceId)) errors.push(issue('EVIDENCE_MISSING', `Milestone ${milestone.id} references missing evidence ${evidenceId}.`, `milestones.${milestone.id}`))
    if (['passed', 'waived'].includes(milestone.status) && (!milestone.reviewedByActorId || !actorIds.has(milestone.reviewedByActorId))) {
      errors.push(issue('REVIEWER_MISSING', `Milestone ${milestone.id} needs a known reviewer.`, `milestones.${milestone.id}`))
    }
  }

  for (const evidence of document.evidence) {
    if (!packageIds.has(evidence.workPackageId)) errors.push(issue('PACKAGE_MISSING', `Evidence ${evidence.id} references missing package ${evidence.workPackageId}.`, `evidence.${evidence.id}`))
    if (evidence.milestoneId && !milestoneIds.has(evidence.milestoneId)) errors.push(issue('MILESTONE_MISSING', `Evidence ${evidence.id} references missing milestone ${evidence.milestoneId}.`, `evidence.${evidence.id}`))
    if (!actorIds.has(evidence.capturedByActorId)) errors.push(issue('ACTOR_MISSING', `Evidence ${evidence.id} has no known capturing actor.`, `evidence.${evidence.id}`))
  }

  for (const projectIssue of document.issues) {
    if (projectIssue.workPackageId && !packageIds.has(projectIssue.workPackageId)) errors.push(issue('PACKAGE_MISSING', `Issue ${projectIssue.id} references missing package ${projectIssue.workPackageId}.`, `issues.${projectIssue.id}`))
    for (const evidenceId of projectIssue.evidenceIds) if (!evidenceIds.has(evidenceId)) errors.push(issue('EVIDENCE_MISSING', `Issue ${projectIssue.id} references missing evidence ${evidenceId}.`, `issues.${projectIssue.id}`))
    if (projectIssue.ownerActorId && !actorIds.has(projectIssue.ownerActorId)) errors.push(issue('ACTOR_MISSING', `Issue ${projectIssue.id} references missing owner ${projectIssue.ownerActorId}.`, `issues.${projectIssue.id}`))
  }

  for (const changeOrder of document.changeOrders) {
    if (changeOrder.issueId && !issueIds.has(changeOrder.issueId)) errors.push(issue('ISSUE_MISSING', `Change order ${changeOrder.id} references missing issue ${changeOrder.issueId}.`, `changeOrders.${changeOrder.id}`))
    if (['approved', 'applied'].includes(changeOrder.status) && !document.approvals.some((approval) => approval.subjectType === 'change-order' && approval.subjectId === changeOrder.id && approval.status === 'approved')) {
      errors.push(issue('DECISION_EVIDENCE_MISSING', `Change order ${changeOrder.id} is ${changeOrder.status} without an approval record.`, `changeOrders.${changeOrder.id}`))
    }
  }

  if (document.handover?.status === 'accepted') {
    if (!document.handover.acceptedByActorId || !actorIds.has(document.handover.acceptedByActorId) || !document.handover.acceptedAt) {
      errors.push(issue('HANDOVER_ACCEPTOR_MISSING', 'Accepted handover needs a known actor and acceptance timestamp.', 'handover'))
    }
    if (document.issues.some((projectIssue) => projectIssue.severity === 'blocking' && !['resolved', 'accepted-as-is'].includes(projectIssue.status))) {
      errors.push(issue('BLOCKING_ISSUE_OPEN', 'Handover cannot be accepted while a blocking issue remains open.', 'handover'))
    }
  }

  return { errors, warnings }
}

function invalidateDerivedRecords(
  state: DomainSnapshot,
  changedNodeIds: string[],
): DerivedInvalidation[] {
  const changed = new Set(changedNodeIds)
  const invalidations: DerivedInvalidation[] = []
  const staleBindingIds = new Set<string>()
  state.bindings = state.bindings.map((binding) => {
    if (!changed.has(binding.nodeId) || binding.status === 'stale') return binding
    staleBindingIds.add(binding.id)
    invalidations.push({ kind: 'binding', id: binding.id, reason: `Node ${binding.nodeId} changed.` })
    return { ...binding, status: 'stale' }
  })
  state.quotes = state.quotes.map((quote) => {
    if (!quote.bindingIds.some((id) => staleBindingIds.has(id)) || !['received', 'accepted'].includes(quote.status)) return quote
    invalidations.push({ kind: 'quote', id: quote.id, reason: 'A quoted specification changed.' })
    return { ...quote, status: 'expired' }
  })
  state.workPackages = state.workPackages.map((workPackage) => {
    const affected = workPackage.nodeIds.some((id) => changed.has(id)) || workPackage.bindingIds.some((id) => staleBindingIds.has(id))
    if (!affected || !['issued', 'in-progress'].includes(workPackage.status)) return workPackage
    invalidations.push({ kind: 'work-package', id: workPackage.id, reason: 'Issued scope no longer matches the design revision.' })
    return { ...workPackage, status: 'blocked' }
  })
  return invalidations
}

export function previewProjectTransaction(
  current: WrightProjectDocument,
  transaction: ProjectTransaction,
  nextGraph: SceneGraph = current.graph,
): TransactionPreview {
  const errors: TransactionIssue[] = []
  const operationIds = transaction.operations.map((operation) => operation.operationId)
  if (!transaction.id.trim()) errors.push(issue('TRANSACTION_ID_REQUIRED', 'Transaction id is required.', 'id'))
  if (!transaction.reason.trim()) errors.push(issue('REASON_REQUIRED', 'Transaction reason is required.', 'reason'))
  if (transaction.baseGraphRevision !== current.graphRevision || transaction.baseDomainRevision !== current.domainRevision) {
    errors.push(issue('REVISION_CONFLICT', `Transaction ${transaction.id} was based on graph/domain ${transaction.baseGraphRevision}/${transaction.baseDomainRevision}, current is ${current.graphRevision}/${current.domainRevision}.`))
  }
  for (const operationId of duplicateIds(operationIds.map((id) => ({ id })))) errors.push(issue('DUPLICATE_OPERATION', `Duplicate operation id ${operationId}.`, 'operations'))
  if (!transaction.operations.length && !transaction.graphChange && !Object.keys(transaction.projectPatch ?? {}).length) errors.push(issue('EMPTY_TRANSACTION', 'A transaction needs an operation, project patch, or graph change.'))
  if (transaction.actorId && !current.actors.some((actor) => actor.id === transaction.actorId) && !transaction.operations.some((operation) => operation.kind === 'put' && operation.collection === 'actors' && operation.record.id === transaction.actorId)) {
    errors.push(issue('ACTOR_MISSING', `Transaction actor ${transaction.actorId} does not exist.`, 'actorId'))
  }
  if (errors.length) return { ok: false, document: null, errors, warnings: [], invalidations: [], inverse: null }

  const state = snapshot(current)
  for (const operation of transaction.operations) {
    if (operation.kind === 'set-handover') {
      state.handover = structuredClone(operation.handover)
      continue
    }
    const existing = (state[operation.collection] as Array<{ id: string }>).some((record) => record.id === (operation.kind === 'put' ? operation.record.id : operation.recordId))
    if (APPEND_ONLY.has(operation.collection) && existing) {
      errors.push(issue('APPEND_ONLY', `${operation.collection} record ${operation.kind === 'put' ? operation.record.id : operation.recordId} is immutable.`, operation.collection))
      continue
    }
    if (operation.kind === 'put') putRecord(state, operation.collection, operation.record)
    else if (APPEND_ONLY.has(operation.collection)) errors.push(issue('APPEND_ONLY', `${operation.collection} records cannot be removed.`, operation.collection))
    else removeRecord(state, operation.collection, operation.recordId)
  }
  if (errors.length) return { ok: false, document: null, errors, warnings: [], invalidations: [], inverse: null }

  const invalidations = transaction.graphChange ? invalidateDerivedRecords(state, transaction.graphChange.changedNodeIds) : []
  const auditEvent: ProjectAuditEvent = {
    id: `audit:${transaction.id}`,
    actorId: transaction.actorId,
    action: transaction.graphChange ? 'project.transaction.graph-domain' : 'project.transaction.domain',
    targetType: 'project',
    targetId: current.meta.projectId ?? 'local',
    graphRevision: current.graphRevision + (transaction.graphChange ? 1 : 0),
    createdAt: transaction.createdAt,
    metadata: {
      reason: transaction.reason,
      operationCount: transaction.operations.length,
      changedNodeCount: transaction.graphChange?.changedNodeIds.length ?? 0,
      invalidationCount: invalidations.length,
    },
  }
  if (current.auditEvents.some((event) => event.id === auditEvent.id)) {
    errors.push(issue('TRANSACTION_ALREADY_APPLIED', `Transaction ${transaction.id} was already applied.`, 'id'))
    return { ok: false, document: null, errors, warnings: [], invalidations: [], inverse: null }
  }

  const candidate = updateProjectDocument(current, nextGraph, {
    ...state,
    ...transaction.projectPatch,
    auditEvents: [...current.auditEvents, auditEvent],
  }, transaction.createdAt, { graphChanged: Boolean(transaction.graphChange) })
  const validated = validateDocument(candidate)
  errors.push(...validated.errors)
  const inverse: ProjectTransactionInverse = {
    transactionId: transaction.id,
    baseGraphRevision: candidate.graphRevision,
    baseDomainRevision: candidate.domainRevision,
    graph: structuredClone(current.graph),
    domain: snapshot(current),
    changedNodeIds: transaction.graphChange?.changedNodeIds ?? [],
  }
  return {
    ok: errors.length === 0,
    document: candidate,
    errors,
    warnings: validated.warnings,
    invalidations,
    inverse,
  }
}

export function commitProjectTransaction(
  current: WrightProjectDocument,
  transaction: ProjectTransaction,
  nextGraph: SceneGraph = current.graph,
): { document: WrightProjectDocument; warnings: TransactionIssue[]; invalidations: DerivedInvalidation[]; inverse: ProjectTransactionInverse } {
  const preview = previewProjectTransaction(current, transaction, nextGraph)
  if (!preview.ok || !preview.document || !preview.inverse) throw new ProjectTransactionError(preview.errors)
  return {
    document: preview.document,
    warnings: preview.warnings,
    invalidations: preview.invalidations,
    inverse: preview.inverse,
  }
}

export function rollbackProjectTransaction(
  current: WrightProjectDocument,
  inverse: ProjectTransactionInverse,
  actorId: string | undefined,
  now = new Date().toISOString(),
): WrightProjectDocument {
  if (current.graphRevision !== inverse.baseGraphRevision || current.domainRevision !== inverse.baseDomainRevision) {
    throw new ProjectTransactionError([issue('REVISION_CONFLICT', `Cannot roll back ${inverse.transactionId}; the project changed after it committed.`)])
  }
  const rollbackAudit: ProjectAuditEvent = {
    id: `audit:rollback:${inverse.transactionId}:${current.domainRevision + 1}`,
    actorId,
    action: 'project.transaction.rollback',
    targetType: 'project',
    targetId: current.meta.projectId ?? 'local',
    graphRevision: current.graphRevision + (inverse.changedNodeIds.length ? 1 : 0),
    createdAt: now,
    metadata: { transactionId: inverse.transactionId },
  }
  return updateProjectDocument(current, inverse.graph, {
    ...inverse.domain,
    auditEvents: [...current.auditEvents, rollbackAudit],
  }, now, { graphChanged: inverse.changedNodeIds.length > 0 })
}
