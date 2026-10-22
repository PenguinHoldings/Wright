/**
 * The Wright package (docs/archive/REWORK.md §5): everything a contractor and the owner need, compiled from
 * the design — bill of quantities, trade drawings, buying plan, stage checklists — on top of the
 * services layer.
 */
import type { ResolvedDesign } from '../resolve'
import { computeBoq, type Boq } from './boq'
import { buyingPlan, checklists, type BuyItem, type Checklist } from './buying'
import { drawings, type Sheet } from './drawings'
import type { ServicePoint } from './services'

export interface WrightPackage {
  boq: Boq
  sheets: Sheet[]
  buying: BuyItem[]
  checklists: Checklist[]
  points: ServicePoint[]
}

export function buildPackage(r: ResolvedDesign): WrightPackage {
  const boq = computeBoq(r)
  const sheets = drawings(r, boq.points)
  return { boq, sheets, buying: buyingPlan(r, boq, boq.points), checklists: checklists(r, boq, sheets, boq.points), points: boq.points }
}

export * from './services'
export * from './boq'
export * from './drawings'
export * from './buying'
export * from './ask'
