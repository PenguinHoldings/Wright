import { describe, expect, it } from 'vitest'
import { compile } from '../src/compile'
import { LOOKS, PLANS, entry } from '../src/data'
import { defaultDesign, describeDesign, listOptions, setGrade, setLayout, setLook, swap } from '../src/design'
import { fitBudget, totalOf } from '../src/budget'
import { GRADES } from '../src/types'

const combos = LOOKS.flatMap((l) => PLANS.flatMap((p) => GRADES.map((g) => [l.id, p.id, g] as const)))

describe('compile', () => {
  it.each(combos)('%s · %s · %s compiles cleanly', (lookId, planId, grade) => {
    const c = compile(defaultDesign(planId, lookId, grade))
    expect(c.resolved.warnings).toEqual([])
    // Every room is represented in the scene, every placement produced an item.
    const placements = Object.values(c.resolved.plan.layouts).reduce((s, v) => s + v[0]!.placements.length, 0)
    expect(c.scene.items).toHaveLength(placements)
    expect(c.scene.zones).toHaveLength(c.resolved.plan.rooms.length)
    // Every wall side that faces a room has a finish.
    for (const w of c.scene.walls) expect(w.left ?? w.right).toBeTruthy()
    // Bill is positive and internally consistent.
    expect(c.bom.total).toBeGreaterThan(0)
    expect(c.bom.lines.reduce((s, l) => s + l.total, 0)).toBe(c.bom.total)
    expect(c.bom.materials + c.bom.furniture + c.bom.labour).toBe(c.bom.total)
    // Spec covers every room and has the full sequence and a quote sheet.
    expect(c.spec.rooms).toHaveLength(c.resolved.plan.rooms.length)
    expect(c.spec.sequence.length).toBeGreaterThanOrEqual(10)
    expect(c.spec.quoteSheet.length).toBeGreaterThan(5)
  })

  it('totals rise with grade and land in a realistic per-m² band', () => {
    for (const look of LOOKS) {
      const t = GRADES.map((g) => compile(defaultDesign('compound-3br-165', look.id, g)).bom)
      expect(t[0]!.total).toBeLessThan(t[1]!.total)
      expect(t[1]!.total).toBeLessThan(t[2]!.total)
      // Fit-out (excluding furniture) per m² inside the published 2026 ranges, with headroom.
      const fitout = t.map((b) => (b.total - b.furniture) / b.area)
      expect(fitout[0]).toBeGreaterThan(4500)
      expect(fitout[0]).toBeLessThan(8000)
      expect(fitout[1]).toBeGreaterThan(7500)
      expect(fitout[1]).toBeLessThan(13000)
      expect(fitout[2]).toBeGreaterThan(12000)
      expect(fitout[2]).toBeLessThan(24000)
    }
  })

  it('snapshot: Sand & Linen 3BR Super Lux headline numbers', () => {
    const { bom } = compile(defaultDesign('compound-3br-165', 'sand-linen', 'super_lux'))
    expect({ total: bom.total, perM2: bom.perM2, lines: bom.lines.length, byTrade: bom.byTrade }).toMatchSnapshot()
  })

  it('compiles a full design in well under 50 ms', () => {
    const d = defaultDesign('compound-3br-165', 'quiet-luxury', 'ultra_super_lux')
    compile(d)
    const t0 = performance.now()
    for (let i = 0; i < 20; i++) compile(d)
    expect((performance.now() - t0) / 20).toBeLessThan(50)
  })

  it('sized slots are fitted to the room and priced to size', () => {
    const c = compile(defaultDesign('compound-3br-165', 'sand-linen', 'lux'))
    const bed2 = c.scene.items.find((i) => i.id === 'bedroom-2.bed.0')!
    expect(bed2.dims.w).toBeLessThanOrEqual(1.75)
    const master = c.scene.items.find((i) => i.id === 'master.bed.0')!
    expect(master.dims.w).toBeGreaterThan(bed2.dims.w)
  })

  it('pendants hang from the ceiling', () => {
    const c = compile(defaultDesign('compound-3br-165', 'neo-classic', 'super_lux'))
    const p = c.scene.items.find((i) => i.slot === 'pendant')!
    expect(p.elevation + (p.model.params.height ?? 0)).toBeCloseTo(c.scene.wallHeight, 5)
  })
})

describe('design operations', () => {
  const base = defaultDesign('compound-3br-165', 'sand-linen', 'super_lux')

  it('swap accepts only listed options', () => {
    const options = listOptions(base, 'reception', 'sofa')
    expect(options.length).toBeGreaterThanOrEqual(1)
    const other = options.find((o) => !o.current) ?? options[0]!
    const d = swap(base, 'reception', 'sofa', other.id)
    expect(compile(d).resolved.rooms.find((r) => r.room.id === 'reception')!.furniture.sofa!.id).toBe(other.id)
    expect(() => swap(base, 'reception', 'sofa', 'boho.sofa.lux.1')).toThrow(/not an option/)
    expect(() => swap(base, 'reception', 'bed', options[0]!.id)).toThrow(/has no bed/)
  })

  it('home-scope finish swaps apply everywhere that surface appears', () => {
    const floor = listOptions(base, 'reception', 'floor')[1]!
    const d = swap(base, 'reception', 'floor', floor.id, 'home')
    const r = compile(d).resolved
    for (const x of r.rooms) if (x.finishes.floor) expect(x.finishes.floor.id).toBe(floor.id)
  })

  it('changing a room grade resets that room and changes its price', () => {
    const d = setGrade(base, 'ultra_super_lux', 'master')
    const r = compile(d).resolved
    expect(r.rooms.find((x) => x.room.id === 'master')!.grade).toBe('ultra_super_lux')
    expect(r.rooms.find((x) => x.room.id === 'reception')!.grade).toBe('super_lux')
    expect(totalOf(d)).toBeGreaterThan(totalOf(base))
  })

  it('switching look keeps plan and grade and resets choices', () => {
    const swapped = swap(base, 'reception', 'sofa', listOptions(base, 'reception', 'sofa').at(-1)!.id)
    const d = setLook(swapped, 'boho')
    expect(d.look).toBe('boho')
    expect(d.grade).toBe('super_lux')
    expect(compile(d).resolved.warnings).toEqual([])
    expect(entry(compile(d).resolved.rooms[0]!.furniture.sofa!.id).id.startsWith('boho.')).toBe(true)
  })

  it('unknown layouts are rejected with the available ids', () => {
    expect(() => setLayout(base, 'reception', 'nope')).toThrow(/Available: seating-west-dining-east/)
  })

  it('describeDesign is compact and complete', () => {
    const text = describeDesign(base)
    expect(text).toContain('Sand & Linen')
    expect(text.split('\n')).toHaveLength(PLANS[0]!.rooms.length + 2)
  })
})

describe('fitBudget', () => {
  const base = defaultDesign('compound-3br-165', 'sand-linen', 'super_lux')
  const lux = totalOf(setGrade(base, 'lux'))
  const ultra = totalOf(setGrade(base, 'ultra_super_lux'))

  it('lands at or under the budget', () => {
    const budget = (lux + ultra) / 2
    const r = fitBudget(base, budget)
    expect(r.fits).toBe(true)
    expect(r.total).toBeLessThanOrEqual(budget)
    expect(totalOf(r.design)).toBe(r.total)
  })

  it('upgrades the reception first by default', () => {
    const r = fitBudget(base, lux * 1.25)
    expect(r.grades.reception).not.toBe('lux')
  })

  it('respects priorities', () => {
    const r = fitBudget(base, lux * 1.08, ['kitchen'])
    expect(r.grades.kitchen).not.toBe('lux')
  })

  it('reports when even Lux is over budget', () => {
    const r = fitBudget(base, lux * 0.5)
    expect(r.fits).toBe(false)
    expect(r.message).toMatch(/above the budget/)
  })

  it('a huge budget reaches Ultra Super Lux everywhere', () => {
    const r = fitBudget(base, ultra * 2)
    expect(new Set(Object.values(r.grades))).toEqual(new Set(['ultra_super_lux']))
    expect(r.design.grade).toBe('ultra_super_lux')
  })
})

describe('renderBrief', () => {
  it('names the specified finishes, pieces and the look style', async () => {
    const { renderBrief } = await import('../src/render-brief')
    const d = defaultDesign('compound-3br-165', 'quiet-luxury', 'super_lux')
    const b = renderBrief(d, 'reception')
    const c = compile(d)
    const rec = c.resolved.rooms.find((r) => r.room.id === 'reception')!
    expect(b.description).toContain(rec.finishes.floor!.name.toLowerCase())
    expect(b.description).toContain(rec.furniture.sofa!.name)
    expect(b.style).toBe(c.resolved.look.render_style)
    expect(b.description.length).toBeLessThan(4000)
  })
})
