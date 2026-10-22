/**
 * Drawn plans (docs/archive/REWORK.md §4) must survive the viewer's own schemas (Pascal validates every node:
 * cabinet widths, opening sizes …) — auto layouts are generated, so check real conversions.
 */
import { PLANS, SEEDS, compile, defaultDesign, registerDraft, suggestOpenings, tasteDesign, type Room } from '@wright/engine'
import { describe, expect, it } from 'vitest'
import { modelToPascal } from './to-pascal'

function draftWith(extra: Room[], widen = 0) {
  const rooms = PLANS[0]!.rooms.map((r) => (r.type === 'kitchen' ? { ...r, w: r.w + widen } : { ...r }))
  // Widening the kitchen pushes nothing: it sits on the east edge, so it just grows outward.
  return { name: 'Drawn', wallHeight: 2.9, rooms: [...rooms, ...extra], openings: suggestOpenings({ rooms: [...rooms, ...extra] }) }
}

describe('drawn plans in the viewer', () => {
  it.each([
    ['an extra bedroom', draftWith([{ id: 'study', name: 'Study', type: 'bedroom', x: 15, y: 0, w: 3.4, h: 3.6 }])],
    ['a long kitchen wall', draftWith([], 2.2)],
  ])('%s converts to a valid Pascal graph (look and taste)', (_name, draft) => {
    const id = registerDraft(draft)
    for (const d of [defaultDesign(id, 'boho', 'super_lux'), tasteDesign(id, SEEDS[2]!.profile)]) {
      const scene = compile({ ...d, customPlan: draft }).scene
      expect(() => modelToPascal(scene)).not.toThrow()
    }
  })
})
