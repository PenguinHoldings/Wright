/**
 * Is the room valid? The hard half of the evaluation (docs/archive/designer-agent.md §Evaluation): numbers
 * computed from the design itself, the same way every time — no model, no taste. Four gates a room
 * must pass (buildable, brief met, vetoes respected, on budget) and the metrics behind them, plus
 * composition facts a designer would check (a focal feature, the rug under the seating's front legs,
 * palette kept to the reference, how much of it can actually be bought). "Does it look good" is the
 * other half — the blind pairwise critic (engine/scripts/eval-judge.ts).
 */
import { buyability } from '../buy'
import { maybeEntry } from '../data'
import { mainColour } from '../taste/tagger'
import type { Profile } from '../taste/profile'
import type { Design } from '../types'
import { anchors, box, front } from './room'
import { problems, sessionFromDesign } from './tools'

export interface Requirements {
  /** Places needed at the dining table. */
  seats?: number
  /** Slots of pieces the client already owns and keeps (Teta's sideboard). */
  owned?: string[]
  /** Furniture budget for the room, EGP. */
  budget?: number
  /** The reference's palette, when the room recreates one. */
  palette?: string[]
}

export interface Scorecard {
  pass: boolean
  gates: { buildable: boolean; brief: boolean; vetoes: boolean; budget: boolean }
  metrics: {
    errors: number
    warnings: number
    seats: number | null
    seatsNeeded: number | null
    ownedKept: string[]
    ownedMissing: string[]
    vetoBreaks: number
    furniture: number
    budget: number | null
    /** Share of pieces whose main colour is within ΔE 20 of the reference palette (null without one). */
    palette: number | null
    /** Share of the furniture value that is buy-now or made to order. */
    buyable: number
    focalFeature: boolean
    rugUnderSeats: number | null
    pieces: number
    /** Floor pieces per m² of room. */
    density: number
  }
  /** One line per failed gate or weak metric, in words. */
  notes: string[]
}

// ─── Colour distance (CIE76 ΔE in Lab) ─────────────────────────────────────

function lab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  const [r, g, b] = [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}
export const deltaE = (a: string, b: string) => { const [l1, a1, b1] = lab(a), [l2, a2, b2] = lab(b); return Math.hypot(l1 - l2, a1 - a2, b1 - b2) }

export function scorecard(d: Design, roomId: string, req: Requirements = {}, profile?: Profile): Scorecard {
  const s = sessionFromDesign(d, roomId, profile ?? d.taste, undefined, { seats: req.seats })
  const w = s.world
  const found = problems(s)
  const errors = found.filter((p) => p.severity === 'error')
  const vetoBreaks = errors.filter((p) => /never/.test(p.message)).length
  const notes: string[] = []

  // The brief: seats at the table, and the pieces they're keeping.
  const table = w.pieces.find((p) => p.slot === 'dining_table')
  const chairs = w.pieces.filter((p) => p.slot === 'dining_chair').length
  const seats = req.seats ? (table ? chairs : 0) : null
  if (req.seats && !table) notes.push(`no dining table — the brief needs ${req.seats} at the table`)
  else if (req.seats && chairs < req.seats) notes.push(`${chairs} of ${req.seats} seats at the table`)
  const owned = new Set((d.custom ?? []).filter((c) => c.owned && w.pieces.some((p) => p.entry === c.id)).map((c) => c.slot as string))
  const ownedKept = (req.owned ?? []).filter((slot) => owned.has(slot))
  const ownedMissing = (req.owned ?? []).filter((slot) => !owned.has(slot))
  for (const slot of ownedMissing) notes.push(`their own ${slot.replace('_', ' ')} isn't in the room`)

  // Money and what can be bought.
  const entries = w.pieces.map((p) => maybeEntry(p.entry)).filter((e) => !!e)
  const furniture = entries.reduce((t, e) => t + e.price_egp, 0)
  const buyableValue = entries.filter((e) => buyability(e).status !== 'quote').reduce((t, e) => t + e.price_egp, 0)
  const buyable = furniture ? buyableValue / furniture : 1
  const budgetOk = !req.budget || furniture <= req.budget * 1.1
  if (!budgetOk) notes.push(`furniture EGP ${Math.round(furniture).toLocaleString('en-US')} is over the EGP ${req.budget!.toLocaleString('en-US')} budget by more than 10%`)

  // Palette: each piece's main colour against the reference's colours.
  let palette: number | null = null
  if (req.palette?.length) {
    const colours = entries.map((e) => (e.model ? mainColour(e.model) : undefined)).filter((c): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c))
    palette = colours.length ? colours.filter((c) => Math.min(...req.palette!.map((p) => deltaE(c, p))) <= 20).length / colours.length : null
    if (palette !== null && palette < 0.7) notes.push(`only ${Math.round(palette * 100)}% of pieces sit in the reference palette`)
  }

  // Composition facts.
  const a = anchors(w)
  const { x, y, w: rw, h: rh } = w.room
  const toFocal = (p: (typeof w.pieces)[number]) => {
    const b = box(p)
    return a.focal === 'N' ? y + rh - b.y1 : a.focal === 'S' ? b.y0 - y : a.focal === 'W' ? b.x0 - x : x + rw - b.x1
  }
  const focalFeature = w.pieces.some((p) => toFocal(p) < 0.6 && (p.h > 0.5 || ['wall_art', 'mirror', 'sideboard', 'console', 'media_unit'].includes(p.slot)))
  if (!focalFeature) notes.push('nothing anchors the focal wall')
  const rug = w.pieces.find((p) => p.slot === 'rug')
  const seatsOnRug = w.pieces.filter((p) => ['sofa', 'armchair', 'lounge_chair'].includes(p.slot))
  let rugUnderSeats: number | null = null
  if (rug && seatsOnRug.length) {
    const rb = box(rug)
    const onRug = seatsOnRug.filter((p) => {
      const f = front(p.rot)
      const legs: [number, number] = [p.at[0] + f[0] * (p.d / 2 - 0.08), p.at[1] + f[1] * (p.d / 2 - 0.08)]
      return legs[0] >= rb.x0 && legs[0] <= rb.x1 && legs[1] >= rb.y0 && legs[1] <= rb.y1
    }).length
    rugUnderSeats = onRug / seatsOnRug.length
    if (rugUnderSeats < 1) notes.push(`${seatsOnRug.length - onRug} of ${seatsOnRug.length} seats have their front legs off the rug`)
  }
  const floor = w.pieces.filter((p) => !p.elevation && p.slot !== 'rug')
  const density = floor.length / (rw * rh)

  const gates = {
    buildable: errors.length - vetoBreaks === 0,
    brief: (!req.seats || (!!table && chairs >= req.seats)) && ownedMissing.length === 0,
    vetoes: vetoBreaks === 0,
    budget: budgetOk,
  }
  if (!gates.buildable) notes.unshift(`${errors.length - vetoBreaks} checker error(s): ${errors.filter((p) => !/never/.test(p.message)).slice(0, 2).map((p) => p.message.split(' — ')[0]).join('; ')}`)
  return {
    pass: Object.values(gates).every(Boolean),
    gates,
    metrics: {
      errors: errors.length, warnings: found.length - errors.length, seats, seatsNeeded: req.seats ?? null, ownedKept, ownedMissing, vetoBreaks,
      furniture: Math.round(furniture), budget: req.budget ?? null, palette, buyable, focalFeature, rugUnderSeats, pieces: w.pieces.length, density: Math.round(density * 100) / 100,
    },
    notes,
  }
}
