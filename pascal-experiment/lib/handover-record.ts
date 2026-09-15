// Handover assembly (plan §H: "Handover includes completion review, defects/punch list,
// warranty/product records, final cost, and an as-built project revision"). This assembles a
// finished-home summary from the governed document: the as-built revision, a reconciled final
// cost (committed bill + approved change orders), the defect punch list grouped by state, and
// whether the home is ready for the customer's acceptance. Pure — it reads the record, it does
// not accept anything (acceptance is a governed, customer-owned transaction).

import type {
  ProjectSpecificationBinding,
  ProjectIssue,
  ProjectChangeOrder,
  ProjectWorkPackage,
  ProjectHandover,
} from './project-document'
import { projectBindingsBill } from './domain-bill'

export interface HandoverInput {
  graphRevision: number
  bindings: ProjectSpecificationBinding[]
  issues: ProjectIssue[]
  changeOrders: ProjectChangeOrder[]
  workPackages: ProjectWorkPackage[]
  handover?: ProjectHandover | null
}

export interface HandoverSummary {
  asBuiltRevision: number
  committedEgp: number
  changeOrderDeltaEgp: number
  finalCostEgp: number
  defects: { open: number; resolved: number; acceptedAsIs: number }
  /** Human-readable list of what still blocks acceptance. Empty ⇒ ready. */
  outstanding: string[]
  packagesComplete: number
  packagesTotal: number
  accepted: boolean
  readyForAcceptance: boolean
}

export function assembleHandover(input: HandoverInput): HandoverSummary {
  const committedEgp = projectBindingsBill(input.bindings).committedTotalEgp
  const changeOrderDeltaEgp = input.changeOrders
    .filter((order) => order.status === 'approved' || order.status === 'applied')
    .reduce((sum, order) => sum + (order.costDeltaEgp ?? 0), 0)

  const open = input.issues.filter((issue) => issue.status === 'open' || issue.status === 'in-review')
  const resolved = input.issues.filter((issue) => issue.status === 'resolved').length
  const acceptedAsIs = input.issues.filter((issue) => issue.status === 'accepted-as-is').length

  const packagesTotal = input.workPackages.length
  const packagesComplete = input.workPackages.filter((pkg) => pkg.status === 'accepted' || pkg.status === 'complete').length

  const outstanding: string[] = []
  for (const issue of open) {
    outstanding.push(`${issue.severity === 'blocking' ? 'Blocking defect' : 'Open defect'}: ${issue.title}`)
  }
  const unfinished = input.workPackages.filter((pkg) => pkg.status !== 'accepted' && pkg.status !== 'complete')
  for (const pkg of unfinished) {
    outstanding.push(`Work package not accepted: ${pkg.title}`)
  }

  const accepted = input.handover?.status === 'accepted'
  // Ready only when nothing blocks and there is real completed work to hand over.
  const readyForAcceptance = outstanding.length === 0 && packagesTotal > 0 && packagesComplete === packagesTotal

  return {
    asBuiltRevision: input.graphRevision,
    committedEgp,
    changeOrderDeltaEgp,
    finalCostEgp: committedEgp + changeOrderDeltaEgp,
    defects: { open: open.length, resolved, acceptedAsIs },
    outstanding,
    packagesComplete,
    packagesTotal,
    accepted,
    readyForAcceptance,
  }
}
