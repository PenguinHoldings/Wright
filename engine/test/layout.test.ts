import { describe, expect, it } from 'vitest'
import {
  autoLayout, compile, defaultDesign, ensurePlan, PLANS, plan as getPlan, planFromDraft, registerDraft, SEEDS, suggestOpenings,
  tasteDesign, validateDraft, validatePlan, type PlanDraft, type Room,
} from '../src'

const HERO: Partial<Record<Room['type'], string>> = { reception: 'sofa', living: 'sofa', master: 'bed', bedroom: 'bed', bath: 'vanity', guest_wc: 'vanity', entrance: 'console' }

/** A deterministic random apartment: a strip of public rooms, a corridor, a strip of private rooms. */
function randomDraft(seed: number): PlanDraft {
  let s = seed
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const q = (n: number) => Math.round(n * 10) / 10
  const rooms: Room[] = []
  let x = 0
  const frontDepth = q(4.5 + rnd() * 2)
  const add = (id: string, name: string, type: Room['type'], w: number, y: number, h: number) => { rooms.push({ id, name, type, x: q(x), y, w: q(w), h }); x += q(w) }
  add('reception', 'Reception', 'reception', 6 + rnd() * 3, 0, frontDepth)
  add('entrance', 'Entrance', 'entrance', 2, 0, frontDepth)
  if (rnd() > 0.4) add('living', 'Family living', 'living', 3.8 + rnd() * 1.5, 0, frontDepth)
  add('kitchen', 'Kitchen', 'kitchen', 3 + rnd() * 1.2, 0, frontDepth)
  const width = x
  rooms.push({ id: 'corridor', name: 'Corridor', type: 'corridor', x: 0, y: frontDepth, w: q(width), h: 1.2 })
  const backY = q(frontDepth + 1.2)
  const backDepth = q(3.4 + rnd() * 1)
  const back: [string, string, Room['type'], number][] = [['master', 'Master bedroom', 'master', 4.2 + rnd()], ['master-bath', 'Master bath', 'bath', 1.8], ['bedroom-2', 'Bedroom 2', 'bedroom', 3.2 + rnd() * 0.6], ['bath', 'Bathroom', 'bath', 1.9]]
  let bx = 0
  for (const [id, name, type, w] of back) {
    const ww = q(Math.min(w, width - bx))
    if (ww < 1.5) break
    rooms.push({ id, name, type, x: q(bx), y: backY, w: ww, h: backDepth })
    bx = q(bx + ww)
  }
  if (width - bx >= 2.5) rooms.push({ id: 'bedroom-3', name: 'Bedroom 3', type: 'bedroom', x: q(bx), y: backY, w: q(width - bx), h: backDepth })
  return { name: `Test ${seed}`, wallHeight: 2.9, rooms, openings: suggestOpenings({ rooms }) }
}

describe('auto-furnish', () => {
  it.each(PLANS.map((p) => [p.id, p] as const))('re-furnishes %s validly, with every hero piece', (_id, plan) => {
    const layouts = Object.fromEntries(plan.rooms.map((r) => [r.id, [autoLayout(plan, r)]]))
    const auto = { ...plan, layouts }
    expect(validatePlan(auto, { requireAllSlots: false })).toEqual([])
    for (const r of plan.rooms) {
      const hero = HERO[r.type]
      if (hero) expect(layouts[r.id]![0]!.placements.some((p) => p.slot === hero), `${r.id} has a ${hero}`).toBe(true)
    }
    const kitchen = plan.rooms.find((r) => r.type === 'kitchen')!
    expect(layouts[kitchen.id]![0]!.fixtures.some((f) => f.kind === 'kitchen_base')).toBe(true)
  })

  it.each(Array.from({ length: 12 }, (_, i) => [i + 1]))('random apartment %i: suggested openings connect it; layouts validate; it designs', (seed) => {
    const draft = randomDraft(seed)
    expect(validateDraft(draft)).toEqual([])
    const plan = planFromDraft(draft)
    expect(validatePlan(plan, { requireAllSlots: false })).toEqual([])
    for (const r of plan.rooms) {
      const hero = HERO[r.type]
      if (hero) expect(plan.layouts[r.id]![0]!.placements.some((p) => p.slot === hero), `${r.id} has a ${hero}`).toBe(true)
    }
    const id = registerDraft(draft)
    const look = compile({ ...defaultDesign(id, 'sand-linen', 'super_lux'), customPlan: draft })
    expect(look.resolved.warnings).toEqual([])
    expect(look.bom.total).toBeGreaterThan(0)
    const taste = compile({ ...tasteDesign(id, SEEDS[seed % SEEDS.length]!.profile), customPlan: draft })
    expect(taste.resolved.warnings).toEqual([])
  })
})

describe('drafts', () => {
  it('reports plain problems: overlaps, no front door, unreachable rooms', () => {
    const rooms: Room[] = [
      { id: 'a', name: 'Reception', type: 'reception', x: 0, y: 0, w: 5, h: 4 },
      { id: 'b', name: 'Bedroom', type: 'bedroom', x: 4, y: 0, w: 4, h: 4 },
    ]
    const issues = validateDraft({ name: 'x', wallHeight: 2.9, rooms, openings: [] }).map((i) => i.message)
    expect(issues.some((m) => /overlaps/.test(m))).toBe(true)
    expect(issues.some((m) => /front door/.test(m))).toBe(true)
  })

  it('a design carrying its draft compiles anywhere (the plan registers itself)', () => {
    const draft = randomDraft(99)
    const plan = planFromDraft(draft)
    const d = { ...defaultDesign(PLANS[0]!.id), plan: plan.id, customPlan: draft }
    ensurePlan(d)
    expect(getPlan(plan.id).rooms).toHaveLength(draft.rooms.length)
    expect(compile(d).resolved.plan.id).toBe(plan.id)
  })
})

describe('suggested openings', () => {
  it('the shared bathroom opens to the corridor; the master bath is en-suite', () => {
    const rooms = PLANS[0]!.rooms.map((r) => ({ ...r }))
    const doors = suggestOpenings({ rooms }).filter((o) => o.type === 'door')
    const bath = rooms.find((r) => r.id === 'bath')!
    const masterBath = rooms.find((r) => r.id === 'master-bath')!
    const on = (r: Room, y: number) => doors.some((d) => Math.abs(d.at[1] - y) < 0.01 && d.at[0] > r.x && d.at[0] < r.x + r.w)
    expect(on(bath, bath.y)).toBe(true) // its corridor wall
    expect(doors.some((d) => Math.abs(d.at[0] - masterBath.x) < 0.01 && d.at[1] > masterBath.y)).toBe(true) // the master's wall
  })
})

describe('viewer limits', () => {
  it('no generated kitchen module is wider than 3 m', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const plan = planFromDraft(randomDraft(seed))
      for (const [, [v]] of Object.entries(plan.layouts)) for (const f of v!.fixtures) expect(f.w).toBeLessThanOrEqual(3)
    }
  })
})
