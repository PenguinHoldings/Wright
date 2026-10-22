import { describe, expect, it } from 'vitest'
import { COMPOUNDS, unitPlan } from '../src/compounds'
import { CATALOG, maybeEntry, sized } from '../src/data'
import { sizedFor } from '../src/scene'
import { chosenOption, decodeChoices, encodeChoices, linkOrder, roomTotals, shoppingList, unitTotals } from '../src/unit/book-types'
import { FINISHES, unitBook } from '../src/unit/book'
import { TIERS } from '../src/unit/finish-types'
import { fitsEnvelope } from '../src/validate'
import { footprint, overlapArea } from '../src/geometry'

const units = COMPOUNDS.flatMap((c) => c.unitTypes.map((u) => unitPlan(c.id, u.id).id))
const books = units.flatMap((id) => TIERS.map((t) => [`${id} ${t}`, unitBook(id, t)] as const))

describe('unit book: price truth', () => {
  it.each(books)('%s: every material line is a real product with a store, link, price and date; only labour and installed gypsum are ranges', (_, b) => {
    for (const r of b.rooms) for (const d of r.decisions) for (const o of d.options) for (const l of o.lines) {
      if (l.range) {
        expect(d.group === 'labour' || /gypsum ceiling, installed/i.test(l.label), `${d.key}: ${l.label}`).toBe(true)
        expect(l.range.basis.length).toBeGreaterThan(20)
        expect(l.range.low).toBeLessThanOrEqual(l.range.high)
        continue
      }
      expect(l.product, `${d.key}: ${l.label}`).not.toBeNull()
      expect(l.product!.url).toMatch(/^https:\/\//)
      expect(l.product!.price).toBeGreaterThan(0)
      expect(l.product!.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(l.total).toBe(Math.round(l.qty * l.unitPrice))
    }
  })

  it.each(books)('%s: nothing sold out is offered', (_, b) => {
    for (const r of b.rooms) for (const d of r.decisions) for (const o of d.options) for (const l of o.lines) {
      if (l.product) expect(['in', 'showroom', 'quote']).toContain(l.product.stock)
    }
  })

  it.each(books)('%s: every decision but labour offers at least 3 alternatives', (_, b) => {
    for (const r of b.rooms) for (const d of r.decisions) {
      if (d.group === 'labour') continue
      expect(d.options.length, d.key).toBeGreaterThanOrEqual(4)
    }
  })
})

describe('unit book: a bill per room', () => {
  it.each(books)('%s: floors are priced on each room\'s own area, and the rooms add up to the unit', (_, b) => {
    for (const r of b.rooms) {
      const floor = r.decisions.find((d) => d.key === `${r.id}.floor`)!
      expect(floor.options[0]!.lines[0]!.qty).toBeCloseTo(r.area * 1.07, 0)
    }
    const t = unitTotals(b)
    expect(t.total).toBe(b.rooms.reduce((s, r) => s + roomTotals(r).total, 0))
    expect(t.total).toBe(t.materials + t.furniture + t.labour)
    expect(t.low).toBeLessThanOrEqual(t.total)
    expect(t.high).toBeGreaterThanOrEqual(t.total)
  })

  it('the shopping list is every product line once, grouped by store', () => {
    const b = unitBook(units[0]!, 'comfort')
    const { stores, scope } = shoppingList(b)
    const listed = stores.reduce((s, x) => s + x.total, 0) + scope.reduce((s, l) => s + l.total, 0)
    expect(listed).toBe(unitTotals(b).total)
    for (const s of stores) expect(new Set(s.lines.map((l) => l.product!.store))).toEqual(new Set([s.store]))
  })
})

describe('unit book: tiers and swaps', () => {
  it.each(units)('%s: the tiers change at least half the furniture in the main living room', (id) => {
    const pick = (t: (typeof TIERS)[number]) => {
      const b = unitBook(id, t)
      const room = b.rooms.find((r) => r.type === 'reception') ?? b.rooms.find((r) => r.type === 'living')!
      return new Map(room.decisions.filter((d) => d.group === 'furniture').map((d) => [d.key, chosenOption(d).id]))
    }
    const [a, b, c] = TIERS.map(pick)
    for (const [x, y] of [[a!, b!], [b!, c!], [a!, c!]] as const) {
      const shared = [...x.keys()].filter((k) => y.has(k))
      const changed = shared.filter((k) => x.get(k) !== y.get(k))
      expect(changed.length, `${shared.length} shared`).toBeGreaterThanOrEqual(Math.ceil(shared.length / 2))
    }
  })

  it.each(books)('%s: every furniture alternative fits its place in the room', (_, b) => {
    for (const r of b.rooms) for (const d of r.decisions.filter((x) => x.group !== 'labour')) {
      const places = r.footprints.filter((f) => `${r.id}.${f.slot}` === d.key)
      if (!places.length) continue
      for (const o of d.options) {
        const e = maybeEntry(o.id)!
        expect(e, o.id).toBeDefined()
        for (const p of places) expect(fitsEnvelope(sized(e), { slot: e.category as never, envelope: p.envelope }), `${d.key} ${o.id}`).toBe(true)
      }
    }
  })

  it.each(books)('%s: the furnished rooms fit — nothing overlaps, nothing pokes out, 60 cm clear in front of every piece you use', (_, b) => {
    for (const r of b.rooms) {
      for (const f of r.fit) expect(f.level, `${r.name}: ${f.kind} ${f.cm ?? ''} ${f.a ?? ''}→${f.b ?? ''}`).toBe('ok')
      const solid = r.footprints.filter((f) => !['rug', 'wall_art', 'pendant'].includes(f.slot)).map((f) => ({ f, b: footprint([f.x, f.y], f.rot, f.w, f.d) }))
      for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
        const [A, B] = [solid[i]!, solid[j]!]
        if ([A.f.slot, B.f.slot].sort().join('|') === 'dining_chair|dining_table') continue // chairs tuck under
        expect(overlapArea(A.b, B.b), `${r.name}: ${A.f.slot} overlaps ${B.f.slot}`).toBeLessThan(0.01)
      }
    }
  })

  it('swaps survive a link: encode, then decode', () => {
    const b = unitBook(units[0]!, 'premium')
    const d = b.rooms[0]!.decisions.find((x) => x.options.length > 2)!
    const choices = { [d.key]: 2 }
    const s = encodeChoices(b, choices)
    expect(s.length).toBeLessThan(12)
    expect(decodeChoices(b, s)).toEqual(choices)
    expect(unitTotals(b, choices).total).not.toBe(unitTotals(b).total)
  })

  it('a rug sold in sizes is priced by the largest size that fits, never the smallest', () => {
    const rug = CATALOG.find((e) => e.category === 'rug' && e.sizes && e.sizes.length > 2)
    if (!rug) return
    const largest = rug.sizes!.at(-1)!
    const { factor, dims } = sizedFor(rug, 'rug', { w: largest.w + 1, d: largest.d + 1 })
    expect(Math.round(rug.price_egp * factor)).toBe(largest.price)
    expect(dims.w).toBe(largest.w)
    const small = rug.sizes![0]!
    const tight = sizedFor(rug, 'rug', { w: small.w + 0.01, d: small.d + 0.01 })
    expect(Math.round(rug.price_egp * tight.factor)).toBe(small.price)
  })

  it('finishes carry the date each was checked', () => {
    for (const f of FINISHES.products) expect(f.checked).toMatch(/^2026-/)
    expect(Object.keys(FINISHES.checked)).toEqual(expect.arrayContaining(['IKEA', 'Ariika', 'Shabana Stores', 'B.TECH']))
  })
})

describe('unit book: links', () => {
  it.each(books)('%s: decisions added later come last in a link, so links already shared keep their meaning', (_, b) => {
    const order = linkOrder(b).map((d) => d.kind)
    const first = order.indexOf('accent')
    if (first >= 0) expect(order.slice(first).every((k) => k === 'accent')).toBe(true)
    const all = Object.fromEntries(linkOrder(b).map((d) => [d.key, d.options.length - 1]))
    expect(decodeChoices(b, encodeChoices(b, all))).toEqual(Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== b.rooms.flatMap((r) => r.decisions).find((d) => d.key === k)!.chosen)))
  })
})

