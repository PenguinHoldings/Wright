/**
 * Deterministic budget fitting: choose a grade per room so the total lands at or under the
 * budget, upgrading the rooms that matter most first. No LLM arithmetic, ever.
 */
import { computeBom } from './bom'
import { plan as getPlan } from './data'
import { setGrade } from './design'
import { ensurePlan } from './layout/draft'
import { resolveDesign } from './resolve'
import { GRADES, type Design, type Grade, type RoomType } from './types'

/** Default priorities for this segment: guests see the reception first. */
const DEFAULT_WEIGHT: Partial<Record<RoomType, number>> = { reception: 3, entrance: 2, kitchen: 2, master: 2, bath: 1.5, guest_wc: 1.5 }

export interface FitResult {
  design: Design
  total: number
  budget: number
  fits: boolean
  /** Room id → grade chosen. */
  grades: Record<string, Grade>
  message: string
}

export function totalOf(d: Design): number {
  return computeBom(resolveDesign(d)).total
}

export function fitBudget(base: Design, budget: number, priorities: string[] = []): FitResult {
  ensurePlan(base)
  const plan = getPlan(base.plan)
  const weight = (roomId: string) => {
    const room = plan.rooms.find((r) => r.id === roomId)!
    return (priorities.includes(roomId) || priorities.includes(room.type) ? 4 : 1) * (DEFAULT_WEIGHT[room.type] ?? 1)
  }

  // Start everything at Lux (the floor for this segment), whole-home grade Lux.
  let d: Design = { ...setGrade(base, 'lux'), budget_egp: budget }
  const grades: Record<string, Grade> = Object.fromEntries(plan.rooms.map((r) => [r.id, 'lux' as Grade]))
  let total = totalOf(d)
  if (total > budget) {
    return {
      design: d, total, budget, fits: false, grades,
      message: `The lowest grade (Lux) costs EGP ${Math.round(total).toLocaleString('en-US')}, above the budget.`,
    }
  }

  // Level-by-level, priority-first greedy: bring rooms up one grade at a time (all affordable
  // Super Lux upgrades before any Ultra), most important rooms first, ties → the cheapest.
  for (;;) {
    let best: { roomId: string; grade: Grade; next: Design; total: number; weight: number; level: number } | null = null
    for (const room of plan.rooms) {
      const current = grades[room.id]!
      const i = GRADES.indexOf(current)
      if (i >= GRADES.length - 1) continue
      const up = GRADES[i + 1]!
      const next = setGrade(d, up, room.id)
      const t = totalOf(next)
      if (t > budget) continue
      const w = weight(room.id)
      const level = i + 1
      const better = !best || level < best.level || (level === best.level && (w > best.weight || (w === best.weight && t < best.total)))
      if (better) best = { roomId: room.id, grade: up, next, total: t, weight: w, level }
    }
    if (!best) break
    d = best.next
    total = best.total
    grades[best.roomId] = best.grade
  }

  // If every room reached the same grade, promote it to the whole-home grade (keeps doors in step).
  const uniform = new Set(Object.values(grades))
  if (uniform.size === 1) {
    const g = [...uniform][0]!
    const promoted = { ...setGrade(d, g), budget_egp: budget }
    const t = totalOf(promoted)
    if (t <= budget) { d = promoted; total = t }
  }

  return {
    design: d, total, budget, fits: true, grades,
    message: `Fits at EGP ${Math.round(total).toLocaleString('en-US')} of ${Math.round(budget).toLocaleString('en-US')}.`,
  }
}
