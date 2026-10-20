import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compileScene, resolveDesign } from '../src'
import { clientFor, designable, designRoom, fakeSpec, reviseRoom, roomSpec, shortlistFor, swapPiece, worldFor } from '../src/agent'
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

  it('changes a designed room in words: by hand with no model, through the designer with one', async () => {
    const d = (await designRoom(base(), reception.id, async () => undefined)).design
    const roles = (x: typeof d) => (x.rooms[reception.id]?.arrangement?.placements ?? []).map((p) => p.slot)
    expect(roles(d)).toContain('rug')

    // No model: "no rug" and "seat eight" are done by hand; anything else says the designer is needed.
    const steps: string[] = []
    const bare = await reviseRoom(d, reception.id, 'No rug please', async () => undefined, { onStep: (s) => steps.push(s) })
    expect(bare.fake).toBe(true)
    expect(steps).toEqual(['revising', 'laying out', 'done'])
    expect(bare.changes).toEqual(['Took out the rug.'])
    expect(roles(bare.design)).not.toContain('rug')
    expect(roles(bare.design)).toContain('sofa')
    const was = roles(d).filter((s) => s === 'dining_chair').length
    const eight = await reviseRoom(d, reception.id, 'seat eight', async () => undefined)
    expect(roles(eight.design).filter((s) => s === 'dining_chair').length).toBe(8)
    expect(was).not.toBe(8)
    // The new number holds when a piece is swapped afterwards (the room is laid from its spec).
    const pick = shortlistFor(eight.design, reception.id, 'coffee_table').find((x) => !x.current)!.entry.id
    expect(roles(swapPiece(eight.design, reception.id, 'coffee_table', pick).design).filter((s) => s === 'dining_chair').length).toBe(8)
    await expect(reviseRoom(d, reception.id, 'make it warmer', async () => undefined)).rejects.toThrow(/can’t be reached/)

    // A model: its revised spec is laid out; a product it made up is not taken; an unchanged spec changes nothing.
    const spec = roomSpec(d, reception.id)!
    let prompt = ''
    const ask = async (p: string) => {
      prompt = p
      return { ...spec, groups: spec.groups.map((g) => ({ ...g, pieces: g.pieces.filter((x) => x.role !== 'floor_lamp').map((x) => (x.role === 'sofa' ? { ...x, query: 'deep green velvet sofa', product: 'ikea.sofa.made-up' } : x)) })) }
    }
    const r = await reviseRoom(d, reception.id, 'a green sofa, and lose the lamp', ask)
    // The designer is told the seats the room has now, so a later change doesn't put the first brief's back.
    let told = ''
    await reviseRoom(eight.design, reception.id, 'anything', async (p) => { told = p; return undefined }).catch(() => {})
    expect(told).toContain('Seats at the dining table: 8')
    expect(prompt).toContain('THE CLIENT HAS SEEN THE ROOM AND ASKS: "a green sofa, and lose the lamp"')
    expect(r.fake).toBe(false)
    expect(r.changes).toEqual(['Took out the floor lamp.', 'Changed the sofa.'])
    expect(roomSpec(r.design, reception.id)?.groups.flatMap((g) => g.pieces).find((p) => p.role === 'sofa')?.product).toBeUndefined()
    expect(roles(r.design)).not.toContain('floor_lamp')
    const same = await reviseRoom(d, reception.id, 'what does the sofa cost?', async () => spec)
    expect(same.changes).toEqual([])
    expect(same.design).toBe(d)
  }, 60000)

  it('a fake spec is valid for every designed room type', () => {
    const d = base()
    for (const room of getPlan(PLAN).rooms.filter((x) => designable(x.type))) {
      expect(fakeSpec(worldFor(getPlan(PLAN), room), clientFor(d, room.id)).groups.length).toBeGreaterThan(0)
    }
  })
})
