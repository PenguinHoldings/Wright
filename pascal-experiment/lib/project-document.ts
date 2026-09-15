import type { SceneGraph } from '@pascal-app/core'
import type { EditorialBrief } from './editorial-brief'
import { wrightToPascal } from './wright-pascal'
import type { WrightAsset, WrightScene } from './wright-types'

export const PROJECT_FORMAT = 'wright-project/3' as const
export const PROJECT_SCHEMA_VERSION = 3 as const
const LEGACY_PROJECT_FORMAT = 'wright-project/2' as const

export interface ProjectReference {
  id: string
  url: string
  label: string
  pinned: boolean
  createdAt?: string
  provenance?: { source?: string; license?: string }
}

export interface ProjectDecision {
  id: string
  statement: string
  status: 'confirmed' | 'rejected'
  createdAt: string
  graphRevision?: number
  actorId?: string
  nodeIds?: string[]
  protected?: boolean
}

export interface ProjectUnresolved {
  id: string
  kind: 'measurement' | 'product' | 'finish' | 'construction' | 'professional-review' | 'other'
  label: string
  nodeIds: string[]
  createdAt: string
}

export interface ProjectBrief {
  location?: string
  household?: string
  roomsInScope: string[]
  retainedNotes: string[]
  targetBudgetEgp: number | null
  budgetFlexibility?: 'fixed' | 'some' | 'flexible'
  includesDelivery?: boolean
  includesInstallation?: boolean
}

export type ProjectActorRole =
  | 'customer' | 'household' | 'wright-designer' | 'wright-operations'
  | 'contractor' | 'supplier' | 'external-reviewer'

export interface ProjectActor {
  id: string
  role: ProjectActorRole
  displayName: string
  userId?: string
  organization?: string
  createdAt: string
}

export interface ProjectProposal {
  id: string
  title: string
  summary: string
  status: 'draft' | 'pending-approval' | 'approved' | 'rejected' | 'superseded'
  baseGraphRevision: number
  affectedNodeIds: string[]
  operationIds: string[]
  billDeltaEgp: number | null
  uncertainty: string[]
  createdByActorId?: string
  createdAt: string
  decidedAt?: string
}

export interface ProjectApproval {
  id: string
  subjectType: 'direction' | 'proposal' | 'quote' | 'substitution' | 'milestone' | 'change-order' | 'handover'
  subjectId: string
  status: 'approved' | 'rejected' | 'changes-requested'
  graphRevision: number
  actorId: string
  note?: string
  createdAt: string
}

export interface ProjectSpecificationBinding {
  id: string
  nodeId: string
  kind: 'product' | 'finish' | 'custom-fabrication' | 'labor'
  status: 'exact' | 'quoted' | 'allowance' | 'stale' | 'unresolved'
  graphRevision: number
  label: string
  quantity?: number
  unit?: string
  identity?: {
    manufacturer?: string
    family?: string
    variant?: string
    sku?: string
    retailer?: string
  }
  offer?: {
    priceEgp: number | null
    stock?: 'in-stock' | 'out-of-stock' | 'unknown'
    leadTimeDays?: number
    deliveryEgp?: number | null
    installationEgp?: number | null
    asOf: string
    sourceUrl?: string
  }
  specification?: string
  provenance?: { source?: string; license?: string; reviewedByActorId?: string }
  createdAt: string
  updatedAt: string
}

export interface ProjectQuote {
  id: string
  supplierActorId: string
  status: 'requested' | 'received' | 'accepted' | 'rejected' | 'expired'
  graphRevision: number
  bindingIds: string[]
  subtotalEgp: number | null
  deliveryEgp: number | null
  installationEgp: number | null
  taxEgp: number | null
  validUntil?: string
  createdAt: string
}

export interface ProjectOrder {
  id: string
  quoteId?: string
  supplierActorId: string
  status: 'draft' | 'placed' | 'confirmed' | 'partially-delivered' | 'delivered' | 'cancelled'
  graphRevision: number
  bindingIds: string[]
  totalEgp: number | null
  createdAt: string
  updatedAt: string
}

export interface ProjectSubstitution {
  id: string
  fromBindingId: string
  toBindingId: string
  status: 'proposed' | 'approved' | 'rejected' | 'applied'
  baseGraphRevision: number
  reason: string
  costDeltaEgp: number | null
  scheduleDeltaDays: number | null
  createdAt: string
}

export interface ProjectWorkPackage {
  id: string
  title: string
  status: 'draft' | 'issued' | 'in-progress' | 'blocked' | 'complete' | 'accepted'
  graphRevision: number
  nodeIds: string[]
  bindingIds: string[]
  assignedActorIds: string[]
  dependencyPackageIds: string[]
  acceptanceCriteria: string[]
  createdAt: string
  updatedAt: string
}

export interface ProjectMilestone {
  id: string
  workPackageId: string
  title: string
  status: 'not-started' | 'ready-for-review' | 'passed' | 'failed' | 'waived'
  graphRevision: number
  acceptanceCriteria: string[]
  evidenceIds: string[]
  reviewedByActorId?: string
  reviewedAt?: string
}

export interface ProjectEvidence {
  id: string
  workPackageId: string
  milestoneId?: string
  nodeIds: string[]
  url: string
  mediaType: string
  capturedAt: string
  capturedByActorId: string
  note?: string
}

export interface ProjectIssue {
  id: string
  title: string
  status: 'open' | 'in-review' | 'resolved' | 'accepted-as-is'
  severity: 'low' | 'medium' | 'high' | 'blocking'
  graphRevision: number
  workPackageId?: string
  nodeIds: string[]
  evidenceIds: string[]
  ownerActorId?: string
  createdAt: string
  resolvedAt?: string
}

export interface ProjectChangeOrder {
  id: string
  issueId?: string
  status: 'draft' | 'pending-approval' | 'approved' | 'rejected' | 'applied'
  baseGraphRevision: number
  description: string
  costDeltaEgp: number | null
  scheduleDeltaDays: number | null
  affectedNodeIds: string[]
  createdAt: string
}

export interface ProjectAuditEvent {
  id: string
  actorId?: string
  action: string
  targetType: string
  targetId: string
  graphRevision: number
  createdAt: string
  metadata?: Record<string, string | number | boolean | null>
}

export interface ProjectHandover {
  status: 'draft' | 'ready-for-review' | 'accepted'
  graphRevision: number
  acceptedByActorId?: string
  acceptedAt?: string
  finalCostEgp: number | null
  defectIssueIds: string[]
  warrantyEvidenceIds: string[]
}

export interface WrightProjectDocument {
  format: typeof PROJECT_FORMAT
  schemaVersion: typeof PROJECT_SCHEMA_VERSION
  graphRevision: number
  domainRevision: number
  graph: SceneGraph
  meta: {
    name: string
    projectId?: string
    syncedGraphRevision?: number
    syncedDomainRevision?: number
    sourceProjectId?: string
    createdAt: string
    updatedAt: string
  }
  brief: ProjectBrief
  direction: EditorialBrief | null
  references: ProjectReference[]
  decisions: ProjectDecision[]
  unresolved: ProjectUnresolved[]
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
  auditEvents: ProjectAuditEvent[]
  handover: ProjectHandover | null
}

interface LegacyProjectDocumentV2 {
  format: typeof LEGACY_PROJECT_FORMAT
  schemaVersion: 2
  graphRevision: number
  graph: SceneGraph
  meta: WrightProjectDocument['meta']
  brief: ProjectBrief
  direction: EditorialBrief | null
  references: ProjectReference[]
  decisions: ProjectDecision[]
  unresolved: ProjectUnresolved[]
}

export interface LegacyExperimentEnvelope {
  format: 'wright-pascal/1'
  graph: SceneGraph
  wrightMeta: { name: string; sourceProjectId?: string; savedAt: string }
}

export interface ProjectDocumentPatch {
  name?: string
  brief?: Partial<ProjectBrief>
  direction?: EditorialBrief | null
  references?: ProjectReference[]
  decisions?: ProjectDecision[]
  unresolved?: ProjectUnresolved[]
  actors?: ProjectActor[]
  proposals?: ProjectProposal[]
  approvals?: ProjectApproval[]
  bindings?: ProjectSpecificationBinding[]
  quotes?: ProjectQuote[]
  orders?: ProjectOrder[]
  substitutions?: ProjectSubstitution[]
  workPackages?: ProjectWorkPackage[]
  milestones?: ProjectMilestone[]
  evidence?: ProjectEvidence[]
  issues?: ProjectIssue[]
  changeOrders?: ProjectChangeOrder[]
  auditEvents?: ProjectAuditEvent[]
  handover?: ProjectHandover | null
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
}

function validGraph(value: unknown): value is SceneGraph {
  const candidate = record(value)
  return !!candidate && !!record(candidate.nodes) && Array.isArray(candidate.rootNodeIds)
}

export function isProjectDocument(value: unknown): value is WrightProjectDocument {
  const candidate = record(value)
  return candidate?.format === PROJECT_FORMAT
    && candidate.schemaVersion === PROJECT_SCHEMA_VERSION
    && Number.isInteger(candidate.graphRevision)
    && Number(candidate.graphRevision) >= 0
    && Number.isInteger(candidate.domainRevision)
    && Number(candidate.domainRevision) >= 0
    && validGraph(candidate.graph)
    && !!record(candidate.meta)
    && !!record(candidate.brief)
    && Array.isArray(candidate.references)
    && Array.isArray(candidate.decisions)
    && Array.isArray(candidate.unresolved)
    && Array.isArray(candidate.actors)
    && Array.isArray(candidate.proposals)
    && Array.isArray(candidate.approvals)
    && Array.isArray(candidate.bindings)
    && Array.isArray(candidate.quotes)
    && Array.isArray(candidate.orders)
    && Array.isArray(candidate.substitutions)
    && Array.isArray(candidate.workPackages)
    && Array.isArray(candidate.milestones)
    && Array.isArray(candidate.evidence)
    && Array.isArray(candidate.issues)
    && Array.isArray(candidate.changeOrders)
    && Array.isArray(candidate.auditEvents)
    && (candidate.handover === null || !!record(candidate.handover))
}

function isLegacyProjectDocumentV2(value: unknown): value is LegacyProjectDocumentV2 {
  const candidate = record(value)
  return candidate?.format === LEGACY_PROJECT_FORMAT
    && candidate.schemaVersion === 2
    && Number.isInteger(candidate.graphRevision)
    && Number(candidate.graphRevision) >= 0
    && validGraph(candidate.graph)
    && !!record(candidate.meta)
    && !!record(candidate.brief)
    && Array.isArray(candidate.references)
    && Array.isArray(candidate.decisions)
    && Array.isArray(candidate.unresolved)
}

export function isLegacyExperimentEnvelope(value: unknown): value is LegacyExperimentEnvelope {
  const candidate = record(value)
  return candidate?.format === 'wright-pascal/1' && validGraph(candidate.graph) && !!record(candidate.wrightMeta)
}

export function isLegacyWrightScene(value: unknown): value is WrightScene {
  const candidate = record(value)
  return !!candidate && Array.isArray(candidate.walls) && Array.isArray(candidate.zones) && Array.isArray(candidate.items)
}

function iso(value?: string): string {
  return value && Number.isFinite(Date.parse(value)) ? value : new Date().toISOString()
}

function defaultBrief(): ProjectBrief {
  return { roomsInScope: [], retainedNotes: [], targetBudgetEgp: null }
}

function emptyDomainRecords() {
  return {
    actors: [] as ProjectActor[], proposals: [] as ProjectProposal[], approvals: [] as ProjectApproval[],
    bindings: [] as ProjectSpecificationBinding[], quotes: [] as ProjectQuote[], orders: [] as ProjectOrder[],
    substitutions: [] as ProjectSubstitution[], workPackages: [] as ProjectWorkPackage[],
    milestones: [] as ProjectMilestone[], evidence: [] as ProjectEvidence[], issues: [] as ProjectIssue[],
    changeOrders: [] as ProjectChangeOrder[], auditEvents: [] as ProjectAuditEvent[], handover: null,
  }
}

export function createProjectDocument(
  graph: SceneGraph,
  options: {
    name: string
    projectId?: string
    syncedGraphRevision?: number
    syncedDomainRevision?: number
    sourceProjectId?: string
    createdAt?: string
    updatedAt?: string
    legacyBudget?: number | null
    legacyDirection?: EditorialBrief | null
    legacyReferences?: ProjectReference[]
    legacyDecisions?: string[]
  },
): WrightProjectDocument {
  const createdAt = iso(options.createdAt)
  const updatedAt = iso(options.updatedAt ?? createdAt)
  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    graphRevision: 0,
    domainRevision: 0,
    graph,
    meta: {
      name: options.name || 'Untitled home', projectId: options.projectId,
      syncedGraphRevision: options.syncedGraphRevision, syncedDomainRevision: options.syncedDomainRevision,
      sourceProjectId: options.sourceProjectId,
      createdAt, updatedAt,
    },
    brief: { ...defaultBrief(), targetBudgetEgp: options.legacyBudget ?? null },
    direction: options.legacyDirection ?? null,
    references: options.legacyReferences ?? [],
    decisions: (options.legacyDecisions ?? []).map((statement, index) => ({
      id: `legacy-decision-${index + 1}`,
      statement,
      status: 'confirmed' as const,
      createdAt: updatedAt,
    })),
    unresolved: [],
    ...emptyDomainRecords(),
  }
}

export function migrateProjectDocument(
  value: unknown,
  assets: WrightAsset[],
  legacy: {
    name?: string
    sourceProjectId?: string
    budget?: number | null
    direction?: EditorialBrief | null
    references?: ProjectReference[]
    decisions?: string[]
  } = {},
): WrightProjectDocument | null {
  if (isProjectDocument(value)) return value
  if (isLegacyProjectDocumentV2(value)) {
    return {
      ...value,
      format: PROJECT_FORMAT,
      schemaVersion: PROJECT_SCHEMA_VERSION,
      domainRevision: 0,
      ...emptyDomainRecords(),
    }
  }
  if (isLegacyExperimentEnvelope(value)) {
    return createProjectDocument(value.graph, {
      name: value.wrightMeta.name,
      sourceProjectId: value.wrightMeta.sourceProjectId,
      createdAt: value.wrightMeta.savedAt,
      updatedAt: value.wrightMeta.savedAt,
      legacyBudget: legacy.budget,
      legacyDirection: legacy.direction,
      legacyReferences: legacy.references,
      legacyDecisions: legacy.decisions,
    })
  }
  if (isLegacyWrightScene(value)) {
    return createProjectDocument(wrightToPascal(value, assets), {
      name: legacy.name ?? value.name ?? 'Imported home',
      sourceProjectId: legacy.sourceProjectId,
      legacyBudget: legacy.budget,
      legacyDirection: legacy.direction,
      legacyReferences: legacy.references,
      legacyDecisions: legacy.decisions,
    })
  }
  return null
}

export function updateProjectDocument(
  current: WrightProjectDocument,
  graph: SceneGraph,
  patch: ProjectDocumentPatch = {},
  now = new Date().toISOString(),
  options: { graphChanged?: boolean } = {},
): WrightProjectDocument {
  const nextDomain = {
    name: patch.name ?? current.meta.name,
    brief: { ...current.brief, ...patch.brief },
    direction: patch.direction === undefined ? current.direction : patch.direction,
    references: patch.references ?? current.references,
    decisions: patch.decisions ?? current.decisions,
    unresolved: patch.unresolved ?? current.unresolved,
    actors: patch.actors ?? current.actors,
    proposals: patch.proposals ?? current.proposals,
    approvals: patch.approvals ?? current.approvals,
    bindings: patch.bindings ?? current.bindings,
    quotes: patch.quotes ?? current.quotes,
    orders: patch.orders ?? current.orders,
    substitutions: patch.substitutions ?? current.substitutions,
    workPackages: patch.workPackages ?? current.workPackages,
    milestones: patch.milestones ?? current.milestones,
    evidence: patch.evidence ?? current.evidence,
    issues: patch.issues ?? current.issues,
    changeOrders: patch.changeOrders ?? current.changeOrders,
    auditEvents: patch.auditEvents ?? current.auditEvents,
    handover: patch.handover === undefined ? current.handover : patch.handover,
  }
  const currentDomain = {
    name: current.meta.name,
    brief: current.brief,
    direction: current.direction,
    references: current.references,
    decisions: current.decisions,
    unresolved: current.unresolved,
    actors: current.actors,
    proposals: current.proposals,
    approvals: current.approvals,
    bindings: current.bindings,
    quotes: current.quotes,
    orders: current.orders,
    substitutions: current.substitutions,
    workPackages: current.workPackages,
    milestones: current.milestones,
    evidence: current.evidence,
    issues: current.issues,
    changeOrders: current.changeOrders,
    auditEvents: current.auditEvents,
    handover: current.handover,
  }
  const domainChanged = JSON.stringify(nextDomain) !== JSON.stringify(currentDomain)
  return {
    ...current,
    graph,
    graphRevision: current.graphRevision + (options.graphChanged ? 1 : 0),
    domainRevision: current.domainRevision + (domainChanged ? 1 : 0),
    meta: { ...current.meta, name: nextDomain.name, updatedAt: now },
    brief: nextDomain.brief,
    direction: nextDomain.direction,
    references: nextDomain.references,
    decisions: nextDomain.decisions,
    unresolved: nextDomain.unresolved,
    actors: nextDomain.actors,
    proposals: nextDomain.proposals,
    approvals: nextDomain.approvals,
    bindings: nextDomain.bindings,
    quotes: nextDomain.quotes,
    orders: nextDomain.orders,
    substitutions: nextDomain.substitutions,
    workPackages: nextDomain.workPackages,
    milestones: nextDomain.milestones,
    evidence: nextDomain.evidence,
    issues: nextDomain.issues,
    changeOrders: nextDomain.changeOrders,
    auditEvents: nextDomain.auditEvents,
    handover: nextDomain.handover,
  }
}
