/**
 * Designer eval (recorded fixtures): model outputs are replayed through the real executor and
 * engine. Checks the invariants that must hold whatever the model says — only vetted option
 * ids take effect, budgets are respected, looks never mix — and that errors let it recover.
 * With OPENROUTER_API_KEY and a running backend, `EVAL_LIVE=1` runs the same checks live.
 */
import { compile, defaultDesign, entry, SEEDS, tasteDesign, totalOf, type Design } from '@wright/engine'
import { describe, expect, it } from 'vitest'
import { executeTool, runAgent, type Respond, type RoundOutput } from './agent'

const base = defaultDesign('compound-3br-165', 'sand-linen', 'super_lux')

/** Replay a scripted conversation: each round's output, in order. */
function scripted(rounds: RoundOutput[]): Respond {
  let i = 0
  return async () => rounds[Math.min(i++, rounds.length - 1)]!
}

function lookOnly(d: Design) {
  const c = compile(d)
  for (const r of c.resolved.rooms) {
    for (const e of [...Object.values(r.finishes), ...Object.values(r.furniture)]) expect(e!.id.startsWith(`${d.look}.`)).toBe(true)
  }
}

describe('executor', () => {
  it('lists options in a model-readable format', () => {
    const r = executeTool(base, { id: '1', name: 'list_options', arguments: { room_id: 'reception', target: 'floor' } })
    expect(r.ok).toBe(true)
    expect(r.result).toMatch(/^OPTIONS room=reception target=floor current=sand-linen\.floor\.super_lux\.1/)
    expect(r.result.split('\n').length).toBeGreaterThan(1)
  })

  it('rejects invented ids and lists the valid ones', () => {
    const r = executeTool(base, { id: '1', name: 'swap', arguments: { room_id: 'reception', target: 'sofa', option_id: 'ikea.sofa.99' } })
    expect(r.ok).toBe(false)
    expect(r.result).toMatch(/ERROR: .*Options: sand-linen\.sofa/)
    expect(r.design).toBe(base)
  })

  it('refuses options from another look', () => {
    const r = executeTool(base, { id: '1', name: 'swap', arguments: { room_id: 'reception', target: 'sofa', option_id: 'boho.sofa.super_lux.1' } })
    expect(r.ok).toBe(false)
  })

  it('rejects unknown looks, grades and tools', () => {
    expect(executeTool(base, { id: '1', name: 'set_look', arguments: { look_id: 'art-deco' } }).ok).toBe(false)
    expect(executeTool(base, { id: '1', name: 'set_grade', arguments: { grade: 'economy' } }).ok).toBe(false)
    expect(executeTool(base, { id: '1', name: 'place_object', arguments: {} }).ok).toBe(false)
  })
})

describe('recorded conversations', () => {
  it('"make the reception floor warmer" → list, then swap within the look', async () => {
    const floor2 = 'sand-linen.floor.super_lux.2'
    const r = await runAgent({
      text: 'make the reception floor warmer', design: base,
      respond: scripted([
        { tool_calls: [{ id: 'a', name: 'list_options', arguments: { room_id: 'reception', target: 'floor' } }], message: null },
        { tool_calls: [{ id: 'b', name: 'swap', arguments: { room_id: 'reception', target: 'floor', option_id: floor2 } }], message: null },
        { tool_calls: [], message: 'Switched to the warmer limestone-look porcelain.' },
      ]),
    })
    expect(r.changed).toBe(true)
    expect(r.actions.map((a) => a.ok)).toEqual([true, true])
    expect(compile(r.design).resolved.rooms.find((x) => x.room.id === 'reception')!.finishes.floor!.id).toBe(floor2)
    lookOnly(r.design)
  })

  it('"cheaper bedrooms, keep the reception" → grades drop only in bedrooms', async () => {
    const r = await runAgent({
      text: 'cheaper bedrooms, keep the reception', design: base,
      respond: scripted([
        { tool_calls: ['bedroom-2', 'bedroom-3', 'master'].map((room, i) => ({ id: `g${i}`, name: 'set_grade', arguments: { grade: 'lux', room_id: room } })), message: null },
        { tool_calls: [], message: 'Bedrooms are now Lux; the reception stays Super Lux.' },
      ]),
    })
    expect(totalOf(r.design)).toBeLessThan(totalOf(base))
    const rooms = compile(r.design).resolved.rooms
    expect(rooms.find((x) => x.room.id === 'reception')!.grade).toBe('super_lux')
    expect(rooms.find((x) => x.room.id === 'master')!.grade).toBe('lux')
  })

  it('"I hate grey" with a hallucinated id → error, then the model corrects itself', async () => {
    const r = await runAgent({
      text: 'I hate grey', design: base,
      respond: scripted([
        { tool_calls: [{ id: 'a', name: 'swap', arguments: { room_id: 'reception', target: 'sofa', option_id: 'sofa-beige-xl' } }], message: null },
        { tool_calls: [{ id: 'b', name: 'list_options', arguments: { room_id: 'reception', target: 'sofa' } }], message: null },
        { tool_calls: [{ id: 'c', name: 'swap', arguments: { room_id: 'reception', target: 'sofa', option_id: 'sand-linen.sofa.super_lux.2' } }], message: null },
        { tool_calls: [], message: 'Swapped the sofa for a warmer one.' },
      ]),
    })
    expect(r.actions.map((a) => a.ok)).toEqual([false, true, true])
    expect(r.rounds).toBe(4)
    lookOnly(r.design)
  })

  it('"fit it into 2.5 million" → the budget holds', async () => {
    const r = await runAgent({
      text: 'fit it into 2.5 million', design: base,
      respond: scripted([
        { tool_calls: [{ id: 'a', name: 'fit_budget', arguments: { budget_egp: 2_500_000, priorities: ['reception'] } }], message: null },
        { tool_calls: [], message: 'Done.' },
      ]),
    })
    expect(totalOf(r.design)).toBeLessThanOrEqual(2_500_000)
  })

  it('an impossible budget changes nothing and says so', async () => {
    const r = await runAgent({
      text: 'fit it into 500k', design: base,
      respond: scripted([
        { tool_calls: [{ id: 'a', name: 'fit_budget', arguments: { budget_egp: 500_000 } }], message: null },
        { tool_calls: [], message: 'Even Lux is above that.' },
      ]),
    })
    expect(r.changed).toBe(false)
    expect(r.actions[0]!.ok).toBe(false)
  })

  it('a look switch re-picks everything from the new look', async () => {
    const r = await runAgent({
      text: 'try boho', design: base,
      respond: scripted([{ tool_calls: [{ id: 'a', name: 'set_look', arguments: { look_id: 'boho' } }], message: null }, { tool_calls: [], message: 'Now Boho.' }]),
    })
    expect(r.design.look).toBe('boho')
    lookOnly(r.design)
    expect(entry(compile(r.design).resolved.rooms[0]!.finishes.floor!.id).id.startsWith('boho.')).toBe(true)
  })

  it('ask_user ends the turn with a question and no changes', async () => {
    const r = await runAgent({
      text: 'change it', design: base,
      respond: scripted([{ tool_calls: [{ id: 'a', name: 'ask_user', arguments: { question: 'Change what?', choices: ['The floor', 'The sofa'] } }], message: null }]),
    })
    expect(r.question).toEqual({ text: 'Change what?', choices: ['The floor', 'The sofa'] })
    expect(r.changed).toBe(false)
  })

  it('never runs more than the round limit', async () => {
    const r = await runAgent({
      text: 'loop', design: base,
      respond: scripted([{ tool_calls: [{ id: 'a', name: 'list_options', arguments: { room_id: 'reception', target: 'rug' } }], message: null }]),
    })
    expect(r.rounds).toBe(4)
    expect(r.changed).toBe(false)
    expect(r.reply).not.toMatch(/changed/i)
    expect(r.reply).toMatch(/one room or one piece/)
  })

  it('strips markdown from replies', async () => {
    const r = await runAgent({ text: 'hi', design: base, respond: scripted([{ tool_calls: [], message: '**Quiet Luxury** suits you — try `set_look`.' }]) })
    expect(r.reply).toBe('Quiet Luxury suits you — try set_look.')
  })
})

describe('taste designs (T6)', () => {
  const taste = tasteDesign('compound-3br-165', SEEDS.find((s) => s.id === 'warm-minimal')!.profile)

  it('adjust_taste moves the profile and re-picks the home', () => {
    const r = executeTool(taste, { id: '1', name: 'adjust_taste', arguments: { slider: 'light', amount: -1 } })
    expect(r.ok).toBe(true)
    expect(r.result).toMatch(/^OK taste moved darker/)
    expect(r.design.taste!.scales.lightness![0]).toBeLessThan(taste.taste!.scales.lightness![0])
    expect(compile(r.design).resolved.warnings).toEqual([])
  })

  it('never excludes a chip everywhere; pin pins a listed piece', () => {
    const r = executeTool(taste, { id: '1', name: 'never', arguments: { chip: 'grey' } })
    expect(r.ok).toBe(true)
    expect(r.design.taste!.vetoes).toContain('grey')
    const sofa = executeTool(taste, { id: '2', name: 'list_options', arguments: { room_id: 'reception', target: 'sofa' } }).result.split('\n')[2]!.slice(2).split(' | ')[0]!
    const p = executeTool(taste, { id: '3', name: 'pin', arguments: { option_id: sofa } })
    expect(p.ok).toBe(true)
    expect(compile(p.design).resolved.rooms.find((x) => x.room.id === 'reception')!.furniture.sofa!.id).toBe(sofa)
  })

  it('refuses taste tools on a look design, with the route to take instead', () => {
    const r = executeTool(base, { id: '1', name: 'adjust_taste', arguments: { slider: 'warm', amount: 0.5 } })
    expect(r.ok).toBe(false)
    expect(r.result).toMatch(/ready-made look.*list_options/)
    expect(executeTool(taste, { id: '1', name: 'never', arguments: { chip: 'purple' } }).result).toMatch(/Chips: grey/)
  })
})
