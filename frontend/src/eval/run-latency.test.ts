/**
 * How long is the UI silent?
 *
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODELS="a/b" npx vitest run src/eval/run-latency.test.ts
 *
 * The complaint was "latency is much worse", and the instinct is to make the model think less.
 * That is the wrong lever if the turn is not slow but SILENT: at effort=high a model reasons for
 * seconds before its first tool call, and the app forwarded neither the reasoning nor anything
 * else, so the screen sat blank and the wait read as a hang.
 *
 * So the number that matters is not total time, it is TIME TO THE FIRST THING THE USER SEES:
 *
 *   ttfr  first reasoning token   — exists only now that reasoning is forwarded
 *   ttfc  first tool call         — the first change in the viewport
 *   ttft  first narration token
 *
 * `dead air` is min(ttfr, ttfc, ttft): however long the user stares at nothing. Reducing that
 * is the goal; total turn time is a separate question and is not what was being felt.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval, liveTurn } from './live'
import { flat } from './fixtures'
import type { Scene } from '../scene/types'

const MODELS = (process.env.WRIGHT_EVAL_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean)
const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '2')

describe.skipIf(!LIVE_ENABLED || MODELS.length === 0)('latency, as felt', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('measures how long the screen stays empty', async () => {
    const rows: string[] = []
    for (const model of MODELS) {
      for (let rep = 0; rep < REPEATS; rep++) {
        const r = await liveTurn(flat() as Scene, 'add a sofa and a rug to the living room', { model })
        const t = r.timing
        const dead = Math.min(...[t.ttfr, t.ttfc, t.ttft].filter((n): n is number => typeof n === 'number'))
        rows.push(
          `${model} rep${rep + 1}: dead air ${dead} ms  ` +
          `(thinking ${t.ttfr ?? '-'}, first tool ${t.ttfc ?? '-'}, first word ${t.ttft ?? '-'}) ` +
          `total ${t.total} ms, ${r.calls.length} calls`,
        )
      }
    }
    console.log('\n' + rows.join('\n') + '\n')
    expect(rows.length).toBeGreaterThan(0)
  }, 600_000)
})
