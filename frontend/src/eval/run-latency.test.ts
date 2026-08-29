/**
 * Latency profile of the co-editing loop.
 *
 *   WRIGHT_EVAL_LIVE=1 npx vitest run src/eval/run-latency.test.ts
 *
 * The number that matters is NOT the turn total. ChatPanel dispatches inside onToolCall, so
 * the viewport changes the moment the first tool call streams in — everything after that is
 * narration the user reads while already looking at the result. So we profile:
 *
 *   ttfb  the model's think time before it emits anything
 *   ttfc  time to first tool call  ->  WHEN THE USER SEES THEIR EDIT
 *   total per round, and how many rounds a turn actually spends
 *
 * A turn that takes 6s but shows the edit at 2s feels fast. A turn that takes 3s but shows
 * nothing until 3s feels slow. Optimising the total without knowing the split is guesswork.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { liveSession, timeToFirstEdit } from './session'
import { flat } from './fixtures'

const MODEL = process.env.WRIGHT_EVAL_MODEL_A ?? null
const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '2')
const ms = (n: number | null) => (n == null ? '   -' : String(Math.round(n)).padStart(5))

const BRIEFS = [
  'add a sofa to the living room',
  'that sofa is too dark - make it lighter',
  'paint the back wall a warm off-white',
  'add a floor lamp in the corner',
]

describe.skipIf(!LIVE_ENABLED)('latency profile', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('profiles a four-turn editing session', async () => {
    const firstEdit: number[] = []
    const totals: number[] = []
    const rows: string[] = []

    for (let rep = 0; rep < REPEATS; rep++) {
      const s = await liveSession(flat(), BRIEFS, { model: MODEL })
      s.turns.forEach((t, i) => {
        const fe = timeToFirstEdit(t)
        if (fe != null) firstEdit.push(fe)
        totals.push(t.ms)
        rows.push(
          `rep${rep + 1} turn${i + 1}  ${t.rounds.length}r  total ${ms(t.ms)}ms  firstEdit ${ms(fe)}ms  ` +
          t.rounds.map((r, ri) =>
            `[r${ri + 1} ttfb ${ms(r.timing.ttfb)} ttfc ${ms(r.timing.ttfc)} ttft ${ms(r.timing.ttft)} tot ${ms(r.timing.total)}]`).join(' '),
        )
      })
    }

    const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0)
    const p = (xs: number[], q: number) => (xs.length ? Math.round([...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]) : 0)

    console.log(
      `\n=== latency profile (${MODEL ?? 'backend default'}, ${REPEATS} reps) ===\n` +
      rows.join('\n') +
      `\n\n  time to first edit (what the user feels): avg ${avg(firstEdit)}ms  p50 ${p(firstEdit, 0.5)}ms  p90 ${p(firstEdit, 0.9)}ms` +
      `\n  turn total (incl. closing narration):     avg ${avg(totals)}ms  p50 ${p(totals, 0.5)}ms  p90 ${p(totals, 0.9)}ms` +
      `\n  narration tax (total - firstEdit):        avg ${avg(totals) - avg(firstEdit)}ms\n`,
    )
    expect(firstEdit.length).toBeGreaterThan(0)
  }, 1_800_000)
})
