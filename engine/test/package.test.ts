import { describe, expect, it } from 'vitest'
import { BOQ_TRADES, buildPackage, compile, defaultDesign, PLANS, registerDraft, SEEDS, suggestOpenings, tasteDesign, tileSize } from '../src'

const pkg = (d: Parameters<typeof compile>[0]) => buildPackage(compile(d).resolved)

describe('the Wright package', () => {
  const p = pkg(defaultDesign('compound-3br-165', 'sand-linen', 'super_lux'))

  it('the bill of quantities covers every trade, with unique codes, specs and blank labour rates', () => {
    for (const t of BOQ_TRADES) expect(p.boq.lines.some((l) => l.trade === t), t).toBe(true)
    expect(new Set(p.boq.lines.map((l) => l.code)).size).toBe(p.boq.lines.length)
    for (const l of p.boq.lines) {
      expect(l.qty, l.code).toBeGreaterThan(0)
      expect(l.spec.length, `${l.code} spec`).toBeGreaterThan(10)
      expect(l.labourRate).toBeNull()
      expect(l.materialTotal).toBe(Math.round(l.qty * l.materialRate))
    }
  })

  it('wiring devices are real products on their own lines; the rough-in stays an estimate', () => {
    const el = p.boq.lines.filter((l) => l.trade === 'Electrical')
    for (const kind of ['socket', 'switch']) {
      const device = el.find((l) => /device$/.test(l.item) && new RegExp(kind, 'i').test(l.item))
      const rough = el.find((l) => /rough-in$/.test(l.item) && new RegExp(kind, 'i').test(l.item))
      expect(device?.estimate, `${kind} device`).toBe(false)
      expect(device?.spec).toMatch(/Schneider/)
      expect(rough?.estimate, `${kind} rough-in`).toBe(true)
      expect(device!.qty).toBe(rough!.qty)
    }
  })

  it('services follow practice: sockets both sides of every bed, an AC per habitable room, a WC + shattaf per wet room', () => {
    const r = compile(defaultDesign('compound-3br-165')).resolved
    for (const x of r.rooms) {
      const pts = p.points.filter((q) => q.roomId === x.room.id)
      for (const q of pts) {
        expect(q.at[0] >= x.room.x - 0.01 && q.at[0] <= x.room.x + x.room.w + 0.01, `${q.id} in room`).toBe(true)
        expect(q.at[1] >= x.room.y - 0.01 && q.at[1] <= x.room.y + x.room.h + 0.01, `${q.id} in room`).toBe(true)
      }
      if (x.layout.placements.some((q) => q.slot === 'bed')) expect(pts.filter((q) => q.kind === 'socket' && q.height === 0.6)).toHaveLength(2)
      if (['master', 'bedroom', 'reception', 'living'].includes(x.room.type)) expect(pts.some((q) => q.kind === 'ac')).toBe(true)
      if (['bath', 'guest_wc'].includes(x.room.type)) {
        expect(pts.some((q) => q.kind === 'wc')).toBe(true)
        expect(pts.some((q) => q.kind === 'shattaf')).toBe(true)
      }
      if (x.room.type !== 'corridor') expect(pts.some((q) => q.kind === 'switch'), `${x.room.id} has a switch`).toBe(true)
    }
    expect(p.points.filter((q) => q.kind === 'panel')).toHaveLength(1)
  })

  it('drawings: plan, electrical, plumbing, ceiling, a tiling sheet per wet room, the kitchen elevation', () => {
    const kinds = p.sheets.map((s) => s.kind)
    for (const k of ['plan', 'electrical', 'plumbing', 'ceiling', 'kitchen'] as const) expect(kinds).toContain(k)
    expect(kinds.filter((k) => k === 'tiling')).toHaveLength(3)
    const plan = p.sheets.find((s) => s.kind === 'plan')!
    expect(plan.dims.length).toBeGreaterThan(20)
    expect(p.sheets.find((s) => s.kind === 'electrical')!.notes.join(' ')).toMatch(/engineer/)
    const tiles = p.sheets.find((s) => s.kind === 'tiling')!
    expect(tiles.legend.reduce((s, l) => s + l.count, 0)).toBe(tiles.rects.length)
  })

  it('the buying plan orders before things are needed, with dated prices and lead times', () => {
    expect(p.buying.length).toBeGreaterThan(20)
    for (const b of p.buying) {
      expect(b.orderAt).toBeLessThanOrEqual(b.neededBy)
      expect(b.priceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(b.leadTime.length).toBeGreaterThan(3)
    }
    expect(p.buying.some((b) => b.category === 'Commodities' && /Cement/.test(b.item))).toBe(true)
    expect(p.buying.some((b) => b.category === 'Furniture' && b.from === 'IKEA')).toBe(true)
  })

  it('checklists: all eleven stages, tied to this design', () => {
    expect(p.checklists.map((c) => c.step)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(p.checklists.find((c) => c.step === 2)!.items.join(' ')).toMatch(/\d+ socket/)
    expect(p.checklists.find((c) => c.step === 4)!.items.some((i) => /Master bath/.test(i))).toBe(true)
  })

  it('reads tile sizes from finish names', () => {
    expect(tileSize('Travertine-look porcelain 60×120')).toEqual([0.6, 1.2])
    expect(tileSize('Sand ceramic 30x90')).toEqual([0.3, 0.9])
    expect(tileSize('Honed stone')).toEqual([0.6, 0.6])
  })

  it('builds for taste designs and drawn plans too', () => {
    expect(pkg(tasteDesign(PLANS[1]!.id, SEEDS[3]!.profile)).boq.lines.length).toBeGreaterThan(30)
    const rooms = PLANS[0]!.rooms.map((r) => ({ ...r }))
    const draft = { name: 'x', wallHeight: 2.9, rooms, openings: suggestOpenings({ rooms }) }
    const id = registerDraft(draft)
    const d = pkg({ ...defaultDesign(id, 'boho'), customPlan: draft })
    expect(d.sheets.some((s) => s.kind === 'kitchen')).toBe(true)
  })
})
