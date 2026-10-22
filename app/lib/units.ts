/**
 * Server-side data for the unit pages: compounds, unit books (cached per unit and tier), and the
 * small summaries the browser gets (never the catalog). Server components only.
 */
import { AREAS, COMPOUNDS, compound as findCompound, unitPlan, unitType, unitBook, unitTotals, roomTotals, decodeChoices, chosenOption, TIERS, type Choices, type CompoundSource, type RoomBook, type Tier, type Totals, type UnitBook, type UnitSource } from '@wright/engine'

export { AREAS, COMPOUNDS, TIERS }
export type { CompoundSource, UnitSource, Tier }

const books = new Map<string, UnitBook>()
export function bookFor(planId: string, tier: Tier): UnitBook {
  const key = `${planId}|${tier}`
  let b = books.get(key)
  if (!b) books.set(key, (b = unitBook(planId, tier)))
  return b
}

export const TIER_CODE: Record<Tier, string> = { essential: 'e', comfort: 'c', premium: 'p' }
export const tierOf = (code: string | undefined | null): Tier => (TIERS.find((t) => TIER_CODE[t] === code || t === code) ?? 'comfort')

export const compoundById = (id: string) => findCompound(id) ?? null

export interface UnitRef { c: CompoundSource; u: UnitSource; planId: string }
export function findUnit(compound: string, unit: string): UnitRef | null {
  const c = findCompound(compound)
  const u = c && unitType(c, unit)
  return c && u ? { c, u, planId: unitPlan(c.id, u.id).id } : null
}

/** A room as a card: its total, how many decisions, and the photos of what's in it. */
export interface RoomCard { id: string; name: string; type: string; area: number; total: number; decisions: number; photos: string[] }
export interface TierSummary { tier: Tier; totals: Totals; rooms: RoomCard[] }

export function roomCard(r: RoomBook, choices: Choices): RoomCard {
  const t = roomTotals(r, choices)
  // What the room is: its furniture and touches first, then the floor; never the paint can or a switch.
  const rank = (k: string, g: string) => (g === 'furniture' ? 0 : g === 'touches' ? 1 : g === 'lighting' && k !== 'spots' ? 2 : k === 'floor' ? 3 : 9)
  let photos = r.decisions
    .filter((d) => rank(d.kind, d.group) < 9)
    .sort((a, b) => rank(a.kind, a.group) - rank(b.kind, b.group))
    .map((d) => chosenOption(d, choices).image)
    .filter((x): x is string => !!x)
  // A hall with no furniture shows what is bought for it: the light, the switch, the paint, then the
  // tile (whose store photo is a staged room, so it never leads).
  if (photos.length < 2) {
    const shell = ['spots', 'switches', 'walls', 'floor']
    photos = [...r.decisions.filter((d) => shell.includes(d.kind)).sort((a, b) => shell.indexOf(a.kind) - shell.indexOf(b.kind)).map((d) => chosenOption(d, choices).image).filter((x): x is string => !!x)]
  }
  return { id: r.id, name: r.name, type: r.type, area: r.area, total: t.total, decisions: t.decisions, photos: [...new Set(photos)].slice(0, 6) }
}

export function summaries(planId: string, active: Tier, s: string | undefined): { summaries: TierSummary[]; choices: Choices } {
  const choices = decodeChoices(bookFor(planId, active), s)
  return {
    choices,
    summaries: TIERS.map((tier) => {
      const b = bookFor(planId, tier)
      const ch = tier === active ? choices : {}
      return { tier, totals: unitTotals(b, ch), rooms: b.rooms.map((r) => roomCard(r, ch)) }
    }),
  }
}

/** The cheapest tier's total, for "from EGP …" on compound pages. */
export const fromPrice = (planId: string) => unitTotals(bookFor(planId, 'essential')).total
