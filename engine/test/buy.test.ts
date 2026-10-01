import { describe, expect, it } from 'vitest'
import { buyability, checkout, compile, listOptions, swap, totalOf, workshopPrice, WORKSHOP } from '../src'
import { customEntry } from '../src/custom'
import { CATALOG } from '../src/data'
import { draftFromReference, newSession, reference, applyToDesign, worldFor } from '../src/agent'
import { PLANS } from '../src/data'
import { emptyProfile, tasteDesign } from '../src/taste'

describe('buy', () => {
  it('a real retailer page is buy-now; a hero piece is made to order at the rate card; the rest is a quote', () => {
    const ikea = CATALOG.find((e) => e.retailer === 'IKEA' && e.url && !e.unbound)!
    expect(buyability(ikea)).toMatchObject({ status: 'buy', seller: 'IKEA', url: ikea.url })
    const sofa = customEntry({ id: 'custom.curved-sofa', slot: 'sofa', name: 'Curved boucle sofa', grade: 'super_lux', dims: { w: 3.0, d: 1.17, h: 0.72 }, colors: {}, curved: true, material: 'cream boucle', owned: false })
    expect(buyability(sofa)).toMatchObject({ status: 'made_to_order', seller: WORKSHOP.workshop, deposit: 0.5 })
    expect(sofa.price_egp).toBe(WORKSHOP.pieces.wright_curved_sofa!.price)
    expect(sofa.unbound).toBe(false)
    // A bigger order costs more, by footprint.
    expect(workshopPrice(sofa.asset, { w: 3.6, d: 1.17 })!).toBeGreaterThan(sofa.price_egp)
    const odd = customEntry({ id: 'custom.odd', slot: 'console', name: 'Odd console', grade: 'super_lux', dims: { w: 1.2, d: 0.4, h: 0.8 }, colors: {}, curved: false, material: 'lacquer', owned: false })
    expect(buyability(odd).status).toBe('quote')
  })

  it('swap in an arranged room: the designer piece is current, a swap changes what is shown and the price', () => {
    const plan = PLANS.find((p) => p.id === 'compound-3br-165')!
    const room = plan.rooms.find((r) => r.type === 'reception')!
    const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined)
    draftFromReference(s, reference('salon-cream-travertine'))
    const d = applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux'))
    const opts = listOptions(d, room.id, 'armchair')
    expect(opts[0]!.current).toBe(true)
    expect(opts[0]!.id).toMatch(/^custom\./)
    const other = opts.find((o) => !o.current)!
    const next = swap(d, room.id, 'armchair', other.id)
    const shown = compile(next).scene.items.filter((i) => i.roomId === room.id && i.slot === 'armchair')
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.every((i) => i.catalogId === other.id)).toBe(true)
    expect(totalOf(next)).not.toBe(totalOf(d))
    expect(listOptions(next, room.id, 'armchair').find((o) => o.current)!.id).toBe(other.id)
  })

  it('checkout: a reference room becomes orders per seller, deposits due now, a ready date', () => {
    const plan = PLANS.find((p) => p.id === 'compound-3br-165')!
    const room = plan.rooms.find((r) => r.type === 'reception')!
    const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined)
    draftFromReference(s, reference('salon-cream-travertine'))
    const c = checkout(compile(applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux'))).bom.lines)
    const workshop = c.orders.find((o) => o.seller === WORKSHOP.workshop)!
    expect(workshop.status).toBe('made_to_order')
    expect(workshop.dueNow).toBe(Math.round(workshop.total * 0.5))
    expect(c.buyable).toBe(c.orders.reduce((t, o) => t + o.total, 0))
    expect(c.readyInDays).toBeGreaterThanOrEqual(35)
  })
})
