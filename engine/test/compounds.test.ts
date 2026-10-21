import { describe, expect, it } from 'vitest'
import { COMPOUNDS, planIdFor, unitDraft, unitPlan } from '../src/compounds'
import { compile } from '../src/compile'
import { planArea } from '../src/geometry'
import { validateDraft } from '../src/layout/draft'
import { GRADES, type Design } from '../src/types'

const units = COMPOUNDS.flatMap((c) => c.unitTypes.map((u) => ({ c, u })))

describe('real compounds', () => {
  it('has at least 5 compounds and 12 unit types, all core and shell, each with a dated source', () => {
    expect(COMPOUNDS.length).toBeGreaterThanOrEqual(5)
    expect(units.length).toBeGreaterThanOrEqual(12)
    for (const { c, u } of units) {
      expect(c.finishing).toBe('core_shell')
      expect(u.source.url).toMatch(/^https:\/\//)
      expect(u.source.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it.each(units.map(({ c, u }) => [`${c.id}/${u.id}`, u] as const))('%s: draws cleanly — no overlaps, every room reachable through a door', (_, u) => {
    expect(validateDraft(unitDraft(u))).toEqual([])
  })

  it.each(units.map(({ c, u }) => [`${c.id}/${u.id}`, u] as const))('%s: printed room sizes are matched within 10 cm', (_, u) => {
    const rooms = new Map(unitDraft(u).rooms.map((r) => [r.id, r]))
    for (const [id, [a, b]] of Object.entries(u.printed ?? {})) {
      const r = rooms.get(id)!
      expect(r, id).toBeDefined()
      const off = Math.min(Math.max(Math.abs(r.w - a), Math.abs(r.h - b)), Math.max(Math.abs(r.w - b), Math.abs(r.h - a)))
      expect(off, `${id} ${r.w}×${r.h} vs printed ${a}×${b}`).toBeLessThanOrEqual(0.1001)
    }
  })

  // Egyptian built-up area counts walls, terraces and a share of stairs and lobbies; printed room
  // sizes are measured inside the walls. So the drawn rooms add up to well under the published figure.
  it.each(units.map(({ c, u }) => [`${c.id}/${u.id}`, u] as const))('%s: net room area is 55–90% of the published built-up area', (_, u) => {
    const share = planArea(unitDraft(u)) / u.bua
    expect(share).toBeGreaterThanOrEqual(0.55)
    expect(share).toBeLessThanOrEqual(0.9)
  })

  it.each(units.map(({ c, u }) => [`${c.id}/${u.id}`, c.id, u.id] as const))('%s: compiles in every tier', (_, cid, uid) => {
    const plan = unitPlan(cid, uid)
    expect(plan.id).toBe(planIdFor(cid, uid))
    for (const grade of GRADES) {
      const d: Design = { version: 1, plan: plan.id, look: 'sand-linen', grade, budget_egp: null, finishes: {}, rooms: {} }
      const { bom, scene } = compile(d)
      expect(bom.total).toBeGreaterThan(0)
      expect(scene).toBeDefined()
    }
  })
})
