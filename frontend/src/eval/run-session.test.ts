/**
 * Session fixtures — the co-editing loop, run through the real agentic loop.
 *
 *   WRIGHT_EVAL_LIVE=1 npx vitest run src/eval/run-session.test.ts
 *
 * These are the turns the product actually is: add something, push back on it, refer to it
 * as "it", correct it by hand and expect that correction to stick. None of it is reachable
 * from the single-round fixtures.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { liveSession, converged, saidSomething, noUnrecoveredFailure, respectedUserEdit } from './session'
import { checkInvariants, formatViolations } from './invariants'
import { flat } from './fixtures'

const MODEL = process.env.WRIGHT_EVAL_MODEL_A ?? null
const ok = (c: { pass: boolean; message: string }) => expect(c.pass, c.message).toBe(true)

describe.skipIf(!LIVE_ENABLED)('session fixtures', () => {
  beforeAll(async () => { console.log(`catalog: ${await loadCatalogForEval()} assets`) }, 30_000)

  it('the swap loop: add a sofa, then say it is too dark', async () => {
    const s = await liveSession(flat(), [
      'add a sofa to the living room',
      'that sofa is too dark — make it lighter',
    ], { model: MODEL })

    const [t1, t2] = s.turns
    console.log(`\n[swap loop]\n  1. ${t1.rounds.length}r ${t1.ms}ms  ${t1.calls.map((c) => c.name).join(' > ')}\n     "${t1.message.slice(0, 110)}"` +
                `\n  2. ${t2.rounds.length}r ${t2.ms}ms  ${t2.calls.map((c) => c.name).join(' > ')}\n     "${t2.message.slice(0, 110)}"`)

    ok(converged(t1)); ok(converged(t2)); ok(saidSomething(t2))
    // The second turn must ACT on the existing sofa, not add a second one.
    expect(s.scene.items.filter((i) => i.assetKey.startsWith('sofa.'))).toHaveLength(1)
    expect(t2.calls.map((c) => c.name)).toContain('swap_object')
  }, 300_000)

  it('back-reference: "move it left" resolves to the piece just placed', async () => {
    const s = await liveSession(flat(), [
      'add a bookshelf to the living room',
      'move it a bit to the left',
    ], { model: MODEL })

    const [t1, t2] = s.turns
    console.log(`\n[back-reference]\n  1. ${t1.calls.map((c) => c.name).join(' > ')}\n  2. ${t2.calls.map((c) => c.name).join(' > ')}`)
    ok(converged(t2))
    expect(t2.calls.map((c) => c.name)).toContain('move_object')
    // Still exactly one bookshelf: "it" was resolved, not re-added.
    expect(s.scene.items).toHaveLength(1)
  }, 300_000)

  it('respects a correction the user made by hand', async () => {
    // Turn 0 places a sofa. Before turn 1 the USER drags it -- the gizmo path, actor 'user'.
    // Turn 1 asks for something unrelated; the sofa must stay where they put it.
    const s0 = await liveSession(flat(), ['add a sofa to the living room'], { model: MODEL })
    const sofa = s0.scene.items.find((i) => i.assetKey.startsWith('sofa.'))
    expect(sofa, 'turn 1 placed no sofa').toBeTruthy()

    const moved: [number, number] = [1.4, 1.6]
    const s = await liveSession(s0.scene, ['now add a floor lamp in the corner'], {
      model: MODEL,
      userEditsBefore: { 0: [{ name: 'move_object', arguments: { item_ref: sofa!.id, at: { position: moved, rotation: sofa!.rotation } } }] },
    })

    // Compare against where the engine SETTLED the drag, not where the drag asked for.
    // move_object clamps to a legal spot, so a request into an occupied corner legitimately
    // lands nearby -- and that settled spot IS the user's edit. The earlier version of this
    // assertion compared the item to its own final position, so it could never fail.
    const before = s.userEditScenes[0]
    const settled = before.items.find((i) => i.id === sofa!.id)?.position
    const ended = s.scene.items.find((i) => i.id === sofa!.id)?.position
    console.log(`\n[user edit respected]\n  asked ${JSON.stringify(moved)} -> settled ${JSON.stringify(settled)} -> ended ${JSON.stringify(ended)}`)
    ok(respectedUserEdit(before, s.scene, sofa!.id))
    ok(converged(s.turns[0]))
  }, 300_000)

  it('recovers from a placement it cannot make, without thrashing', async () => {
    // A wardrobe demanded onto the window wall: the system rejects tall pieces across
    // windows, so the model must choose somewhere else rather than re-issuing the call.
    const s = await liveSession(flat(), [
      'put a tall wardrobe right in front of the window in the living room',
    ], { model: MODEL })
    const t = s.turns[0]
    console.log(`\n[recovery]\n  ${t.rounds.length} rounds, selfCorrected=${t.selfCorrected}\n  ` +
      t.rounds.map((r) => `${r.calls.map((c) => c.name).join('+') || '(text)'} -> ${r.results.map((x) => (x.ok ? 'ok' : 'FAIL')).join(',') || '-'}`).join('\n  ') +
      `\n  "${t.message.slice(0, 140)}"`)

    ok(converged(t))
    ok(saidSomething(t))
    ok(noUnrecoveredFailure(t))
    ok({ pass: checkInvariants(s.scene).length === 0, message: formatViolations(checkInvariants(s.scene)) })
  }, 300_000)

  it('a three-turn session stays sound throughout', async () => {
    const s = await liveSession(flat(), [
      'furnish the living room',
      'the rug is too small, use a bigger one',
      'add a plant in the corner',
    ], { model: MODEL })

    s.turns.forEach((t, i) => console.log(`\n[session] turn ${i + 1}: ${t.rounds.length}r ${t.ms}ms  ${t.calls.map((c) => c.name).join(' > ')}`))
    s.turns.forEach((t) => { ok(converged(t)); ok(saidSomething(t)) })
    ok({ pass: checkInvariants(s.scene).length === 0, message: formatViolations(checkInvariants(s.scene)) })
  }, 600_000)
})

describe.skipIf(!LIVE_ENABLED)('render discipline — render_view bills the user per call', () => {
  it('does NOT render as a flourish on the end of an edit', async () => {
    // Observed before the fix: "that sofa is too dark" produced swap_object > render_view,
    // spending FAL credit nobody asked for. The viewport already shows the change live.
    const s = await liveSession(flat(), [
      'add a sofa to the living room',
      'that sofa is too dark - make it lighter',
      'paint the back wall a warm off-white',
    ], { model: MODEL })
    const renders = s.turns.flatMap((t) => t.calls).filter((c) => c.name === 'render_view')
    expect(renders, `unprompted render_view x${renders.length}`).toHaveLength(0)
  }, 600_000)

  it('DOES render when they actually ask', async () => {
    // The other half: suppressing the flourish must not break the feature.
    const s = await liveSession(flat(), [
      'add a sofa to the living room',
      'show me a photoreal render of that',
    ], { model: MODEL })
    expect(s.turns[1].calls.map((c) => c.name)).toContain('render_view')
  }, 600_000)
})

describe.skipIf(!LIVE_ENABLED)('narration hygiene', () => {
  it('no reply opens with blank lines', async () => {
    // Models habitually start with two newlines, which renders as a gap above EVERY reply.
    // Suppressed at the provider boundary; this guards the user-visible result.
    const s = await liveSession(flat(), [
      'add a sofa to the living room',
      'that sofa is too dark - make it lighter',
    ], { model: MODEL })
    for (const t of s.turns) {
      expect(t.message, `message starts with whitespace: ${JSON.stringify(t.message.slice(0, 20))}`)
        .toBe(t.message.replace(/^\s+/, ''))
    }
  }, 600_000)

  it('a turn is ONE round when everything succeeds', async () => {
    // The closing-confirmation round cost ~2.6s and a full prompt round-trip while the
    // composer stayed disabled. Guard against it coming back.
    const s = await liveSession(flat(), ['add a sofa to the living room'], { model: MODEL })
    expect(s.turns[0].rounds).toHaveLength(1)
  }, 300_000)
})
