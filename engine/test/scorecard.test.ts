import { describe, expect, it } from 'vitest'
import { PLANS } from '../src/data'
import { applyToDesign, deltaE, draftFromReference, newSession, reference, run, scorecard, worldFor, type Action } from '../src/agent'
import { emptyProfile, tasteDesign } from '../src/taste'

const plan = PLANS.find((p) => p.id === 'compound-3br-165')!
const room = plan.rooms.find((r) => r.type === 'reception')!
const draft = () => {
  const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined)
  draftFromReference(s, reference('salon-cream-travertine'))
  return s
}

describe('scorecard', () => {
  it('colour distance: identical is 0, cream vs black is large', () => {
    expect(deltaE('#ece6da', '#ece6da')).toBe(0)
    expect(deltaE('#ece6da', '#111111')).toBeGreaterThan(80)
  })

  it('a reference room is buildable and on palette, but fails the brief without the table it asks for', () => {
    const s = draft()
    const ref = reference('salon-cream-travertine')
    const card = scorecard(applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux')), room.id, { seats: 12, budget: 450000, palette: ref.palette.map((p) => p.hex) })
    expect(card.gates.buildable).toBe(true)
    expect(card.gates.brief).toBe(false)
    expect(card.notes.join(' ')).toMatch(/dining table/)
    expect(card.metrics.palette!).toBeGreaterThan(0.7)
    expect(card.metrics.focalFeature).toBe(true)
    expect(card.metrics.rugUnderSeats).toBe(1)
  })

  it('an overlap makes it unbuildable; a kept piece the client owns counts', () => {
    const s = draft()
    run(s, { tool: 'custom', slot: 'console', name: "Teta's walnut sideboard", w: 1.6, d: 0.45, h: 0.8, colors: [{ part: 'body', hex: '#5a3d2b' }], owned: true, material: 'walnut' } as Action)
    run(s, { tool: 'place', entry: "custom.teta-s-walnut-sideboard", id: 'teta', at: [s.world.pieces.find((p) => p.slot === 'sofa')!.at[0], s.world.pieces.find((p) => p.slot === 'sofa')!.at[1]] } as Action)
    const card = scorecard(applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux')), room.id, { owned: ['console'] })
    expect(card.gates.buildable).toBe(false)
    expect(card.metrics.ownedKept).toEqual(['console'])
  })
})
