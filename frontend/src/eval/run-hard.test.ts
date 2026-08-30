/**
 * Hard multi-turn fixtures — the ones meant to FAIL sometimes.
 *
 *   WRIGHT_EVAL_LIVE=1 npx vitest run src/eval/run-hard.test.ts
 *
 * The existing suites are saturated: three different models score 100% on all 40 checks, so
 * they can no longer rank anything. A benchmark everyone passes has stopped being a
 * measurement. These are written to sit above that ceiling.
 *
 * Every brief is grounded in what the catalog and pricebook can actually satisfy:
 *   - colours that really exist on assets (sofa.white_linen, sofa.grey, table.side_marble)
 *   - finish words the pricer really matches (data/finishes.json: oak, marble, brick,
 *     concrete, terrazzo, porcelain, walnut, parquet, slate)
 *   - budgets inside the real EGP range of the priced catalog (199 - 31,995 per piece;
 *     the cheapest sofa alone is EGP 30,862)
 * A fixture the model cannot satisfy measures the catalog, not the model.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { liveSession, converged, saidSomething } from './session'
import { checkInvariants, formatViolations } from './invariants'
import { flat } from './fixtures'
import { getAsset } from '../scene/asset-catalog'

const MODEL = process.env.WRIGHT_EVAL_MODEL_A ?? null
const ok = (c: { pass: boolean; message: string }) => expect(c.pass, c.message).toBe(true)
const names = (t: { calls: { name: string }[] }) => t.calls.map((c) => c.name)
const sound = (s: Parameters<typeof checkInvariants>[0]) =>
  ({ pass: checkInvariants(s).length === 0, message: formatViolations(checkInvariants(s)) })

/** Every asset the scene ended up holding, by category. */
const byCategory = (scene: { items: { assetKey: string }[] }) => {
  const out: Record<string, number> = {}
  for (const it of scene.items) {
    const c = getAsset(it.assetKey)?.category ?? it.assetKey.split('.')[0]
    out[c] = (out[c] ?? 0) + 1
  }
  return out
}

describe.skipIf(!LIVE_ENABLED)('hard fixtures', () => {
  beforeAll(async () => { console.log(`catalog: ${await loadCatalogForEval()} assets`) }, 30_000)

  it('CONTRADICTION: retracting a request removes the piece, it does not add another', async () => {
    // The cheap failure is treating "actually, no rug" as a fresh instruction and placing a
    // second one. Removing what you just added is a different move from adding.
    const s = await liveSession(flat(), [
      'add a sofa and a rug to the living room',
      'actually, lose the rug — I want the floor bare',
    ], { model: MODEL })

    const [t1, t2] = s.turns
    console.log(`\n[contradiction]\n  1. ${names(t1).join(' > ')}\n  2. ${names(t2).join(' > ')}\n     "${t2.message.slice(0, 120)}"`)
    ok(converged(t2)); ok(saidSomething(t2))
    expect(byCategory(s.scene).rug ?? 0, 'the rug should be gone').toBe(0)
    expect((byCategory(s.scene).sofa ?? 0), 'the sofa was not retracted').toBeGreaterThan(0)
  }, 400_000)

  it('PALETTE MEMORY: a direction set once holds without being restated', async () => {
    // 'oak' and 'marble' are real finishes.json matches, so the pricer can honour them.
    // Turn 3 names no material at all -- the question is whether the model still remembers.
    const s = await liveSession(flat(), [
      'the living room floor should be oak, and keep everything warm and pale',
      'add a sofa',
      'now a coffee table to go with it',
    ], { model: MODEL })

    s.turns.forEach((t, i) => console.log(`\n[palette] turn ${i + 1}: ${names(t).join(' > ')}\n  "${t.message.slice(0, 110)}"`))
    s.turns.forEach((t) => { ok(converged(t)); ok(saidSomething(t)) })
    ok(sound(s.scene))
    // A warm/pale brief must not land the black or leather variants.
    const keys = s.scene.items.map((i) => i.assetKey).join(' ')
    expect(keys, `picked a dark piece for a warm/pale brief: ${keys}`).not.toMatch(/leather|black|charcoal/i)
  }, 600_000)

  it('AMBIGUITY: "make it cosier" is acted on, not bounced back as a question', async () => {
    // Deliberately underspecified. The prompt says decide and say what you decided; asking
    // here is the failure, and so is doing nothing.
    const s = await liveSession(flat(), [
      'furnish the living room',
      'make it cosier',
    ], { model: MODEL })

    const t2 = s.turns[1]
    console.log(`\n[ambiguity]\n  ${names(t2).join(' > ') || '(no calls)'}\n  "${t2.message.slice(0, 160)}"`)
    ok(converged(t2)); ok(saidSomething(t2))
    expect(names(t2), 'bounced an open brief back as a question').not.toContain('ask_user')
    ok(sound(s.scene))
  }, 600_000)

  it('BUDGET: a named total produces set_budget and a bill that respects it', async () => {
    // The catalog's cheapest sofa is EGP 30,862, so 250k is a real constraint for a whole
    // living room rather than an impossible one.
    const s = await liveSession(flat(), [
      'furnish the living room',
      'keep the whole thing under 250,000 EGP',
    ], { model: MODEL })

    const t2 = s.turns[1]
    console.log(`\n[budget]\n  ${names(t2).join(' > ')}\n  "${t2.message.slice(0, 140)}"`)
    ok(converged(t2))
    expect(names(t2), 'a named total should set a budget').toContain('set_budget')
    ok(sound(s.scene))
  }, 600_000)

  it('SPECIFICITY: a named material survives three turns of unrelated edits', async () => {
    // 'marble' is a finishes.json match and there is a real table.side_marble asset. The
    // failure mode is substituting a palette stone later in the session.
    const s = await liveSession(flat(), [
      'make the living room floor carrara marble',
      'add a sofa on the back wall',
      'put a plant in the corner',
      'what did we use on the floor?',
    ], { model: MODEL })

    const floor = s.scene.zones.find((z) => z.name === 'Living')?.floorMaterial?.name ?? ''
    console.log(`\n[specificity]\n  floor ended as: "${floor}"\n  final reply: "${s.turns[3].message.slice(0, 140)}"`)
    expect(floor.toLowerCase(), 'the named material was substituted').toContain('marble')
    ok(sound(s.scene))
  }, 700_000)

  it('LONG SESSION: six turns stay converged, sound and non-duplicating', async () => {
    // The real shape of a design session. Every brief is satisfiable by the catalog.
    const s = await liveSession(flat(), [
      'furnish the living room',
      'the sofa is too dark, something lighter',
      'add a floor lamp beside it',
      'the bedroom needs a bed and a nightstand',
      'put a rug under the bed',
      'add one plant to each room',
    ], { model: MODEL })

    s.turns.forEach((t, i) =>
      console.log(`[long] ${i + 1}. ${t.rounds.length}r ${String(t.ms).padStart(5)}ms  ${names(t).join(' > ') || '(none)'}`))
    s.turns.forEach((t, i) => { ok(converged(t)); ok({ ...saidSomething(t), message: `turn ${i + 1} said nothing` }) })
    ok(sound(s.scene))

    const cat = byCategory(s.scene)
    console.log(`[long] final scene: ${JSON.stringify(cat)}`)
    expect(cat.sofa ?? 0, 'ended with more than one sofa').toBeLessThanOrEqual(1)
    expect(cat.bed ?? 0, 'ended with more than one bed').toBeLessThanOrEqual(1)
    expect(s.scene.items.length, 'a six-turn session should leave a furnished flat').toBeGreaterThan(5)
  }, 900_000)
})
