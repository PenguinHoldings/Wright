import { describe, expect, it } from 'vitest'
import { plan as getPlan } from '../src'
import { anchors, draftFromKit, kit, KITS, newSession, problems, worldFor } from '../src/agent'
import { emptyProfile } from '../src/taste'

const plan = getPlan('compound-3br-165')
const room = (type: string) => plan.rooms.find((r) => r.type === type)!

describe('signature kits', () => {
  it('ship valid, with a composition for the main rooms', () => {
    expect(KITS.length).toBeGreaterThan(0)
    const k = kit('zamalek-light')
    expect(k.rooms.reception?.length).toBeGreaterThan(0)
    expect(k.rules.length).toBeGreaterThan(3)
  })

  it('read a room like a designer: focal wall, light, entry, seating and dining ends', () => {
    const a = anchors(worldFor(plan, room('reception')))
    expect(a.entry).toBe('E')
    expect(a.focal).toBe('N')
    expect(a.long).toBe(true)
    // Seating toward the light (W/S windows), dining toward the entry arch (E).
    expect(a.seating).toBeLessThan(a.dining)
  })

  it("lay down a clean, composed, on-palette first draft with no model", () => {
    const s = newSession(worldFor(plan, room('reception')), 'super_lux', { ...emptyProfile(), vetoes: ['grey', 'gold'] }, 450000, kit('zamalek-light'), { seats: 12 })
    const log = draftFromKit(s)
    expect(log[0]).toMatch(/Zamalek Light/)
    const ids = s.world.pieces.map((p) => p.id)
    for (const id of ['sofa', 'coffee', 'chair_l', 'chair_r', 'rug', 'table', 'pendant']) expect(ids).toContain(id)
    // The brief's twelve at the table.
    expect(s.world.pieces.filter((p) => p.slot === 'dining_chair')).toHaveLength(12)
    const found = problems(s)
    expect(found.filter((p) => p.severity === 'error'), JSON.stringify(found)).toEqual([])
    // Composition: the table on the sofa's axis, the chairs in the group, nothing off-palette.
    expect(found.some((p) => /off the centre|pull it into the group|outside the Zamalek Light palette/.test(p.message))).toBe(false)
    expect(Object.keys(s.finishes).length).toBeGreaterThan(0)
  })

  it('the master suite composes in pairs about the bed', () => {
    const s = newSession(worldFor(plan, room('master')), 'super_lux', emptyProfile(), 200000, kit('zamalek-light'))
    draftFromKit(s)
    const bed = s.world.pieces.find((p) => p.id === 'bed')!
    const [l, r] = ['night_l', 'night_r'].map((id) => s.world.pieces.find((p) => p.id === id)!)
    expect(l && r).toBeTruthy()
    // Symmetric about the bed.
    expect(Math.abs(Math.hypot(l!.at[0] - bed.at[0], l!.at[1] - bed.at[1]) - Math.hypot(r!.at[0] - bed.at[0], r!.at[1] - bed.at[1]))).toBeLessThan(0.05)
    expect(problems(s).filter((p) => p.severity === 'error')).toEqual([])
  })
})
