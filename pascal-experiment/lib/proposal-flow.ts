import { useScene, type AnyNode, type SceneGraph } from '@pascal-app/core'
import { billFor } from './wright-scene'
import { pascalToWright, sceneGraphSnapshot } from './wright-pascal'
import {
  dispatchTools,
  type DispatchResult,
  type ToolCall,
  type ToolCallbacks,
} from './wright-tools'
import type { WrightAsset, WrightScene } from './wright-types'
import {
  previewProjectTransaction,
  type ProjectTransaction,
  type ProjectDomainOperation,
  type ProjectTransactionInverse,
  type TransactionIssue,
} from './project-transaction'
import {
  type ProjectApproval,
  type ProjectDocumentPatch,
  type ProjectProposal,
  type WrightProjectDocument,
} from './project-document'
import { currentProject, saveProjectTransaction } from './wright-api'
import type { ProtectionViolation } from './protected-decisions'

/** Tools that may inspect the live model without changing graph, project, or provider state. */
export const READ_ONLY_TOOLS = new Set([
  'measure', 'describe_scene', 'list_scene', 'query_region', 'peek_room',
])

/** History controls are intentionally not replayed by the resolver or proposal simulator. */
const HISTORY_TOOLS = new Set(['undo', 'redo', 'restore_state'])

export function isReadOnlyTool(name: string): boolean {
  return READ_ONLY_TOOLS.has(name)
}

export interface ProposalProductChange {
  nodeId: string
  change: 'added' | 'changed' | 'removed'
  assetKey: string
  name: string
  category: string
  priceEgp: number | null
  retailer?: string
  url?: string
}

export interface ProposalRoomChange {
  id: string
  name: string
  nodeIds: string[]
}

export interface ProposalSideEffects {
  budgetTouched: boolean
  budget: number | null
  profileId?: string
  checkpoints: Record<string, SceneGraph>
  renderWaypoints: Array<string | null>
  lookZones: Array<{ id: string; name: string }>
}

export interface WrightProposal {
  id: string
  title: string
  summary: string
  calls: ToolCall[]
  results: DispatchResult[]
  baseGraph: SceneGraph
  proposedGraph: SceneGraph
  baseDocument: WrightProjectDocument
  candidateDocument: WrightProjectDocument | null
  transaction: ProjectTransaction
  proposalRecord: ProjectProposal
  baseGraphRevision: number
  baseDomainRevision: number
  changedNodeIds: string[]
  affectedRooms: ProposalRoomChange[]
  products: ProposalProductChange[]
  billDeltaEgp: number | null
  uncertainty: string[]
  protectionConflicts: ProtectionViolation[]
  validationFailures: TransactionIssue[]
  warnings: TransactionIssue[]
  sideEffects: ProposalSideEffects
}

export interface ProposalOutcome {
  proposal: WrightProposal | null
  results: DispatchResult[]
  /** True when the requested calls had no effective graph or deferred side effect. */
  noOp: boolean
  error?: string
}

export interface ApplyProposalResult {
  ok: boolean
  error?: string
  document?: WrightProjectDocument
  inverse?: ProjectTransactionInverse
  remote?: 'saved' | 'offline' | 'fixture'
}

export interface ApplyProposalCallbacks {
  onBudget?: (amount: number | null) => void
  onProfile?: (profileId: string) => void
  onCheckpoint?: (name: string, graph: SceneGraph) => void
  onRender?: (waypoint?: string | null) => void
  onLook?: (zoneId: string, zoneName: string) => void
}

const rec = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const clone = <T,>(value: T): T => structuredClone(value)

function graphToStore(graph: SceneGraph): void {
  useScene.getState().setScene(graph.nodes, graph.rootNodeIds, {
    collections: graph.collections,
    materials: graph.materials,
    installedPlugins: graph.installedPlugins,
  })
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

/** Run the real synchronous tool executor against a private store snapshot. */
function withIsolatedGraph<T>(baseGraph: SceneGraph, run: () => T): T {
  const liveGraph = sceneGraphSnapshot()
  const temporal = useScene.temporal.getState()
  const tracking = temporal.isTracking !== false
  if (tracking) temporal.pause()
  try {
    graphToStore(clone(baseGraph))
    return run()
  } finally {
    graphToStore(liveGraph)
    if (tracking && useScene.temporal.getState().isTracking === false) useScene.temporal.getState().resume()
  }
}

function sourceId(node: AnyNode): string {
  const wright = rec(rec(node.metadata).wright)
  return typeof wright.sourceId === 'string' ? wright.sourceId : node.id
}

function nodeKind(node: AnyNode): string {
  const wright = rec(rec(node.metadata).wright)
  return typeof wright.kind === 'string' ? wright.kind : node.type
}

function graphChanges(before: SceneGraph, after: SceneGraph): string[] {
  const beforeNodes = before.nodes as Record<string, AnyNode | undefined>
  const afterNodes = after.nodes as Record<string, AnyNode | undefined>
  const ids = new Set([...Object.keys(beforeNodes), ...Object.keys(afterNodes)])
  return [...ids].filter((id) => !sameJson(beforeNodes[id], afterNodes[id])).sort()
}

function inPolygon(point: [number, number], polygon: [number, number][]): boolean {
  let inside = false
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const current = polygon[index]!
    const prior = polygon[previous]!
    if (current[1] > point[1] !== prior[1] > point[1] && point[0] < ((prior[0] - current[0]) * (point[1] - current[1])) / (prior[1] - current[1]) + current[0]) inside = !inside
  }
  return inside
}

function pointNear(a: [number, number], b: [number, number], tolerance = 0.18): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance
}

function sceneItem(scene: WrightScene, id: string) {
  return scene.items.find((item) => item.id === id)
}

function zoneForPoint(scene: WrightScene, point: [number, number]): string[] {
  return scene.zones.filter((zone) => inPolygon(point, zone.polygon)).map((zone) => zone.id)
}

function roomsForNode(nodeId: string, before: SceneGraph, after: SceneGraph): Set<string> {
  const result = new Set<string>()
  const scenes = [pascalToWright(before), pascalToWright(after)]
  for (const scene of scenes) {
    const node = (before.nodes as Record<string, AnyNode | undefined>)[nodeId]
      ?? (after.nodes as Record<string, AnyNode | undefined>)[nodeId]
    if (!node) continue
    const kind = nodeKind(node)
    const source = sourceId(node)
    if (node.type === 'zone') result.add(source)
    const metadata = rec(rec(node.metadata).wright)
    if (typeof metadata.zoneId === 'string') result.add(metadata.zoneId)
    if (node.type === 'item') {
      const item = sceneItem(scene, source)
      if (item) for (const zoneId of zoneForPoint(scene, item.position)) result.add(zoneId)
    }
    if (kind === 'annotation') {
      const annotation = rec(metadata.annotation)
      const position = Array.isArray(annotation.position) && annotation.position.length === 2
        ? [Number(annotation.position[0]), Number(annotation.position[1])] as [number, number]
        : null
      if (position) for (const zoneId of zoneForPoint(scene, position)) result.add(zoneId)
    }
    if (node.type === 'wall' || node.type === 'door' || node.type === 'window') {
      const wallId = node.type === 'wall' ? source : String((node as AnyNode & { wallId?: string }).wallId ?? node.parentId ?? '')
      const wall = scene.walls.find((candidate) => candidate.id === wallId)
      if (wall) {
        const midpoint: [number, number] = [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2]
        for (const zone of scene.zones) {
          if (zone.polygon.some((point) => pointNear(point, wall.start) || pointNear(point, wall.end)) || inPolygon(midpoint, zone.polygon)) result.add(zone.id)
        }
      }
    }
  }
  return result
}

function roomsChanged(changedNodeIds: string[], before: SceneGraph, after: SceneGraph): ProposalRoomChange[] {
  const byId = new Map<string, ProposalRoomChange>()
  for (const nodeId of changedNodeIds) {
    for (const scene of [pascalToWright(before), pascalToWright(after)]) {
      for (const zone of scene.zones) {
        if (!byId.has(zone.id)) byId.set(zone.id, { id: zone.id, name: zone.name, nodeIds: [] })
      }
    }
    const roomIds = roomsForNode(nodeId, before, after)
    for (const roomId of roomIds) {
      const zone = [pascalToWright(before), pascalToWright(after)].flatMap((scene) => scene.zones).find((candidate) => candidate.id === roomId)
      const room = byId.get(roomId) ?? { id: roomId, name: zone?.name ?? roomId, nodeIds: [] }
      if (!room.nodeIds.includes(nodeId)) room.nodeIds.push(nodeId)
      byId.set(roomId, room)
    }
  }
  return [...byId.values()].filter((room) => room.nodeIds.length).map((room) => ({ ...room, nodeIds: room.nodeIds.sort() }))
}

function productChanges(before: WrightScene, after: WrightScene, assets: WrightAsset[]): ProposalProductChange[] {
  const assetByKey = new Map(assets.map((asset) => [asset.key, asset]))
  const beforeById = new Map(before.items.map((item) => [item.id, item]))
  const afterById = new Map(after.items.map((item) => [item.id, item]))
  const ids = new Set([...beforeById.keys(), ...afterById.keys()])
  return [...ids].flatMap((id) => {
    const previous = beforeById.get(id)
    const next = afterById.get(id)
    if (previous && next && sameJson(previous, next)) return []
    const item = next ?? previous
    if (!item) return []
    const asset = assetByKey.get(item.assetKey)
    const product = item.product
    const change: ProposalProductChange = {
      nodeId: id,
      change: !previous ? 'added' : !next ? 'removed' : 'changed',
      assetKey: item.assetKey,
      name: asset?.name ?? product?.title ?? item.assetKey,
      category: asset?.category ?? item.assetKey.split('.')[0] ?? 'item',
      priceEgp: product?.price_egp ?? asset?.price_egp ?? null,
      ...(asset?.retailer || product?.retailer ? { retailer: asset?.retailer ?? product?.retailer } : {}),
      ...(asset?.product_url || product?.url ? { url: asset?.product_url ?? product?.url } : {}),
    }
    return [change]
  }).sort((left, right) => left.nodeId.localeCompare(right.nodeId))
}

function protectionConflicts(calls: ToolCall[], before: WrightScene, document: WrightProjectDocument): ProtectionViolation[] {
  const retained = new Map(before.items.filter((item) => item.retained === true).map((item) => [item.id, item]))
  const violations: ProtectionViolation[] = []
  const itemRef = (call: ToolCall): string => {
    const args = call.arguments ?? {}
    return String(args.item_ref ?? args.item_id ?? args.target ?? '')
  }
  const resolveRetained = (ref: string) => retained.get(ref)
    ?? retained.get(ref.replace(/^item_/, ''))
    ?? before.items.find((item) => item.assetKey === ref || item.assetKey.includes(ref))
  for (const call of calls) {
    const refs = call.name === 'move_group' && Array.isArray(call.arguments?.item_refs)
      ? call.arguments.item_refs.map(String)
      : [itemRef(call)]
    for (const ref of refs) {
      const target = resolveRetained(ref)
      if (target && ['move_object', 'rotate_object', 'scale_object', 'move_group', 'swap_object'].includes(call.name)) {
        violations.push({ kind: 'retained-item', ref: target.id, reason: 'This item is Kept. Changing it needs your explicit approval.', severity: 'approval' })
      }
      if (target && call.name === 'delete_object') {
        violations.push({ kind: 'retained-item', ref: target.id, reason: 'This item is Kept. Release Keep before removing it.', severity: 'block' })
      }
      if (target && call.name === 'set_item_retained' && call.arguments?.retained === false) {
        violations.push({ kind: 'retained-item', ref: target.id, reason: 'Releasing Keep is a protected customer decision.', severity: 'approval' })
      }
    }
    if (document.direction && ['furnish_room', 'design_apartment', 'set_wall_material', 'set_floor_material', 'set_ceiling_material', 'set_room_type', 'apply_style_profile'].includes(call.name)) {
      violations.push({ kind: call.name === 'furnish_room' || call.name === 'design_apartment' || call.name === 'apply_style_profile' ? 'approved-direction' : 'approved-direction', ref: 'direction', reason: 'An approved direction is protected. This change needs explicit customer approval.', severity: 'approval' })
    }
  }
  const seen = new Set<string>()
  return violations.filter((violation) => {
    const key = `${violation.kind}:${violation.ref}:${violation.severity}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function sideEffectCallbacks(sideEffects: ProposalSideEffects): ToolCallbacks {
  return {
    // Side effects are recorded only. They are replayed after the persisted transaction succeeds.
    onBudget: (amount) => { sideEffects.budgetTouched = true; sideEffects.budget = amount },
    onProfile: (profileId) => { sideEffects.profileId = profileId },
    onCheckpoint: (name, graph) => { sideEffects.checkpoints[name] = clone(graph) },
    onRender: (waypoint) => { sideEffects.renderWaypoints.push(waypoint ?? null) },
    onLook: (id, name) => { sideEffects.lookZones.push({ id, name }) },
    // An Apply click is the explicit customer approval for approval-level protections.
    protectedDecisionApproval: true,
  }
}

function transactionActor(document: WrightProjectDocument, now: string): { actorId: string; operation?: ProjectDomainOperation } {
  const existing = document.actors.find((actor) => actor.role === 'customer')
  const actorId = existing?.id ?? 'actor-customer'
  if (existing) return { actorId }
  return {
    actorId,
    operation: {
      operationId: 'op-proposal-actor', kind: 'put', collection: 'actors',
      record: { id: actorId, role: 'customer', displayName: 'Homeowner', createdAt: now },
    },
  }
}

function buildProposalRecord(
  id: string,
  calls: ToolCall[],
  document: WrightProjectDocument,
  changedNodeIds: string[],
  rooms: ProposalRoomChange[],
  products: ProposalProductChange[],
  billDeltaEgp: number | null,
  uncertainty: string[],
  now: string,
): ProjectProposal {
  const productSummary = products.length ? ` ${products.length} catalog product${products.length === 1 ? '' : 's'} affected.` : ''
  return {
    id,
    title: `${calls.length} requested change${calls.length === 1 ? '' : 's'} for review`,
    summary: `Wright prepared ${rooms.length || 'the'} room${rooms.length === 1 ? '' : 's'} against the current Pascal graph.${productSummary}`,
    status: 'pending-approval',
    baseGraphRevision: document.graphRevision,
    affectedNodeIds: changedNodeIds,
    operationIds: calls.map((_call, index) => `proposal-call-${index + 1}`),
    billDeltaEgp,
    uncertainty,
    createdByActorId: document.actors.find((actor) => actor.role === 'customer')?.id ?? 'actor-customer',
    createdAt: now,
  }
}

function buildTransaction(
  document: WrightProjectDocument,
  proposalRecord: ProjectProposal,
  sideEffects: ProposalSideEffects,
  now: string,
  status: 'pending-approval' | 'approved',
  graphChanged: boolean,
  reason: string,
): ProjectTransaction {
  const actor = transactionActor(document, now)
  const operations: ProjectDomainOperation[] = []
  if (actor.operation) operations.push(actor.operation)
  operations.push({ operationId: 'op-proposal', kind: 'put', collection: 'proposals', record: { ...proposalRecord, status } })
  const projectPatch: ProjectDocumentPatch | undefined = sideEffects.budgetTouched
    ? { brief: { targetBudgetEgp: sideEffects.budget } }
    : undefined
  return {
    id: `${proposalRecord.id}:${status}`,
    baseGraphRevision: document.graphRevision,
    baseDomainRevision: document.domainRevision,
    actorId: actor.actorId,
    reason,
    createdAt: now,
    operations,
    ...(projectPatch ? { projectPatch } : {}),
    ...(graphChanged ? { graphChange: { changedNodeIds: proposalRecord.affectedNodeIds, summary: proposalRecord.summary } } : {}),
  }
}

function applyApproval(transaction: ProjectTransaction, proposal: ProjectProposal, document: WrightProjectDocument, now: string): ProjectTransaction {
  const actorId = transaction.actorId!
  const approved: ProjectProposal = { ...proposal, status: 'approved', decidedAt: now }
  const operations = transaction.operations.map((operation) => operation.kind === 'put' && operation.collection === 'proposals'
    ? { ...operation, record: approved }
    : operation)
  const approval: ProjectApproval = {
    id: `${proposal.id}:approval`, subjectType: 'proposal', subjectId: proposal.id,
    status: 'approved', graphRevision: transaction.graphChange ? document.graphRevision + 1 : document.graphRevision,
    actorId, createdAt: now, note: 'Customer approved the reviewed Pascal proposal.',
  }
  operations.push({ operationId: 'op-proposal-approval', kind: 'put', collection: 'approvals', record: approval })
  return { ...transaction, id: `${proposal.id}:approved`, operations, reason: 'Apply a customer-approved Wright proposal.' }
}

function validationIssues(results: DispatchResult[], previewErrors: TransactionIssue[]): TransactionIssue[] {
  return [
    ...results.filter((result) => !result.ok).map((result, index) => ({ code: 'TOOL_REJECTED', message: `${result.tool}: ${result.error ?? result.detail ?? 'tool was rejected'}`, path: `calls.${index}` })),
    ...previewErrors,
  ]
}

/** Prepare a proposal without touching the live graph, document, localStorage, or providers. */
export function proposeToolCalls(
  calls: ToolCall[],
  document: WrightProjectDocument,
  assets: WrightAsset[] = [],
): ProposalOutcome {
  if (!calls.length) return { proposal: null, results: [], noOp: true, error: 'There is nothing to propose.' }
  // Keep both halves of the proposal simulation detached from the active
  // project. The tool runner only knows about the graph today, but previewing
  // against a document clone makes that isolation explicit for future domain
  // aware tools too.
  const baseDocument = clone(document)
  const baseGraph = clone(baseDocument.graph)
  const baseScene = pascalToWright(baseGraph)
  if (calls.some((call) => HISTORY_TOOLS.has(call.name))) {
    const results = calls.map((call) => ({ tool: call.name, ok: false, error: 'Use the visible Undo or Redo control for history changes; Wright will not replay history from a proposal.' }))
    return { proposal: null, results, noOp: true, error: results[0]?.error }
  }

  const sideEffects: ProposalSideEffects = { budgetTouched: false, budget: null, checkpoints: {}, renderWaypoints: [], lookZones: [] }
  const simulated = withIsolatedGraph(baseGraph, () => {
    const results = dispatchTools(calls, sideEffectCallbacks(sideEffects))
    return { results, graph: sceneGraphSnapshot() }
  })
  const { results, graph: proposedGraph } = simulated
  const changedNodeIds = graphChanges(baseGraph, proposedGraph)
  const proposedScene = pascalToWright(proposedGraph)
  const products = productChanges(baseScene, proposedScene, assets)
  const billDeltaEgp = billFor(proposedScene).total - billFor(baseScene).total
  const rooms = roomsChanged(changedNodeIds, baseGraph, proposedGraph)
  const conflicts = protectionConflicts(calls, baseScene, baseDocument)
  const uncertainty = [
    ...results.filter((result) => result.ok && /structural verification required/i.test(result.detail ?? '')).map(() => 'Structural changes require professional verification before construction.'),
    ...(billFor(proposedScene).unpriced > 0 ? ['One or more affected bill lines have no current EGP price and remain unresolved.'] : []),
    ...products.filter((product) => product.priceEgp == null).map((product) => `${product.name} has no current EGP offer; it is preview-only until bound.`),
    ...(sideEffects.renderWaypoints.length ? ['A photoreal render is deferred until Apply and may incur provider cost.'] : []),
  ]
  const now = new Date().toISOString()
  const id = `proposal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const proposalRecord = buildProposalRecord(id, calls, baseDocument, changedNodeIds, rooms, products, billDeltaEgp, uncertainty, now)
  const transaction = buildTransaction(baseDocument, proposalRecord, sideEffects, now, 'pending-approval', changedNodeIds.length > 0, 'Prepare a Wright proposal for customer review.')
  const preview = previewProjectTransaction(baseDocument, transaction, proposedGraph)
  const failures = validationIssues(results, preview.errors)
  const effectiveSideEffect = sideEffects.budgetTouched || Boolean(sideEffects.profileId) || Object.keys(sideEffects.checkpoints).length > 0 || sideEffects.renderWaypoints.length > 0
  // A blocked/invalid request is not a silent no-op: retain it as a review card so the
  // customer can see the exact protection or validation conflict that stopped it.
  const noOp = changedNodeIds.length === 0 && !effectiveSideEffect && failures.length === 0 && conflicts.length === 0
  if (noOp) return { proposal: null, results, noOp: true, error: 'Wright found no effective change in the current Pascal graph.' }
  const proposal: WrightProposal = {
    id,
    title: proposalRecord.title,
    summary: proposalRecord.summary,
    calls: clone(calls),
    results: clone(results),
    baseGraph,
    proposedGraph: clone(proposedGraph),
    baseDocument,
    candidateDocument: preview.document ? clone(preview.document) : null,
    transaction,
    proposalRecord,
    baseGraphRevision: document.graphRevision,
    baseDomainRevision: document.domainRevision,
    changedNodeIds,
    affectedRooms: rooms,
    products,
    billDeltaEgp,
    uncertainty: [...new Set(uncertainty)],
    protectionConflicts: conflicts,
    validationFailures: failures,
    warnings: preview.warnings,
    sideEffects: clone(sideEffects),
  }
  return { proposal, results, noOp: false }
}

function setAppliedGraph(graph: SceneGraph): void {
  const before = sceneGraphSnapshot()
  if (sameJson(before, graph)) return
  const temporal = useScene.temporal.getState()
  if (temporal.isTracking === false) {
    graphToStore(clone(graph))
    return
  }
  temporal.pause()
  try {
    graphToStore(before)
    temporal.resume()
    graphToStore(clone(graph))
  } finally {
    if (useScene.temporal.getState().isTracking === false) useScene.temporal.getState().resume()
  }
}

/**
 * Re-check the exact graph and independent domain revision, persist one approved transaction,
 * then expose its graph in Pascal. An offline or conflicting save leaves the live graph intact.
 */
export async function applyProposal(proposal: WrightProposal, callbacks: ApplyProposalCallbacks = {}): Promise<ApplyProposalResult> {
  const document = currentProject()
  if (!document) return { ok: false, error: 'Open the project before applying a proposal.' }
  if (document.domainRevision !== proposal.baseDomainRevision) {
    return { ok: false, error: 'This proposal is stale because the project changed. Review it again before applying.' }
  }
  const liveGraph = sceneGraphSnapshot()
  if (!sameJson(liveGraph, proposal.baseGraph) || !sameJson(document.graph, proposal.baseGraph)) {
    return { ok: false, error: 'This proposal is stale because the live Pascal graph changed. Review it again before applying.' }
  }
  if (proposal.validationFailures.length) return { ok: false, error: proposal.validationFailures.map((issue) => issue.message).join('; ') }
  const now = new Date().toISOString()
  // Pascal can emit a no-op autosave after the isolated proposal preview restores the exact
  // live graph. That advances only graphRevision; rejecting the already-reviewed proposal in
  // that case is a false conflict. Rebase only when BOTH persisted and live graphs still match
  // the reviewed base byte-for-byte. Any real graph or domain change remains a hard stale block.
  const rebasedRecord = document.graphRevision === proposal.baseGraphRevision
    ? proposal.proposalRecord
    : { ...proposal.proposalRecord, baseGraphRevision: document.graphRevision }
  const rebasedTransaction = document.graphRevision === proposal.baseGraphRevision
    ? proposal.transaction
    : {
        ...proposal.transaction,
        baseGraphRevision: document.graphRevision,
        baseDomainRevision: document.domainRevision,
        operations: proposal.transaction.operations.map((operation) => operation.kind === 'put' && operation.collection === 'proposals'
          ? { ...operation, record: rebasedRecord }
          : operation),
      }
  const transaction = applyApproval(rebasedTransaction, rebasedRecord, document, now)
  try {
    const saved = await saveProjectTransaction(transaction, proposal.proposedGraph, { commitOnOffline: false })
    if (saved.remote === 'offline') return { ok: false, error: 'The proposal was not applied because the project could not be saved. Your graph is unchanged.', remote: saved.remote }
    setAppliedGraph(proposal.proposedGraph)
    if (proposal.sideEffects.budgetTouched) callbacks.onBudget?.(proposal.sideEffects.budget)
    if (proposal.sideEffects.profileId) callbacks.onProfile?.(proposal.sideEffects.profileId)
    for (const [name, graph] of Object.entries(proposal.sideEffects.checkpoints)) callbacks.onCheckpoint?.(name, graph)
    for (const waypoint of proposal.sideEffects.renderWaypoints) callbacks.onRender?.(waypoint)
    for (const zone of proposal.sideEffects.lookZones) callbacks.onLook?.(zone.id, zone.name)
    return { ok: true, document: saved.document, inverse: saved.inverse, remote: saved.remote }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function rejectProposal(proposal: WrightProposal): { id: string; changed: false; proposalId: string } {
  // Rejection is intentionally local and ephemeral until the product has a dedicated rejected-record action.
  return { id: `rejected-${proposal.id}`, changed: false, proposalId: proposal.id }
}

/** Dispatch a read-only resolver round directly; a mutation call is rejected before dispatch. */
export function dispatchAskReadOnly(calls: ToolCall[], callbacks: ToolCallbacks = {}): DispatchResult[] {
  const invalid = calls.find((call) => !isReadOnlyTool(call.name))
  if (invalid) return [{ tool: invalid.name, ok: false, error: 'This action must be reviewed as a proposal before it can change the apartment.' }]
  return dispatchTools(calls, callbacks)
}
