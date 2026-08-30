/**
 * Reference fidelity — does an attached image actually steer the design, and does it keep
 * steering it on later turns?
 *
 *   WRIGHT_EVAL_LIVE=1 npx vitest run src/eval/run-vision.test.ts
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODEL_A=qwen/qwen3.7-flash npx vitest run src/eval/run-vision.test.ts
 *
 * This is the axis every other fixture misses. The product's premise is that someone pins
 * references and talks; until now the whole harness was text-only, so a vision model could
 * only ever be chosen on evidence that never involved an image.
 *
 * Grounded on purpose: the reference is a low-slung LEATHER sofa from the bundled set, and
 * the catalog really contains sofa.leather_classic alongside sofa.white_linen and sofa.grey.
 * So "did the reference land" has a checkable answer rather than a vibe.
 *
 * Images are sent as data: URIs, not URLs, because the provider fetches image URLs
 * server-side and a dev-server localhost path is not reachable from there.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { LIVE_ENABLED, loadCatalogForEval, streamOnce } from './live'
import { flat } from './fixtures'
import { dispatch } from '../scene/mutators'
import { useScene } from '../scene/store'
import type { ToolCall } from '../resolver/client'

const MODEL = process.env.WRIGHT_EVAL_MODEL_A ?? null
const REF = 'public/refs/looks/leather-black.jpg'

const dataUri = (path: string) =>
  `data:image/jpeg;base64,${readFileSync(path).toString('base64')}`

/** One turn with images attached to the user message, as the app sends them. */
async function turnWithRef(scene: ReturnType<typeof flat>, text: string, refs: string[]) {
  return streamOnce(
    [{ role: 'user', content: [
      { type: 'text', text },
      ...refs.map((url) => ({ type: 'image_url', image_url: { url } })),
    ] }],
    scene,
    { model: MODEL },
  )
}

describe.skipIf(!LIVE_ENABLED)('reference fidelity', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('an attached reference steers which asset gets placed', async () => {
    const ref = dataUri(REF)
    const r = await turnWithRef(flat(), 'add a sofa to the living room like this one', [ref])

    const keys = r.calls.flatMap((c) => {
      const a = c.arguments as Record<string, unknown>
      return typeof a.asset_key === 'string' ? [a.asset_key] : []
    })
    console.log(`\n[reference]\n  calls: ${r.calls.map((c) => c.name).join(' > ')}\n  picked: ${keys.join(', ') || '(none)'}\n  said: "${r.message.slice(0, 160)}"`)

    expect(r.error, `provider error: ${r.error}`).toBeNull()
    expect(keys.length, 'placed nothing at all').toBeGreaterThan(0)
    // The reference is a LEATHER sofa and the catalog has one. Picking the white linen sofa
    // here means the image did not reach the model, or did not influence it.
    expect(keys.join(' '), `reference was a leather sofa; picked ${keys.join(', ')}`).toMatch(/leather/i)
  }, 300_000)

  it('the reference still steers a LATER turn, once it is only in history', async () => {
    // The bug this guards: history used to be flattened to plain strings, so an image
    // informed exactly one turn and then vanished. Turn 2 names no material at all.
    const ref = dataUri(REF)
    const scene = flat()
    useScene.setState({ scene })

    const first = await turnWithRef(scene, 'add a sofa to the living room like this one', [ref])
    dispatch(first.calls as ToolCall[])

    const convo = [
      { role: 'user', content: [
        { type: 'text', text: 'add a sofa to the living room like this one' },
        { type: 'image_url', image_url: { url: ref } },
      ] },
      { role: 'assistant', content: first.message || 'placed a sofa' },
      { role: 'user', content: 'now add an armchair that goes with it' },
    ]
    const second = await streamOnce(convo, useScene.getState().scene, { model: MODEL })

    const keys = second.calls.flatMap((c) => {
      const a = c.arguments as Record<string, unknown>
      return typeof a.asset_key === 'string' ? [a.asset_key] : []
    })
    console.log(`\n[reference persists]\n  turn2 calls: ${second.calls.map((c) => c.name).join(' > ')}\n  picked: ${keys.join(', ') || '(none)'}\n  said: "${second.message.slice(0, 160)}"`)

    expect(second.error, `provider error: ${second.error}`).toBeNull()
    expect(keys.length, 'turn 2 placed nothing').toBeGreaterThan(0)
    // chair.leather_lounge exists; a leather reference should still be pulling.
    expect(keys.join(' '), `picked ${keys.join(', ')} with a leather reference in history`).toMatch(/leather|lounge/i)
  }, 400_000)

  it('describes what is actually in the image rather than guessing', async () => {
    // A blunt check that the pixels arrived: a model that cannot see the image will hedge or
    // describe a generic sofa, and will not name the material unprompted.
    const r = await turnWithRef(flat(), 'what material is the sofa in this reference? one line.', [dataUri(REF)])
    console.log(`\n[describes]\n  "${r.message.slice(0, 200)}"`)
    expect(r.error).toBeNull()
    expect(r.message.toLowerCase(), `did not identify the material: "${r.message.slice(0, 120)}"`).toMatch(/leather/)
  }, 300_000)
})
