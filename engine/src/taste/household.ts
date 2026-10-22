/**
 * Households (docs/archive/taste-design.md §5 S7): two people's profiles, where they agree and differ,
 * and how the design resolves it — blend, by room (Wright proposes the split) or one shared
 * tie-break round. The resolution is recorded on the design, visible to both.
 */
import { z } from 'zod'
import type { Plan, RoomType } from '../types'
import { Profile, emptyProfile } from './profile'
import { SCALES, clamp1, type MultiDim, type Scale, type SetDim } from './vocabulary'

export const Member = z.object({ name: z.string().min(1).max(40), taste: Profile })
export type Member = z.infer<typeof Member>

export const Household = z.object({
  members: z.tuple([Member, Member]),
  mode: z.enum(['blend', 'rooms', 'tiebreak']),
  /** For `rooms`: room id → whose taste leads that room (0 or 1); missing rooms blend. */
  rooms: z.record(z.string(), z.union([z.literal(0), z.literal(1)])).default({}),
})
export type Household = z.infer<typeof Household>

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Blend two profiles: each scale leans toward whoever is surer of it; set preferences average;
 * vetoes are the union (a "never" from either is a never).
 */
export function blend(a: Profile, b: Profile): Profile {
  const p = emptyProfile()
  for (const dim of new Set([...Object.keys(a.scales), ...Object.keys(b.scales)]) as Set<Scale>) {
    const x = a.scales[dim]
    const y = b.scales[dim]
    if (!x || !y) { p.scales[dim] = (x ?? y)!; continue }
    const wx = 1 - x[1] + 0.05
    const wy = 1 - y[1] + 0.05
    const mu = (x[0] * wx + y[0] * wy) / (wx + wy)
    // Disagreement widens the blend's spread: the design should not over-commit either way.
    p.scales[dim] = [r2(clamp1(mu)), r2(Math.min(1, (x[1] + y[1]) / 2 + Math.abs(x[0] - y[0]) * 0.3))]
  }
  for (const kind of ['sets', 'multi'] as const) {
    const out = p[kind] as Record<string, Record<string, number>>
    for (const dim of new Set([...Object.keys(a[kind]), ...Object.keys(b[kind])])) {
      const wa = (a[kind] as Record<string, Record<string, number>>)[dim] ?? {}
      const wb = (b[kind] as Record<string, Record<string, number>>)[dim] ?? {}
      out[dim] = Object.fromEntries([...new Set([...Object.keys(wa), ...Object.keys(wb)])].map((v) => [v, r2(((wa[v] ?? 0) + (wb[v] ?? 0)) / 2)]))
    }
  }
  p.vetoes = [...new Set([...a.vetoes, ...b.vetoes])]
  p.heroes = [...new Set([...a.heroes, ...b.heroes])]
  const life = [...new Set([...(a.lifestyle ?? []), ...(b.lifestyle ?? [])])]
  if (life.length) p.lifestyle = life
  return p
}

export interface Comparison {
  agree: string[]
  differ: { what: string; a: string; b: string; dim: Scale | SetDim | MultiDim }[]
}

const SET_WORDS: Partial<Record<SetDim, string>> = { neutral: 'base colour', accent: 'accent colour', wood_tone: 'wood', metal: 'metal', floor: 'floors', stone: 'stone' }
const top = (w?: Record<string, number>) => Object.entries(w ?? {}).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]

/** Where two people agree and differ, in plain words ("You both love warm wood…"). */
export function compare(a: Profile, b: Profile): Comparison {
  const agree: string[] = []
  const differ: Comparison['differ'] = []
  for (const dim of Object.keys(SCALES) as Scale[]) {
    const x = a.scales[dim]
    const y = b.scales[dim]
    if (!x || !y) continue
    const [lo, hi] = SCALES[dim]
    const word = (v: number) => (v >= 0 ? hi : lo)
    if (Math.abs(x[0] - y[0]) < 0.35 && Math.abs(x[0] + y[0]) > 0.5) agree.push(word((x[0] + y[0]) / 2))
    else if (Math.abs(x[0] - y[0]) >= 0.7) differ.push({ what: `${lo} ↔ ${hi}`, a: word(x[0]), b: word(y[0]), dim })
  }
  for (const [dim, label] of Object.entries(SET_WORDS) as [SetDim, string][]) {
    const x = top(a.sets[dim])
    const y = top(b.sets[dim])
    if (!x || !y || x[1] <= 0.2 || y[1] <= 0.2) continue
    if (x[0] === y[0]) agree.push(`${x[0]} ${label}`)
    else differ.push({ what: label, a: x[0], b: y[0], dim })
  }
  return { agree, differ }
}

/**
 * Wright's proposed room split: the reception (guests see it first) goes to whoever holds the
 * stronger, more formal view; each person gets a room of their own where the plan allows; the
 * master bedroom and shared spaces blend.
 */
export function proposeRooms(a: Profile, b: Profile, plan: Plan): Record<string, 0 | 1> {
  const strength = (p: Profile) => Object.values(p.scales).reduce((s, v) => s + (1 - v![1]), 0) + (p.scales.formality?.[0] ?? 0)
  const lead: 0 | 1 = strength(a) >= strength(b) ? 0 : 1
  const other: 0 | 1 = lead === 0 ? 1 : 0
  const out: Record<string, 0 | 1> = {}
  const byType = (t: RoomType) => plan.rooms.filter((r) => r.type === t)
  for (const r of byType('reception')) out[r.id] = lead
  for (const r of byType('living')) out[r.id] = other
  // Secondary bedrooms alternate, starting with whoever didn't get the reception.
  byType('bedroom').forEach((r, i) => { out[r.id] = i % 2 === 0 ? other : lead })
  return out
}

/** Plain summary of a household's resolution (for the design book and the configurator). */
export function describeHousehold(h: Household, plan: Plan): string {
  const [a, b] = h.members
  if (h.mode === 'blend') return `${a.name} and ${b.name}'s tastes, blended.`
  if (h.mode === 'tiebreak') return `${a.name} and ${b.name}'s tastes, blended and settled with a shared tie-break round.`
  // "the reception, family living and bedroom 3" — numbered rooms read as names (no "the").
  const phrase = (n: string, i: number) => (i === 0 && !/\d/.test(n) ? `the ${n}` : n)
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
  const parts = ([0, 1] as const).map((who) => {
    const rooms = plan.rooms.filter((r) => h.rooms[r.id] === who).map((r, i) => phrase(r.name.toLowerCase(), i))
    return rooms.length ? `${list(rooms)} follow${rooms.length === 1 ? 's' : ''} ${h.members[who].name}` : ''
  }).filter(Boolean)
  return `By room: ${parts.join('; ')}; everything else blends.`
}

/** The profile that leads one room of a household design (for furniture and "Why this?"). */
export function roomProfile(h: Household | undefined, blended: Profile, roomId: string): Profile {
  if (!h || h.mode !== 'rooms') return blended
  const who = h.rooms[roomId]
  if (who === undefined) return blended
  // The room follows one person's taste, but a veto from either still holds.
  const lead = h.members[who].taste
  return { ...lead, vetoes: [...new Set([...lead.vetoes, ...blended.vetoes])] }
}
