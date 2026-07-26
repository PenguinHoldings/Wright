/**
 * Build programme — the last derivation in the chain, and the one that turns a design into
 * a job.
 *
 * The Bill says what it costs. The scope of work (scope.ts) says what work happens and how
 * each step is signed off. This module adds the only two things missing before someone can
 * actually commit: HOW LONG each milestone takes, and WHEN it happens. With those, the
 * milestone list becomes a programme a buyer can accept and a crew can be held to.
 *
 * Durations are estimates, and the UI must say so. They are not invented per-render though —
 * each milestone's duration is a fixed base plus a rate against the quantity that actually
 * drives it (m² of finishes, number of MEP points, number of items). Same scene, same
 * programme, every time; a bigger flat honestly takes longer.
 */
import type { Scene } from '../scene/types'
import { zoneFloorArea } from './quantities'
import { scopeOfWork, type Milestone } from './scope'

/** Working days per week — Cairo sites run Saturday to Thursday. */
const WORKING_DAYS_PER_WEEK = 6

/** Deposit taken to schedule the crew and place the material orders. */
export const DEPOSIT_RATE = 0.3

export interface ProgrammePhase {
  milestone: Milestone
  /** Working days. */
  days: number
  /** Working-day offset from handover of the deposit. */
  startDay: number
  /** Calendar date the phase is expected to complete. */
  endsOn: Date
  /** Needs a licensed engineer's certificate before Wright will release the phase. */
  structural: boolean
}

export interface Programme {
  phases: ProgrammePhase[]
  /** Total working days across every phase. */
  totalDays: number
  /** Approximate calendar weeks, rounded up — the number a buyer actually asks for. */
  weeks: number
  /** Expected completion. */
  completesOn: Date
}

/** Duration model per milestone, in working days: a fixed mobilisation cost plus a rate
 *  against the driving quantity. Kept in one table so the estimates can be argued with. */
const DURATION: Record<string, { base: number; per: number }> = {
  // Strip out, cart away, make good. Driven by m² of wall removed.
  demolition: { base: 3, per: 0.4 },
  // Chase, run, test, and inspect before anything closes up. Driven by point count.
  first_fix_mep: { base: 4, per: 0.8 },
  // The long pole on every fit-out: prep, apply, cure, second coat. Driven by m² of finish.
  finishes: { base: 6, per: 0.12 },
  // Delivery slots, assembly, snagging. Driven by item count.
  fit_out: { base: 3, per: 0.25 },
}

/** The quantity that drives each milestone's duration. Falls back to the work-item count so
 *  a milestone added later still gets a sane number instead of its bare base. */
function driver(id: string, milestone: Milestone, scene: Scene): number {
  if (id === 'finishes') return scene.zones.reduce((s, z) => s + zoneFloorArea(z), 0)
  if (id === 'fit_out') return scene.items.length
  return milestone.items.length
}

function addWorkingDays(from: Date, days: number): Date {
  // Working days → calendar days at a 6-day week, then land on a real date.
  const calendar = Math.round((days * 7) / WORKING_DAYS_PER_WEEK)
  const d = new Date(from)
  d.setDate(d.getDate() + calendar)
  return d
}

/**
 * Build the programme for a scene. `start` defaults to today; pass it explicitly in tests
 * (and anywhere a stable date matters) so the output doesn't move overnight.
 */
export function programmeFor(scene: Scene, start: Date = new Date()): Programme {
  const milestones = scopeOfWork(scene)
  const phases: ProgrammePhase[] = []
  let cursor = 0

  for (const milestone of milestones) {
    const model = DURATION[milestone.id] ?? { base: 3, per: 0.5 }
    const days = Math.max(1, Math.round(model.base + model.per * driver(milestone.id, milestone, scene)))
    phases.push({
      milestone,
      days,
      startDay: cursor,
      endsOn: addWorkingDays(start, cursor + days),
      structural: milestone.items.some((i) => i.structural),
    })
    cursor += days
  }

  return {
    phases,
    totalDays: cursor,
    weeks: Math.max(1, Math.ceil(cursor / WORKING_DAYS_PER_WEEK)),
    completesOn: addWorkingDays(start, cursor),
  }
}

/**
 * A stable reference for the job, derived from the project name — same project, same
 * reference, across reloads. Not a real order number; there is no order system behind it.
 */
export function jobReference(scene: Scene): string {
  let h = 0
  for (const ch of scene.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `WR-${String(h % 100000).padStart(5, '0')}`
}
