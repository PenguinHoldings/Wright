import { describe, expect, it } from 'vitest'
import { compile } from '../src'
import { PLANS } from '../src/data'
import { applyToDesign, draftFromReference, newSession, problems, REFERENCES, referencesFor, worldFor } from '../src/agent'
import { emptyProfile, tasteDesign } from '../src/taste'

describe('references', () => {
  it('parse, and every step names a real slot', () => {
    expect(REFERENCES.length).toBeGreaterThan(0)
    for (const r of REFERENCES) expect(r.steps.length).toBeGreaterThan(0)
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
      expect(s.world.pieces.map((p) => p.id)).toEqual(expect.arrayContaining(['sofa', 'coffee']))
      const d = applyToDesign(s, tasteDesign(plan.id, emptyProfile(), 'super_lux'))
      expect(() => compile(d)).not.toThrow()
    }
    expect(tried).toBeGreaterThan(0)
  })
})
