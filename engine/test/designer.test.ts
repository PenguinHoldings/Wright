import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compileScene, resolveDesign } from '../src'
import { clientFor, designable, designRoom, fakeSpec, roomSpec, shortlistFor, swapPiece, worldFor } from '../src/agent'
import { plan as getPlan } from '../src/data'
import { profileFromEvidence, tasteDesign } from '../src/taste'

const PLAN = 'compound-3br-165'
const base = () => tasteDesign(PLAN, profileFromEvidence([], {}), 'super_lux')
const reception = getPlan(PLAN).rooms.find((r) => r.type === 'reception')!

describe('designer, room by room', () => {
  it('designs the living rooms and bedrooms, not kitchens or bathrooms', () => {
    expect(designable('reception')).toBe(true)
    expect(designable('master')).toBe(true)
    expect(designable('kitchen')).toBe(false)
    expect(designable('bath')).toBe(false)
  })

  it('with no model, still lays out a plain room and says so', async () => {
    const steps: string[] = []
    const r = await designRoom(base(), reception.id, async () => undefined, { onStep: (s) => steps.push(s) })
    expect(r.fake).toBe(true)
    expect(steps).toEqual(['planning', 'laying out', 'done'])
    const placed = r.design.rooms[reception.id]?.arrangement?.placements ?? []
    expect(placed.some((p) => p.slot === 'sofa')).toBe(true)
    expect(compileScene(resolveDesign(r.design)).items.some((i) => i.roomId === reception.id && i.slot === 'sofa')).toBe(true)
  })

  it('plans, searches, chooses and lays out with a model', async () => {
    const saved = JSON.parse(readFileSync(join(import.meta.dirname, '../../data/eval/specs/v4-base-a.json'), 'utf8')).spec
    const prompts: string[] = []
    // The "model": the saved plan first; then, asked to choose, the same plan with a real sofa picked.
    const ask = async (prompt: string) => {
      prompts.push(prompt)
      if (prompts.length === 1) return saved
      const sofa = prompt.match(/\[[A-Z]\d\] (ikea\.sofa\.\d+|ariika\.sofa\.\d+)/)?.[1]
      return { ...saved, groups: saved.groups.map((g: { pieces: { role: string }[] }) => ({ ...g, pieces: g.pieces.map((p) => (p.role === 'sofa' && sofa ? { ...p, custom: undefined, query: 'sofa', product: sofa } : p)) })) }
    }
    const r = await designRoom(base(), reception.id, ask)
    expect(r.fake).toBe(false)
    expect(prompts[1]).toContain('WHAT THE SHOPS HAVE')
    expect(r.real.chosen).toBeGreaterThan(0)
    expect(r.design.rooms[reception.id]?.arrangement?.note).toBe(r.spec.concept.slice(0, 600))
    expect(r.report.decisions).toEqual([])

    // A swap from the shortlist re-solves the room around the new piece, and can go back to made to measure.
    const list = shortlistFor(r.design, reception.id, 'coffee_table')
    expect(list.length).toBeGreaterThan(2)
    const pick = list.find((x) => !x.current)!.entry.id
    const swapped = swapPiece(r.design, reception.id, 'coffee_table', pick)
    expect(swapped.design.rooms[reception.id]?.arrangement?.placements.some((p) => p.entry === pick)).toBe(true)
    expect(roomSpec(swapped.design, reception.id)?.groups.flatMap((g) => g.pieces).find((p) => p.role === 'coffee_table')?.product).toBe(pick)
    const back = swapPiece(swapped.design, reception.id, 'coffee_table', null)
    expect(back.design.rooms[reception.id]?.arrangement?.placements.some((p) => p.entry === pick)).toBe(false)
    expect(compileScene(resolveDesign(back.design)).items.some((i) => i.roomId === reception.id && i.slot === 'coffee_table')).toBe(true)
  }, 60000)

  it('a fake spec is valid for every designed room type', () => {
    const d = base()
    for (const room of getPlan(PLAN).rooms.filter((x) => designable(x.type))) {
      expect(fakeSpec(worldFor(getPlan(PLAN), room), clientFor(d, room.id)).groups.length).toBeGreaterThan(0)
    }
  })
})
