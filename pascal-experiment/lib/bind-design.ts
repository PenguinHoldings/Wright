// Governed "bind the design" transaction (plan §G/§4). Turning placed products into
// canonical ProjectSpecificationBindings is a governed action, NOT an automatic side effect
// of editing the scene — bindings are revision-bound commercial records, so they are created
// through the transaction engine (which validates, checkpoints, and can invalidate/roll back),
// never silently derived on every save. This builds a valid ProjectTransaction that puts one
// binding per placed item onto the approved graph revision. Pure — it returns the transaction;
// the caller commits it through saveProjectTransaction.

import type { WrightProjectDocument, ProjectSpecificationBinding } from './project-document'
import type { ProjectTransaction, ProjectDomainOperation } from './project-transaction'

const rec = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})

export interface BindDesignOptions {
  now?: string
  actorId?: string
  actorName?: string
}

export interface BindDesignResult {
  transaction: ProjectTransaction
  /** Number of item bindings the transaction will put. Zero ⇒ nothing to bind. */
  bindingCount: number
}

export function buildBindingTransaction(document: WrightProjectDocument, options: BindDesignOptions = {}): BindDesignResult {
  const now = options.now ?? new Date().toISOString()
  const nodes = rec((document.graph as unknown as { nodes?: unknown }).nodes)
  const operations: ProjectDomainOperation[] = []

  const existingCustomer = document.actors.find((actor) => actor.role === 'customer')
  const actorId = options.actorId ?? existingCustomer?.id ?? 'actor-customer'
  if (!document.actors.some((actor) => actor.id === actorId)) {
    operations.push({
      operationId: 'op-actor', kind: 'put', collection: 'actors',
      record: { id: actorId, role: 'customer', displayName: options.actorName ?? 'Homeowner', createdAt: now },
    })
  }

  let bindingCount = 0
  for (const [nodeKey, rawNode] of Object.entries(nodes)) {
    const wright = rec(rec(rec(rawNode).metadata).wright)
    if (wright.kind !== 'item') continue
    const product = rec(wright.product)
    const title = typeof product.title === 'string' && product.title
      ? product.title
      : typeof wright.assetKey === 'string' ? wright.assetKey : 'Item'
    const price = typeof product.price_egp === 'number' ? product.price_egp : null
    const url = typeof product.url === 'string' && product.url ? product.url : undefined
    const priced = price != null

    const binding: ProjectSpecificationBinding = {
      id: `binding-${nodeKey}`,
      nodeId: nodeKey,
      kind: 'product',
      // Priced products bind as exact/current; unpriced ones bind as unresolved so they
      // stay visible without ever entering the committed total.
      status: priced ? 'exact' : 'unresolved',
      graphRevision: document.graphRevision,
      label: title,
      quantity: 1,
      unit: 'each',
      identity: { variant: title },
      // Exact bindings require a SKU or written specification; the product title is the spec.
      specification: priced ? title : undefined,
      offer: priced ? { priceEgp: price, asOf: now, sourceUrl: url } : undefined,
      createdAt: now,
      updatedAt: now,
    }
    operations.push({ operationId: `op-bind-${nodeKey}`, kind: 'put', collection: 'bindings', record: binding })
    bindingCount += 1
  }

  const transaction: ProjectTransaction = {
    id: `tx-bind-${Date.parse(now) || 0}`,
    baseGraphRevision: document.graphRevision,
    baseDomainRevision: document.domainRevision,
    actorId,
    reason: 'Bind placed products to the approved design revision.',
    createdAt: now,
    operations,
  }
  return { transaction, bindingCount }
}
