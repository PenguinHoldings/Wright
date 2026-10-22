import { describe, expect, it } from 'vitest'
import { compile, plan as getPlan, resolveDesign, validatePlan, type Plan } from '../src'
import { applyToDesign, check, fixedCamera, newSession, planSvg, rankProducts, run, sessionFromDesign, worldFor, type Action } from '../src/agent'
import { tasteDesign, emptyProfile } from '../src/taste'
import { CATALOG } from '../src/data'

const plan = getPlan('compound-3br-165')
const room = plan.rooms.find((r) => r.type === 'reception')!
const act = (a: Partial<Action> & { tool: Action['tool'] }) => a as Action
const first = (slot: string) => CATALOG.find((e) => e.kind === 'furniture' && e.category === slot && e.grade === 'super_lux' && e.dims)!.id

function session() { return newSession(worldFor(plan, room), 'super_lux', emptyProfile(), 450000) }

describe('designer agent tools', () => {
  it('reads the room: walls, doors with swing, windows', () => {
    const s = session()
    expect(s.world.openings.some((o) => o.kind === 'window')).toBe(true)
    expect(s.world.openings.some((o) => o.kind === 'door')).toBe(true)
  })

  it('places by spatial words and relates pieces to each other', () => {
    const s = session()
    expect(run(s, act({ tool: 'place', entry: first('sofa'), id: 'sofa1', wall: 'S', along: '2.2' }))).toMatch(/placed sofa1/)
    const sofa = s.world.pieces[0]!
    expect(sofa.rot).toBe(0)
    expect(sofa.at[1]).toBeCloseTo(room.y + 0.03 + sofa.d / 2, 2)
    run(s, act({ tool: 'place', entry: first('coffee_table'), id: 'table', in_front_of: 'sofa1', distance: 0.45 }))
    const t = s.world.pieces[1]!
    // Centres sit on a 1 cm grid, so a piece of odd depth lands up to half a centimetre off.
    expect(Math.abs(t.at[1] - t.d / 2 - (sofa.at[1] + sofa.d / 2) - 0.45)).toBeLessThanOrEqual(0.0051)
    run(s, act({ tool: 'place', entry: first('lounge_chair'), id: 'chair', facing: 'sofa1', distance: 1.6 }))
    expect(s.world.pieces[2]!.rot).toBe(180)
  })

  it('the checker names overlaps, blocked doors and unreachable pieces, with numbers', () => {
    const s = session()
    run(s, act({ tool: 'place', entry: first('sofa'), id: 'a', centre: true }))
    run(s, act({ tool: 'place', entry: first('sofa'), id: 'b', centre: true }))
    expect(check(s.world).some((p) => p.severity === 'error' && /overlap by \d+ cm/.test(p.message))).toBe(true)
    const door = s.world.openings.find((o) => o.kind === 'door' && o.swing.length)
    if (door) {
      const s2 = session()
      run(s2, act({ tool: 'place', entry: first('sideboard'), id: 'sb', wall: door.wall, along: String((door.from + door.to) / 2) }))
      expect(check(s2.world).some((p) => /blocks the door/.test(p.message))).toBe(true)
    }
  })

  it('done is refused while errors remain', () => {
    const s = session()
    run(s, act({ tool: 'place', entry: first('sofa'), id: 'a', centre: true }))
    run(s, act({ tool: 'place', entry: first('sofa'), id: 'b', centre: true }))
    expect(run(s, act({ tool: 'done', note: 'x' }))).toMatch(/refused/)
    expect(s.done).toBe(false)
  })

  it('every slot can be made to measure, with a model the 3D can show', () => {
    const s = session()
    for (const slot of ['sofa', 'rug', 'dining_table', 'dining_chair', 'sideboard', 'bed', 'pendant'] as const) {
      expect(run(s, act({ tool: 'custom', slot, name: `Test ${slot}`, w: 1.2, d: 0.8, h: 0.8, colors: [{ part: 'x', hex: '#aa8866' }] }))).toMatch(/custom\./)
    }
    const d = applyToDesign(s, tasteDesign(plan.id, emptyProfile()))
    for (const c of d.custom!) expect(resolveDesign({ ...d, custom: [c] }) && CATALOG.length).toBeTruthy()
    expect(s.custom.map((c) => c.slot)).toHaveLength(7)
  })

  it('custom pieces are priced estimates the room can use', () => {
    const s = session()
    const r = run(s, act({ tool: 'custom', slot: 'sofa', name: 'Curved linen sofa', w: 3.2, d: 1.1, h: 0.75, curved: true, colors: [{ part: 'upholstery', hex: '#e8dfcf' }], material: 'natural linen' }))
    expect(r).toMatch(/custom\.curved-linen-sofa/)
    expect(r).toMatch(/EGP [1-9]/)
    expect(run(s, act({ tool: 'place', entry: 'custom.curved-linen-sofa', id: 'sofa1', wall: 'N' }))).toMatch(/placed sofa1/)
    // Custom pieces have taste tags, so search and vetoes treat them like any product.
    const vetoing = newSession(worldFor(plan, room), 'super_lux', { ...emptyProfile(), vetoes: ['grey'] }, 450000)
    run(vetoing, act({ tool: 'custom', slot: 'rug', name: 'Undyed wool rug', w: 3, d: 2.4, h: 0.01, colors: [{ part: 'field', hex: '#e9e1d2' }] }))
    expect(run(vetoing, act({ tool: 'search', slot: 'rug', query: 'undyed wool' }))).toMatch(/custom\.undyed-wool-rug/)
  })

  it('styling the designer places replaces the automatic plants in the 3D', () => {
    const s = session()
    run(s, act({ tool: 'place', entry: first('sofa'), id: 'sofa1', wall: 'N', along: '2.0' }))
    expect(run(s, act({ tool: 'style', kind: 'floor_plant', corner: 'SW', h: 1.8 }))).toMatch(/styled floorplant1/)
    expect(run(s, act({ tool: 'style', kind: 'bowl', over: 'sofa1' }))).toMatch(/on sofa1/)
    const d = applyToDesign(s, tasteDesign(plan.id, emptyProfile()))
    const decor = compile(d).scene.decor.filter((x) => x.roomId === room.id)
    expect(decor.filter((x) => x.kind === 'plant')).toHaveLength(1)
    expect(sessionFromDesign(d, room.id).styling.map((x) => x.kind)).toEqual(['floor_plant', 'bowl'])
  })

  it('a session becomes a design the whole engine understands (3D, bill), seen from the fixed camera', () => {
    const s = session()
    run(s, act({ tool: 'custom', slot: 'sofa', name: 'Long sofa', w: 3.0, d: 1.0, h: 0.75, colors: [{ part: 'upholstery', hex: '#d9cbb2' }] }))
    run(s, act({ tool: 'place', entry: 'custom.long-sofa', id: 'sofa1', wall: 'S', along: '2.2' }))
    run(s, act({ tool: 'place', entry: first('lounge_chair'), id: 'chair1', facing: 'sofa1', distance: 1.7 }))
    run(s, act({ tool: 'place', entry: first('lounge_chair'), id: 'chair2', beside: 'chair1', side: 'left', gap: 0.3 }))
    const d = applyToDesign(s, tasteDesign(plan.id, emptyProfile()))
    const r = resolveDesign(d).rooms.find((x) => x.room.id === room.id)!
    expect(r.layout.id).toBe('designer')
    expect(r.layout.placements.filter((p) => p.slot === 'lounge_chair')).toHaveLength(2)
    expect(r.furniture.sofa?.retailer).toBe('Workshop (custom)')
    expect(r.layout.cameras.find((c) => c.id === 'fixed')).toEqual(fixedCamera(plan, room))
    expect(r.layout.cameras[0]!.id).toBe('photo')
    const laidOut: Plan = { ...plan, layouts: { ...plan.layouts, [room.id]: [r.layout] } }
    expect(validatePlan(laidOut, { requireAllSlots: false }).filter((i) => i.where.includes(room.id))).toEqual([])
    expect(planSvg(s.world)).toMatch(/sofa1/)
  })
  it('seat: chairs round a table all at once, only as many as fit, none clashing', () => {
    const plan = getPlan('compound-3br-165')
    const room = plan.rooms.find((r) => r.type === 'reception')!
    const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined, undefined, { seats: 12 })
    const table = rankProducts(s, 'dining_table', '').find((e) => (e.dims?.w ?? 0) >= 1.6)!
    expect(run(s, { tool: 'place', entry: table.id, id: 'table', in_zone: 'dining' } as Action)).toMatch(/^placed/)
    const chair = rankProducts(s, 'dining_chair', '')[0]!
    const out = run(s, { tool: 'seat', id: 'table', entry: chair.id, count: 12 } as Action)
    const n = s.world.pieces.filter((p) => p.slot === 'dining_chair').length
    expect(out).toMatch(new RegExp(`seated ${n} of 12`))
    expect(n).toBeGreaterThanOrEqual(4)
    expect(check(s.world).filter((p) => p.severity === 'error')).toEqual([])
    // Seating again replaces the set rather than piling up chairs.
    run(s, { tool: 'seat', id: 'table', entry: chair.id, count: 4 } as Action)
    expect(s.world.pieces.filter((p) => p.slot === 'dining_chair')).toHaveLength(4)
  })
})
