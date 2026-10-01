import { describe, expect, it } from 'vitest'
import { PLANS } from '../src/data'
import { applyToDesign, DesignSpec, newSession, rankFinishes, scorecard, solveSpec, worldFor } from '../src/agent'
import { emptyProfile, tasteDesign } from '../src/taste'

// What a designer would write for Laila: Teta's sideboard holds the focal wall, a curved sofa and a
// pair of tub chairs round a stone table, and Friday lunch for twelve — no coordinates anywhere.
const laila = DesignSpec.parse({
  concept: 'A sunlit cream salon round Teta\'s walnut sideboard, with a long oak table for Friday lunch.',
  rationale: ['Her grandmother\'s sideboard is the heart of the room, so it takes the focal wall.'],
  groups: [
    { id: 'wall', kind: 'focal_wall', intent: 'Teta\'s sideboard under one large tonal artwork.', pieces: [
      { role: 'sideboard', custom: { name: "Teta's walnut sideboard", w: 1.8, d: 0.48, h: 0.82, colors: [{ part: 'body', hex: '#5b3b26' }], material: 'walnut', owned: true } },
      { role: 'wall_art', custom: { name: 'Large tonal artwork', w: 1.4, d: 0.04, h: 1.0, colors: [{ part: 'panel', hex: '#e2d6c2' }], material: 'canvas, oak frame' } },
    ] },
    { id: 'salon', kind: 'conversation', arrangement: 'sofa_and_pair', intent: 'Soft curves close round a heavy stone table.', pieces: [
      { role: 'rug', custom: { name: 'Thick cream wool rug', w: 3.2, d: 2.6, h: 0.02, colors: [{ part: 'field', hex: '#e8e1d3' }] } },
      { role: 'coffee_table', custom: { name: 'Travertine plinth table', w: 1.3, d: 0.9, h: 0.36, curved: true, colors: [{ part: 'top', hex: '#d9ccb4' }], material: 'honed travertine' } },
      { role: 'sofa', custom: { name: 'Curved boucle sofa', w: 3.0, d: 1.1, h: 0.72, curved: true, colors: [{ part: 'upholstery', hex: '#ebe5d9' }], material: 'cream boucle' } },
      { role: 'armchair', count: 2, custom: { name: 'Boucle tub chair', w: 0.85, d: 0.8, h: 0.72, curved: true, colors: [{ part: 'upholstery', hex: '#ebe5d9' }], material: 'cream boucle' } },
      { role: 'side_table', optional: true, custom: { name: 'Travertine drum', w: 0.45, d: 0.45, h: 0.5, curved: true, colors: [{ part: 'top', hex: '#d9ccb4' }], material: 'travertine' } },
    ] },
    { id: 'lunch', kind: 'dining', seats: 12, intent: 'Friday lunch for twelve under the window light.', pieces: [
      { role: 'dining_table', custom: { name: 'Oak table for twelve', w: 3.4, d: 1.0, h: 0.75, colors: [{ part: 'top', hex: '#c9a97e' }], material: 'pale oak' } },
      { role: 'dining_chair', query: 'oak dining chair linen' },
    ] },
  ],
  surfaces: { floor: 'honed travertine', walls: 'limewash plaster' },
  styling: [{ kind: 'floor_plant', corner: 'NW', h: 1.9 }, { kind: 'table_lamp', on: 'side_table' }, { kind: 'flowers', on: 'dining_table' }],
})

describe('designer spec → solver', () => {
  it('lays a spec written in design words into a valid room that meets the brief', () => {
    const plan = PLANS.find((p) => p.id === 'compound-3br-165')!
    const room = plan.rooms.find((r) => r.type === 'reception')!
    const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), 450000, undefined, { seats: 12 })
    const report = solveSpec(s, laila, (surface, q) => rankFinishes(s, surface as never, q)[0]?.id)
    expect(report.groups.map((g) => g.id)).toEqual(['wall', 'salon', 'lunch'])
    expect(report.groups.find((g) => g.id === 'salon')!.missing.filter((m) => !m.startsWith('side'))).toEqual([])
    const card = scorecard(applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux')), room.id, { seats: 12, owned: ['sideboard'], budget: 450000 })
    expect(report.decisions, report.log.join('\n')).toEqual([])
    expect(card.gates, card.notes.join(' | ')).toEqual({ buildable: true, brief: true, vetoes: true, budget: true })
    // The pair flanks the table turned to it — the group opens to the focal wall, no backs to it.
    const p = (id: string) => s.world.pieces.find((x) => x.id === id)!
    const sofa = p('salon_sofa'), table = p('salon_coffee_table'), chairs = [p('salon_armchair'), p('salon_armchair2')]
    for (const c of chairs) expect((c.rot - sofa.rot + 360) % 180, `${c.id} at ${c.at} rot ${c.rot}`).toBe(90)
    const along = (v: [number, number]) => (v[0] - table.at[0]) * Math.sin((sofa.rot * Math.PI) / 180) + (v[1] - table.at[1]) * Math.cos((sofa.rot * Math.PI) / 180)
    for (const c of chairs) expect(Math.abs(along(c.at))).toBeLessThan(0.5)
  })
})
