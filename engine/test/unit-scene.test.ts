/**
 * The room's 3D is the plan the page priced (docs/goal-unit-3d.md §1–2): same placements and sizes
 * as the 2D footprints, every decision mapped, every option's look the option itself, and nothing
 * drawn that the receipt doesn't price.
 */
import { describe, expect, it } from 'vitest'
import { COMPOUNDS, unitPlan } from '../src/compounds'
import { maybeEntry, sized } from '../src/data'
import { GENERATED, generatedKey } from '../src/library'
import { sizedFor } from '../src/scene'
import { chosenOption } from '../src/unit/book-types'
import { unitBook } from '../src/unit/book'
import { TIERS } from '../src/unit/finish-types'
import { unitRoomScene } from '../src/unit/scene'
import { applyChoices, chosenFootprints } from '../src/unit/scene-types'

const units = COMPOUNDS.flatMap((c) => c.unitTypes.map((u) => unitPlan(c.id, u.id).id))
const books = units.flatMap((id) => TIERS.map((t) => [`${id} ${t}`, unitBook(id, t)] as const))
const SHOWN_DECOR = new Set(['curtain', 'plant', 'bedding'])
const ITEM_KINDS = (g: string) => g === 'furniture' || g === 'lighting' || g === 'touches'
const SHELL: Record<string, string> = { floor: 'floor', skirting: 'none', walls: 'paint', colour: 'colour', feature: 'feature', accent: 'accent', ceiling: 'ceiling', spots: 'spots', ac: 'ac', curtains: 'curtains', door: 'door', plants: 'plants', switches: 'none', labour: 'none' }

describe('unit 3D: the plan, the 2D and the 3D agree', () => {
  it.each(books)('%s: every room\'s 3D has the 2D\'s pieces, at the same places and sizes', (_, b) => {
    for (const room of b.rooms) {
      const rs = unitRoomScene(b, room.id)
      const fp = chosenFootprints(rs)
      expect(fp.length, room.id).toBe(room.footprints.length)
      for (const f of room.footprints) {
        const hit = fp.find((x) => x.slot === f.slot && Math.abs(x.at[0] - f.x) < 0.011 && Math.abs(x.at[1] - f.y) < 0.011 && x.rot === f.rot)
        expect(hit, `${room.id}.${f.slot} at ${f.x},${f.y}`).toBeDefined()
        expect(Math.abs(hit!.w - f.w) < 0.011 && Math.abs(hit!.d - f.d) < 0.011, `${room.id}.${f.slot} size ${hit!.w}×${hit!.d} vs ${f.w}×${f.d}`).toBe(true)
      }
    }
  })

  it.each(books)('%s: every decision maps as the spec says, one look per option', (_, b) => {
    for (const room of b.rooms) {
      const rs = unitRoomScene(b, room.id)
      for (const d of room.decisions) {
        const looks = rs.looks[d.key]!
        expect(looks.length, d.key).toBe(d.options.length)
        for (const l of looks) expect(l.kind, d.key).toBe(SHELL[d.kind] ?? (ITEM_KINDS(d.group) ? 'items' : 'none'))
      }
    }
  })

  it.each(books)('%s: choosing any furniture option draws that product, as many as priced, at its ordered size', (_, b) => {
    for (const room of b.rooms) {
      const rs = unitRoomScene(b, room.id)
      for (const d of room.decisions.filter((x) => ITEM_KINDS(x.group) && !SHELL[x.kind])) {
        d.options.forEach((o, i) => {
          const items = applyChoices(rs, { [d.key]: i }).items.filter((x) => x.slot === d.kind)
          expect(items.length, `${d.key} #${i}`).toBe(o.lines[0]!.qty)
          const e = sized(maybeEntry(o.id)!)
          for (const it of items) {
            expect(it.catalogId).toBe(o.id)
            // No store model: the mesh made from its own photo, when one passed review.
            const k = generatedKey(e)
            if (!e.asset && k && GENERATED[k]) expect(it.asset, `${d.key} #${i} mesh`).toEqual({ kind: 'library', id: k })
            const envelope = room.footprints.find((f) => f.slot === d.kind && Math.abs(f.x - it.at[0]) < 0.011 && Math.abs(f.y - it.at[1]) < 0.011)!.envelope
            const { dims } = sizedFor(e, d.kind as never, envelope)
            expect(Math.abs(it.dims.w - dims.w) + Math.abs(it.dims.d - dims.d), `${d.key} #${i}`).toBeLessThan(0.02)
            // The size the 2D plan draws for this option.
            expect(Math.abs(it.dims.w - o.size!.w) + Math.abs(it.dims.d - o.size!.d), `${d.key} #${i} 2D size`).toBeLessThan(0.02)
          }
        })
      }
    }
  })

  it.each(books)('%s: the 3D shows the receipt — counts as priced, nothing unpriced', (_, b) => {
    for (const room of b.rooms) {
      const rs = unitRoomScene(b, room.id)
      const m = applyChoices(rs)
      const chosen = new Set(room.decisions.map((d) => chosenOption(d).id))
      for (const it of m.items) expect(chosen.has(it.catalogId), it.id).toBe(true)
      for (const d of m.decor.filter((x) => x.roomId === room.id)) expect(SHOWN_DECOR.has(d.kind), d.id).toBe(true)
      const qty = (kind: string) => { const d = room.decisions.find((x) => x.kind === kind); return d ? chosenOption(d).lines[0]!.qty : 0 }
      expect(m.unit!.spots.length, `${room.id} spots`).toBe(qty('spots'))
      expect(m.unit!.ac.length, `${room.id} ac`).toBe(qty('ac'))
      expect(m.decor.filter((x) => x.roomId === room.id && x.kind === 'plant').length, `${room.id} plants`).toBe(qty('plants'))
      // Every point of the room's own extras inside its outline.
      const inside = ([x, y]: [number, number]) => x > room.x - 0.01 && x < room.x + room.w + 0.01 && y > room.y - 0.01 && y < room.y + room.h + 0.01
      for (const p of [...m.unit!.spots.map((s) => s.at), ...m.unit!.ac.map((a) => a.at)]) expect(inside(p), `${room.id} ${p}`).toBe(true)
      // Rooms the book leaves out stand bare.
      for (const z of m.zones.filter((x) => !b.rooms.some((r) => r.id === x.roomId))) expect(z.floor.material.color).toBe('#8F8B84')
    }
  })

  it.each(books)('%s: the floor, colour, feature wall, ceiling and door follow the choice', (_, b) => {
    for (const room of b.rooms) {
      const rs = unitRoomScene(b, room.id)
      const at = (kind: string, i: number) => { const d = room.decisions.find((x) => x.kind === kind); return d && i < d.options.length ? applyChoices(rs, { [d.key]: i }) : null }
      const colour = room.decisions.find((d) => d.kind === 'colour')!
      colour.options.forEach((o, i) => {
        const m = at('colour', i)!
        const faces = m.walls.flatMap((w) => [w.left, w.right]).filter((f) => f?.roomId === room.id)
        expect(faces.length, room.id).toBeGreaterThan(0)
        const feature = new Set(rs.feature.map((f) => `${f.wallId}|${f.side}`))
        const plain = m.walls.flatMap((w) => [[`${w.id}|left`, w.left], [`${w.id}|right`, w.right]] as const).filter(([k, f]) => f?.roomId === room.id && !feature.has(k))
        for (const [, f] of plain) expect(f!.material.color).toBe(o.swatch)
      })
      const floor = room.decisions.find((d) => d.kind === 'floor')!
      const colours = new Set(floor.options.map((_, i) => at('floor', i)!.zones.find((z) => z.roomId === room.id)!.floor.material.color))
      expect(colours.size, `${room.id}: floor options look alike`).toBeGreaterThan(1)
      if (room.decisions.some((d) => d.kind === 'feature')) {
        expect(rs.feature.length, `${room.id} feature wall`).toBeGreaterThan(0)
        const none = at('feature', 0)!
        const f = rs.feature[0]!
        const face = (m: typeof none) => { const w = m.walls.find((x) => x.id === f.wallId)!; return (f.side === 'left' ? w.left : w.right)!.material.color }
        expect(face(none), `${room.id}: no feature wall shows the wall colour`).toBe(chosenOption(colour).swatch)
        // With the feature wall on, it takes the accent chosen, whichever it is.
        const feature = room.decisions.find((d) => d.kind === 'feature')!, accent = room.decisions.find((d) => d.kind === 'accent')!
        accent.options.forEach((o, i) => expect(face(applyChoices(rs, { [feature.key]: 1, [accent.key]: i }))).toBe(o.swatch))
      }
      expect(at('ceiling', 0)!.unit!.ceiling).toBe('slab')
      expect(at('ceiling', 2)!.unit!.ceiling).toBe('cove')
      if (room.decisions.some((d) => d.kind === 'door')) expect(applyChoices(rs).unit!.door, `${room.id} door`).not.toBeNull()
    }
  })

  it('is quick enough to build on a page request', () => {
    const b = unitBook(units[0]!, 'comfort')
    const t0 = performance.now()
    for (const r of b.rooms) unitRoomScene(b, r.id)
    const per = (performance.now() - t0) / b.rooms.length
    expect(per).toBeLessThan(150)
  })
})
