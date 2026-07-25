/**
 * Scope of work (W4) — the verification contract, derived from the IR. Where the Bill answers
 * "what does it cost", the scope answers "what work happens, in what order, and how is each
 * step signed off". It is the artifact a contractor quotes labour against and Wright inspects
 * milestones against — the thing that stops the transaction leaking offline into an
 * undocumented handshake.
 *
 * Everything here is READ from the scene: demolition from remove_wall annotations, first-fix
 * MEP from the electrical/water points, finishing from the measured finish lines, fit-out
 * from the placed furniture. No labour prices — this is the works register and the acceptance
 * criteria, not a cost sheet (the Bill carries cost).
 */
import type { Scene } from '../scene/types'
import { constructionLines } from '../scene/construction'
import { finishLines } from './quantities'

export interface WorkItem {
  title: string
  /** The measured quantity that scopes the item, e.g. "10.8 m²", "3 points". */
  detail?: string
  /** How Wright verifies this item is done — the milestone gate. */
  acceptance: string
  /** Needs a human engineer to certify (demolition/structural). */
  structural?: boolean
}

export interface Milestone {
  id: string
  /** Sequence number — trades run in this order (demolition → MEP → finishes → fit-out). */
  order: number
  title: string
  items: WorkItem[]
}

/** Build the ordered milestone list from the current scene. Milestones with no work are
 *  omitted, so an unannotated furnished flat still yields a finishes + fit-out scope. */
export function scopeOfWork(scene: Scene): Milestone[] {
  const milestones: Milestone[] = []
  const construction = constructionLines(scene)

  // 1 — Demolition & structural.
  const removal = construction.find((c) => c.kind === 'remove_wall')
  if (removal) {
    milestones.push({
      id: 'demolition',
      order: 1,
      title: 'Demolition & structural',
      items: [
        {
          title: 'Remove flagged wall(s)',
          detail: removal.where,
          acceptance: 'Structural engineer confirms the wall is non-load-bearing (or specifies a lintel) BEFORE demolition; opening squared and made good.',
          structural: true,
        },
        {
          title: 'Clear and dispose of demolition debris',
          acceptance: 'Site swept; debris removed off-site; no rubble left in adjacent rooms.',
        },
      ],
    })
  }

  // 2 — First-fix MEP (electrical / water / AC), from the point annotations.
  const points = construction.filter((c) => c.kind !== 'remove_wall')
  if (points.length) {
    milestones.push({
      id: 'first_fix_mep',
      order: 2,
      title: 'First-fix MEP',
      items: points.map((p) => ({
        title: `Install ${p.label.toLowerCase()}`,
        detail: p.where,
        acceptance: 'Points located per the plan; wiring/pipework tested and inspected BEFORE walls are closed and plastered.',
      })),
    })
  }

  // 3 — Surface preparation & finishes, from the measured finish lines.
  const finishes = finishLines(scene)
  if (finishes.length) {
    milestones.push({
      id: 'finishes',
      order: 3,
      title: 'Surface preparation & finishes',
      items: finishes.map((f) => ({
        title: `Prepare & apply ${f.material}`,
        detail: `${f.where} · ${f.areaM2} m² (${f.qty} ${f.unit})`,
        acceptance: 'Substrate prepped; even coverage with no visible defects; colour/finish matches the approved sample.',
      })),
    })
  }

  // 4 — Furniture delivery & fit-out, from the placed items.
  if (scene.items.length) {
    const n = scene.items.length
    const rooms = new Set(scene.zones.filter((z) => scene.items.some((it) => pointInZone(it.position, z.polygon))).map((z) => z.name))
    milestones.push({
      id: 'fit_out',
      order: 4,
      title: 'Furniture delivery & fit-out',
      items: [
        {
          title: `Deliver, assemble and place ${n} item${n === 1 ? '' : 's'}`,
          detail: rooms.size ? `across ${[...rooms].join(', ')}` : undefined,
          acceptance: 'Every item placed per the approved layout; assembled; undamaged; all packaging removed.',
        },
      ],
    })
  }

  return milestones
}

/** Total number of work items across the scope — a compact headline number for the sheet. */
export const scopeItemCount = (milestones: Milestone[]): number =>
  milestones.reduce((s, m) => s + m.items.length, 0)

// Local point-in-polygon (the scope module stays independent of serialize.ts).
function pointInZone(p: [number, number], poly: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    const hit = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    if (hit) inside = !inside
  }
  return inside
}
