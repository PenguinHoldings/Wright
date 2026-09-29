import { describe, expect, it } from 'vitest'
import { PLANS } from '../src/data'
import { resolveDesign } from '../src/resolve'
import { applyMoves, Concept, DECK, profileFromEvidence, tasteDesign, templateConcepts, type Evidence } from '../src'
import { validatePlan } from '../src/validate'
import type { Plan } from '../src/types'

const evidence: Evidence[] = [
  { kind: 'said', token: 'lightness:+', sign: 1, strength: 1, quote: 'sun' },
  { kind: 'said', token: 'wood_tone:mid', sign: 1, strength: 0.7, quote: 'old wooden doors' },
  ...DECK.filter((c) => (c.scales.lightness ?? 0) > 0.5).slice(0, 5).map((c): Evidence => ({ kind: 'swipe', card: c.id, verdict: 'keep' })),
]
const base = { ...profileFromEvidence(evidence), lifestyle: ['formal_guests' as const, 'kids' as const] }
const concepts = templateConcepts(base)
const designFor = (planId: string, c?: Concept) => tasteDesign(planId, { ...base, concept: c })
const picks = (planId: string, c?: Concept) => resolveDesign(designFor(planId, c)).rooms.flatMap((r) => [...Object.values(r.finishes), ...Object.values(r.furniture)].map((e) => `${r.room.id}.${e!.id}`))

describe('concepts', () => {
  it('three directions without a model, each valid', () => {
    expect(concepts.map((c) => c.id)).toEqual(['calm', 'signature', 'brave'])
    for (const c of concepts) expect(Concept.parse(c)).toBeTruthy()
  })

  it('every concept lays out every plan validly (generated layouts, no clashes, doors clear)', () => {
    for (const plan of PLANS) for (const c of concepts) {
      const r = resolveDesign(designFor(plan.id, c))
      const laidOut: Plan = { ...plan, layouts: Object.fromEntries(r.rooms.map((x) => [x.room.id, [x.layout]])) }
      expect(validatePlan(laidOut, { requireAllSlots: false }), `${plan.id} · ${c.id}`).toEqual([])
    }
  })

  it('programmes change the rooms themselves, not just the products', () => {
    const plan = 'compound-3br-165'
    const by = (c: Concept) => Object.fromEntries(resolveDesign(designFor(plan, c)).rooms.map((x) => [x.room.type, x.layout.placements]))
    const [calm, signature, brave] = concepts.map(by) as [ReturnType<typeof by>, ReturnType<typeof by>, ReturnType<typeof by>]
    const count = (ps: { slot: string }[] | undefined, slot: string) => (ps ?? []).filter((p) => p.slot === slot).length
    // A formal salon for people who receive guests: two sofas facing.
    expect(count(signature.reception, 'sofa')).toBe(2)
    expect(count(calm.reception, 'sofa')).toBe(1)
    // Dining sized to the programme.
    expect(count(signature.reception, 'dining_chair')).toBeGreaterThan(count(calm.reception, 'dining_chair'))
    // No TV in the braver family room: a sideboard instead; a reading corner.
    expect(count(brave.living, 'media_unit')).toBe(0)
    expect(count(brave.living, 'sideboard')).toBe(1)
    expect(count(signature.master, 'armchair')).toBe(1)
  })

  it('directions pick different finishes and pieces', () => {
    const plan = 'compound-3br-165'
    const [a, b, c] = concepts.map((x) => new Set(picks(plan, x)))
    const differ = (x: Set<string>, y: Set<string>) => [...x].filter((k) => !y.has(k)).length
    expect(differ(a!, c!)).toBeGreaterThan(6)
    expect(differ(a!, b!)).toBeGreaterThan(3)
  })

  it('moves push the profile firmly in their direction', () => {
    const p = applyMoves(base, [{ token: 'accent:terracotta', sign: 1, strength: 1 }, { token: 'lightness:-', sign: 1, strength: 1 }])
    expect(p.sets.accent!.terracotta).toBeGreaterThan(0.8)
    expect(p.scales.lightness![0]).toBeLessThan(base.scales.lightness![0] - 0.5)
  })
})
