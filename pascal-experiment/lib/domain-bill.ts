// Bill projection from the canonical project domain (plan §G: "the bill separates
// exact purchasable products; finish systems; custom fabrication; labor/installation;
// delivery, tax, contingency; current price and stock timestamp; substitutions and
// approvals"). This computes the honest, state-separated totals from the revision-bound
// ProjectSpecificationBinding records — not from the transient scene — so "what is real,
// what is estimated, what is stale" is a property of the governed document.
//
// Only `exact` (placeable + current-priced) lines are committed into the real total.
// `quoted` and `allowance` are separate estimate totals; `stale` is surfaced but never
// counted as current; `unresolved` is count-only (no purchasable price yet).

import type { ProjectSpecificationBinding, WrightProjectDocument } from './project-document'

export type BindingStatus = ProjectSpecificationBinding['status']

export interface DomainBillLine {
  id: string
  label: string
  status: BindingStatus
  quantity: number
  unitPriceEgp: number | null
  subtotalEgp: number | null
  deliveryEgp: number | null
  installationEgp: number | null
  /** True when the line's price is EGP-denominated and present. */
  priced: boolean
}

export interface DomainBillProjection {
  currency: 'EGP'
  lines: DomainBillLine[]
  /** Subtotal by state — never blended together. */
  byState: Record<BindingStatus, number>
  counts: Record<BindingStatus, number>
  /** Sum of delivery / installation across priced lines that would actually be ordered. */
  deliveryTotal: number
  installationTotal: number
  /** The honest committed total: exact & current lines only. */
  committedTotalEgp: number
  /** Estimate cushion beyond committed: quoted + allowance. */
  estimatedTotalEgp: number
  /** Value sitting on stale offers that must be re-priced before it can be trusted. */
  staleTotalEgp: number
  unresolvedCount: number
}

const STATUSES: BindingStatus[] = ['exact', 'quoted', 'allowance', 'stale', 'unresolved']

function emptyRecord(): Record<BindingStatus, number> {
  return { exact: 0, quoted: 0, allowance: 0, stale: 0, unresolved: 0 }
}

function lineFromBinding(binding: ProjectSpecificationBinding): DomainBillLine {
  const quantity = binding.quantity ?? 1
  const unitPriceEgp = binding.offer?.priceEgp ?? null
  const priced = unitPriceEgp != null
  return {
    id: binding.id,
    label: binding.label,
    status: binding.status,
    quantity,
    unitPriceEgp,
    subtotalEgp: priced ? unitPriceEgp! * quantity : null,
    deliveryEgp: binding.offer?.deliveryEgp ?? null,
    installationEgp: binding.offer?.installationEgp ?? null,
    priced,
  }
}

/** Project a state-separated bill from a list of specification bindings. */
export function projectBindingsBill(bindings: ProjectSpecificationBinding[]): DomainBillProjection {
  const lines = bindings.map(lineFromBinding)
  const byState = emptyRecord()
  const counts = emptyRecord()
  let deliveryTotal = 0
  let installationTotal = 0

  for (const line of lines) {
    counts[line.status] += 1
    if (line.subtotalEgp != null) byState[line.status] += line.subtotalEgp
    // Delivery/installation only accrue on lines that would actually be ordered
    // (committed or estimated), never on stale or unresolved ones.
    if (line.status === 'exact' || line.status === 'quoted' || line.status === 'allowance') {
      deliveryTotal += line.deliveryEgp ?? 0
      installationTotal += line.installationEgp ?? 0
    }
  }

  return {
    currency: 'EGP',
    lines,
    byState,
    counts,
    deliveryTotal,
    installationTotal,
    committedTotalEgp: byState.exact,
    estimatedTotalEgp: byState.quoted + byState.allowance,
    staleTotalEgp: byState.stale,
    unresolvedCount: counts.unresolved,
  }
}

/** Convenience: project the bill for a whole project document. */
export function projectDocumentBill(document: Pick<WrightProjectDocument, 'bindings'>): DomainBillProjection {
  return projectBindingsBill(document.bindings ?? [])
}

export const DOMAIN_BILL_STATUSES = STATUSES
