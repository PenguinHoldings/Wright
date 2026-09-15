// Governed "issue work packages" transaction (plan §H). Turns the approved, bound design into
// issued contractor work packages + milestones through the transaction engine. Like binding,
// this is a governed write: packages reference real bindings on a named revision, so a later
// graph change can block them rather than silently mutating a contractor's scope. It derives
// packages from the document's own bindings (mapped back to rooms via the scene projection),
// so every referenced binding id genuinely exists in the document. Pure — returns the transaction.

import type { WrightProjectDocument, ProjectWorkPackage, ProjectMilestone, ProjectActor } from './project-document'
import type { ProjectTransaction, ProjectDomainOperation } from './project-transaction'
import { pascalToWright } from './wright-pascal'
import { sceneSummary } from './wright-scene'
import { deriveWorkPackages, type BuildBinding } from './work-packages'

const rec = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})

export interface IssuePackagesOptions {
  now?: string
  actorId?: string
  actorName?: string
}

export interface IssuePackagesResult {
  transaction: ProjectTransaction
  packageCount: number
}

export function buildWorkPackageTransaction(document: WrightProjectDocument, options: IssuePackagesOptions = {}): IssuePackagesResult {
  const now = options.now ?? new Date().toISOString()

  // graph node key -> wright sourceId (the scene item id)
  const nodes = rec((document.graph as unknown as { nodes?: unknown }).nodes)
  const nodeToSource = new Map<string, string>()
  for (const [key, rawNode] of Object.entries(nodes)) {
    const sourceId = rec(rec(rec(rawNode).metadata).wright).sourceId
    if (typeof sourceId === 'string') nodeToSource.set(key, sourceId)
  }

  // scene item sourceId -> zone id
  const scene = pascalToWright(document.graph)
  const summary = sceneSummary(scene)
  const sourceToZone = new Map<string, string>()
  for (const item of summary.items) if (item.zone) sourceToZone.set(item.id, item.zone)

  // Map the document's real bindings back to rooms so packages reference existing binding ids.
  const buildBindings: BuildBinding[] = document.bindings.flatMap((binding) => {
    const sourceId = nodeToSource.get(binding.nodeId)
    const roomId = sourceId ? sourceToZone.get(sourceId) : undefined
    if (!roomId) return []
    return [{ id: binding.id, roomId, kind: binding.kind, nodeId: binding.nodeId }]
  })

  const structural = (scene.annotations ?? [])
    .filter((annotation) => annotation.kind === 'remove_wall')
    .map((annotation) => ({ id: annotation.id, description: `remove wall ${annotation.wallId ?? ''}`.trim() }))

  const { packages, milestones } = deriveWorkPackages({
    graphRevision: document.graphRevision,
    rooms: scene.zones.map((zone) => ({ id: zone.id, name: zone.name })),
    bindings: buildBindings,
    structural,
    now,
  })

  const operations: ProjectDomainOperation[] = []

  const existingCustomer = document.actors.find((actor) => actor.role === 'customer')
  const actorId = options.actorId ?? existingCustomer?.id ?? 'actor-customer'
  if (!document.actors.some((actor) => actor.id === actorId)) {
    const actor: ProjectActor = { id: actorId, role: 'customer', displayName: options.actorName ?? 'Homeowner', createdAt: now }
    operations.push({ operationId: 'op-actor', kind: 'put', collection: 'actors', record: actor })
  }

  for (const pkg of packages) {
    const issued: ProjectWorkPackage = { ...pkg, status: 'issued', updatedAt: now }
    operations.push({ operationId: `op-wp-${pkg.id}`, kind: 'put', collection: 'workPackages', record: issued })
  }
  for (const milestone of milestones) {
    const record: ProjectMilestone = { ...milestone, status: 'ready-for-review', graphRevision: document.graphRevision }
    operations.push({ operationId: `op-ms-${milestone.id}`, kind: 'put', collection: 'milestones', record })
  }

  const transaction: ProjectTransaction = {
    id: `tx-issue-${Date.parse(now) || 0}`,
    baseGraphRevision: document.graphRevision,
    baseDomainRevision: document.domainRevision,
    actorId,
    reason: 'Issue contractor work packages for the approved design.',
    createdAt: now,
    operations,
  }
  return { transaction, packageCount: packages.length }
}
