/**
 * Real compounds and unit types (source.ts), as plans the engine designs: each unit type becomes a
 * registered Plan with id `<compound>.<unit>`, its rooms auto-furnished like a drawn plan.
 */
import { registerPlan } from '../data'
import { planFromDraft, suggestOpenings } from '../layout/draft'
import { PlanDraft, type Opening, type Plan, type Room } from '../types'
import { AREAS, COMPOUND_SOURCES, type AreaId, type CompoundSource, type OpeningRow, type UnitSource } from './source'

export { AREAS, COMPOUND_SOURCES, RETRIEVED } from './source'
export type { AreaId, CompoundSource, UnitSource } from './source'

const r2 = (n: number) => Math.round(n * 100) / 100

/** A unit's draft in plan coordinates (y north), with its doors and windows. */
export function unitDraft(u: UnitSource): PlanDraft {
  const top = Math.max(...u.rooms.map((r) => r[6]))
  const rooms: Room[] = u.rooms.map(([id, name, type, x0, y0, x1, y1]) => ({ id, name, type, x: r2(x0), y: r2(top - y1), w: r2(x1 - x0), h: r2(y1 - y0) }))
  const flip = (o: OpeningRow): Opening => ({
    id: o.id, type: o.type, at: [r2(o.at[0]), r2(top - o.at[1])], width: o.width,
    height: o.height ?? (o.type === 'door' ? 2.2 : 1.6), sill: o.sill ?? (o.type === 'door' ? 0 : 0.7),
  })
  const drop = new Set(u.drop ?? [])
  const openings = [...suggestOpenings({ rooms }).filter((o) => !drop.has(o.id)), ...(u.add ?? []).map(flip)]
  return PlanDraft.parse({ name: u.name.en, wallHeight: 2.9, rooms, openings })
}

export const planIdFor = (compound: string, unit: string) => `${compound}.${unit}`

const plans = new Map<string, Plan>()
for (const c of COMPOUND_SOURCES) {
  for (const u of c.unitTypes) {
    const p = planFromDraft(unitDraft(u))
    const id = planIdFor(c.id, u.id)
    const bedrooms = u.bedrooms
    plans.set(id, registerPlan({ ...p, id, name: `${c.name.en} · ${u.name.en}`, summary: `${u.bua} m² · ${bedrooms} bedroom${bedrooms === 1 ? '' : 's'}, ${u.baths} baths · ${c.developer.en}` }))
  }
}

/** The registered plan for a unit type. */
export function unitPlan(compound: string, unit: string): Plan {
  const p = plans.get(planIdFor(compound, unit))
  if (!p) throw new Error(`Unknown unit ${compound}/${unit}`)
  return p
}

export const COMPOUNDS: readonly CompoundSource[] = COMPOUND_SOURCES

export function compound(id: string): CompoundSource | undefined {
  return COMPOUNDS.find((c) => c.id === id)
}

export function unitType(c: CompoundSource, id: string): UnitSource | undefined {
  return c.unitTypes.find((u) => u.id === id)
}

export function compoundsIn(area: AreaId): CompoundSource[] {
  return COMPOUNDS.filter((c) => c.area === area)
}

export const AREA_IDS = Object.keys(AREAS) as AreaId[]
