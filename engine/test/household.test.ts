import { describe, expect, it } from 'vitest'
import {
  blend, compare, compile, describeHousehold, householdDesign, listOptions, PLANS, plan as getPlan, proposeRooms,
  resolveDesign, SEEDS, setGrade, type Member,
} from '../src'

const plan = PLANS[0]!.id
const omar: Member = { name: 'Omar', taste: SEEDS.find((s) => s.id === 'moody')!.profile }
const sara: Member = { name: 'Sara', taste: { ...SEEDS.find((s) => s.id === 'warm-minimal')!.profile, vetoes: ['gloss'] } }

describe('households', () => {
  it('compares two tastes in plain words', () => {
    const c = compare(omar.taste, sara.taste)
    expect(c.differ.some((d) => d.dim === 'lightness')).toBe(true)
    const same = compare(sara.taste, sara.taste)
    expect(same.differ).toEqual([])
    expect(same.agree.length).toBeGreaterThan(2)
  })

  it('blends toward whoever is surer, and a veto from either holds', () => {
    const b = blend(omar.taste, sara.taste)
    const l = b.scales.lightness![0]
    expect(l).toBeGreaterThan(omar.taste.scales.lightness![0])
    expect(l).toBeLessThan(sara.taste.scales.lightness![0])
    expect(b.vetoes).toContain('gloss')
  })

  it('proposes a by-room split: reception to one, a bedroom each where possible', () => {
    const rooms = proposeRooms(omar.taste, sara.taste, getPlan(plan))
    const p = getPlan(plan)
    const reception = p.rooms.find((r) => r.type === 'reception')!.id
    expect(rooms[reception]).toBeDefined()
    expect(new Set(Object.values(rooms)).size).toBe(2)
    expect(p.rooms.filter((r) => r.type === 'master').every((r) => rooms[r.id] === undefined)).toBe(true)
  })

  it('by room: each person leads their rooms, the rest blends, and it survives grade changes', () => {
    const p = getPlan(plan)
    const reception = p.rooms.find((r) => r.type === 'reception')!.id
    compile(householdDesign(plan, [omar, sara], 'blend'))
    const omarLeads = householdDesign(plan, [omar, sara], 'rooms', 'super_lux', { [reception]: 0 })
    const saraLeads = householdDesign(plan, [omar, sara], 'rooms', 'super_lux', { [reception]: 1 })
    const sofa = (d: ReturnType<typeof householdDesign>) => resolveDesign(d).rooms.find((r) => r.room.id === reception)!.furniture.sofa!.id
    expect(sofa(omarLeads)).not.toBe(sofa(saraLeads))
    expect(compile(omarLeads).resolved.warnings).toEqual([])
    expect(compile(setGrade(omarLeads, 'lux')).resolved.warnings).toEqual([])
    // Options offered in a led room follow that person's taste.
    expect(listOptions(omarLeads, reception, 'sofa').map((o) => o.id)).not.toEqual(listOptions(saraLeads, reception, 'sofa').map((o) => o.id))
    expect(describeHousehold(omarLeads.household!, p)).toMatch(/Omar/)
  })
})
