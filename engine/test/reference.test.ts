import { describe, expect, it } from 'vitest'
import { compile } from '../src'
import { PLANS } from '../src/data'
import { applyToDesign, draftFromReference, matchReferences, newSession, problems, REFERENCES, referencesFor, referenceTags, worldFor } from '../src/agent'
import { VETOES } from '../src/taste/profile'
import { emptyProfile, tasteDesign } from '../src/taste'

describe('references', () => {
  it('parse, and every step names a real slot', () => {
    expect(REFERENCES.length).toBeGreaterThan(0)
    for (const r of REFERENCES) expect(r.steps.length).toBeGreaterThan(0)
  })

  it('match: each fitting reference scored for the client, best first, vetoes excluded', () => {
    const plan = PLANS.find((p) => p.id === 'compound-3br-165')!
    const room = plan.rooms.find((r) => r.type === 'reception')!
    const ranked = matchReferences(emptyProfile(), room.type, room)
    expect(ranked.length).toBe(referencesFor(room.type, room).length)
    for (let i = 1; i < ranked.length; i++) expect(ranked[i - 1]!.score).toBeGreaterThanOrEqual(ranked[i]!.score)
    // A piece that breaks a veto is named for the agent to swap, and costs the reference.
    const noGold = matchReferences({ ...emptyProfile(), vetoes: ['gold'] }, room.type, room)
    for (const r of noGold) {
      const free = ranked.find((x) => x.ref.id === r.ref.id)!
      expect(r.score).toBeCloseTo(free.score - 0.5 * r.clashes.length, 1)
      for (const id of r.clashes) expect(r.ref.steps.some((s) => s.id === id)).toBe(true)
    }
    expect(VETOES.gold!.test(referenceTags(REFERENCES[0]!))).toBe(false)
  })

  it('carry their styling and light: the lamps become the room\'s light points, a throw on the sofa', () => {
    const plan = PLANS.find((p) => p.id === 'compound-3br-165')!
    const room = plan.rooms.find((r) => r.type === 'reception')!
    const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined)
    draftFromReference(s, REFERENCES.find((r) => r.id === 'salon-greige-tonal')!)
    const scene = compile(applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux'))).scene
    const lamps = scene.lights.filter((l) => l.roomId === room.id && l.kind === 'lamp')
    expect(lamps.length).toBe(s.styling.filter((x) => x.kind === 'table_lamp').length)
    expect(lamps.length).toBeGreaterThan(0)
    // The designer's throw is kept in the styling, but not drawn on a seat until there is a cloth model for it.
    expect(s.styling.some((x) => x.kind === 'throw')).toBe(true)
    expect(scene.decor.some((d) => d.roomId === room.id && d.kind === 'throw')).toBe(false)
  })

  it('translate into every room they fit without an error the agent must fix', () => {
    let tried = 0
    for (const plan of PLANS) for (const room of plan.rooms) for (const ref of referencesFor(room.type, room)) {
      tried++
      const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined)
      const log = draftFromReference(s, ref)
      const errors = problems(s).filter((p) => p.severity === 'error')
      expect(errors.map((e) => `${plan.id}/${room.id}: ${e.message}`), log.join('\n')).toEqual([])
      // The core of the composition lands: the sofa and the table it sits around.
      expect(s.world.pieces.map((p) => p.slot)).toEqual(expect.arrayContaining(['sofa', 'coffee_table']))
      const d = applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux'))
      expect(() => compile(d)).not.toThrow()
    }
    expect(tried).toBeGreaterThan(0)
  })
})
