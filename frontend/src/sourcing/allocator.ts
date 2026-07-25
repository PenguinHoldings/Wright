/**
 * Budget allocator (W4) — the agentic-sourcing core. Given a target project budget, fit the
 * finish grades across the scope so the total lands under it, spending the budget on the
 * biggest surfaces first and surfacing the trade-off in plain language ("premium marble in
 * the reception; the bedrooms stay standard"). Furniture is treated as a fixed cost (the
 * user picked specific pieces); the flexible lever is the finish grade per surface.
 *
 * This is a PURE function over priced quantities — the catalog/pricing is injected as a
 * `pricer`, so the allocator has no async dependency and is trivially testable.
 */
import type { FinishLine } from './quantities'
import { GRADES, type Grade } from './finishes'

export interface AllocatedLine {
  line: FinishLine
  grade: Grade
  cost: number
}

export interface Allocation {
  lines: AllocatedLine[]
  finishesTotal: number
  furnitureTotal: number
  total: number
  target: number
  /** True when the allocated total fits the target. */
  withinBudget: boolean
  /** EGP over target at the cheapest possible (all-economy) finish mix — 0 when the budget
   *  is reachable. A positive value means even stripping to economy can't fit. */
  shortfall: number
  /** Plain-language trade-off lines for the UI / the resolver. */
  notes: string[]
}

/** A pricer: cost (EGP) of one finish line at a grade. Unpriceable lines return null and are
 *  carried at 0 (the caller already flags approximate totals). */
export type Pricer = (line: FinishLine, grade: Grade) => number | null

const priceAt = (pricer: Pricer, line: FinishLine, grade: Grade): number => pricer(line, grade) ?? 0

/**
 * Allocate grades across finish lines to fit `target`. Policy: greedily give the biggest
 * surfaces the highest grade the remaining budget allows (largest area first) — the mix a
 * designer would defend ("spend it where the eye lands"). Deterministic and explainable.
 */
export function allocateBudget(
  lines: FinishLine[],
  pricer: Pricer,
  furnitureTotal: number,
  target: number,
): Allocation {
  // Baseline: everyone at economy. If even that busts the budget, we can't fit — report it.
  const economyTotal = lines.reduce((s, l) => s + priceAt(pricer, l, 'economy'), 0)
  const floor = economyTotal + furnitureTotal
  const budgetForFinishes = target - furnitureTotal

  // Largest surfaces first — that's where grade spend is most visible.
  const order = [...lines].sort((a, b) => b.areaM2 - a.areaM2)
  const chosen = new Map<FinishLine, Grade>()
  for (const l of lines) chosen.set(l, 'economy')

  let spent = economyTotal
  const notes: string[] = []

  if (floor <= target) {
    // Budget is reachable — upgrade the biggest surfaces as far as the remainder allows.
    for (const l of order) {
      // try premium, then standard; keep the best grade whose *delta* over the current pick fits.
      for (const grade of [...GRADES].reverse()) { // premium, standard, economy
        if (grade === 'economy') break
        const delta = priceAt(pricer, l, grade) - priceAt(pricer, l, chosen.get(l)!)
        if (delta > 0 && spent + delta <= budgetForFinishes) {
          spent += delta
          chosen.set(l, grade)
          break
        }
      }
    }
  } else {
    // Unreachable even at economy — leave everything at economy and say by how much.
    notes.push(`Even at economy finishes, the scope is EGP ${Math.round(floor - target).toLocaleString('en-EG')} over budget. Consider fewer premium furniture pieces or a smaller scope.`)
  }

  const allocated: AllocatedLine[] = lines.map((l) => {
    const grade = chosen.get(l)!
    return { line: l, grade, cost: priceAt(pricer, l, grade) }
  })
  const finishesTotal = allocated.reduce((s, a) => s + a.cost, 0)
  const total = finishesTotal + furnitureTotal

  // Trade-off narration: name the premium surfaces and the ones held at economy.
  const premium = allocated.filter((a) => a.grade === 'premium').map((a) => a.line.material)
  const heldEconomy = allocated.filter((a) => a.grade === 'economy').map((a) => a.line.material)
  if (floor <= target) {
    if (premium.length) notes.push(`Premium: ${[...new Set(premium)].join(', ')}.`)
    if (heldEconomy.length) notes.push(`Held at economy to fit budget: ${[...new Set(heldEconomy)].join(', ')}.`)
    if (!premium.length && !heldEconomy.length) notes.push('Standard grade throughout fits the budget.')
  }

  return {
    lines: allocated,
    finishesTotal,
    furnitureTotal,
    total,
    target,
    withinBudget: total <= target,
    shortfall: Math.max(0, Math.round(floor - target)),
    notes,
  }
}
