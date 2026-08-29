/**
 * Model bake-off: quality AND latency on the same fixtures, in one table.
 *
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODELS="a/b,c/d" npx vitest run src/eval/run-models.test.ts
 *
 * Picking a model on price alone, or on vibes, is how you end up with a fast agent that
 * places the wrong sofa or a correct one that takes six seconds. Both numbers come from the
 * same run so they cannot drift apart.
 *
 * ttfc (time to first tool call) is reported separately from the total because ChatPanel
 * dispatches inside onToolCall: ttfc is when the user SEES the edit, and the rest is
 * narration they read while already looking at it.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval, liveTurn } from './live'
import { FIXTURES } from './fixtures'
import { runTurn, sceneIsSound } from './harness'

const MODELS = (process.env.WRIGHT_EVAL_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean)
const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '1')

const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

describe.skipIf(!LIVE_ENABLED || MODELS.length === 0)('model bake-off', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('scores every model on the same fixtures', async () => {
    const table: string[] = []
    const detail: string[] = []

    for (const model of ['(default)', ...MODELS]) {
      const id = model === '(default)' ? null : model
      let passed = 0, total = 0, errors = 0
      const ttfc: number[] = []
      const totals: number[] = []
      const misses: string[] = []

      for (const f of FIXTURES) {
        for (let r = 0; r < REPEATS; r++) {
          let t
          try {
            t = await liveTurn(f.scene(), f.brief, { model: id })
          } catch (e) {
            errors += 1
            misses.push(`${f.id}: ${String(e).slice(0, 90)}`)
            continue
          }
          if (t.error) { errors += 1; misses.push(`${f.id}: ${t.error.slice(0, 90)}`) }

          const checks = f.expect(t.calls)
          const sound = sceneIsSound(runTurn(f.scene(), t.calls))
          const all = [...checks, sound]
          total += all.length
          passed += all.filter((c) => c.pass).length
          for (const c of all) if (!c.pass) misses.push(`${f.id}: ${c.message.slice(0, 90)}`)

          if (t.timing.ttfc != null) ttfc.push(t.timing.ttfc)
          totals.push(t.timing.total)
        }
      }

      const pct = total ? Math.round((100 * passed) / total) : 0
      table.push(
        `${model.padEnd(34)} ${String(pct).padStart(3)}%  (${String(passed).padStart(3)}/${String(total).padEnd(3)})  ` +
        `ttfc ${String(median(ttfc)).padStart(5)}ms  total ${String(median(totals)).padStart(5)}ms  ` +
        `${errors ? `${errors} error(s)` : ''}`,
      )
      if (misses.length) detail.push(`\n  ${model}:\n${misses.map((m) => `    - ${m}`).join('\n')}`)
    }

    console.log(
      `\n=== model bake-off (${FIXTURES.length} fixtures x ${REPEATS}) ===\n` +
      `${'model'.padEnd(34)} score            ttfc (user sees edit)  total\n` +
      table.join('\n') +
      (detail.length ? `\n\nmisses:${detail.join('')}` : '\n\nno misses') + '\n',
    )
    expect(table.length).toBeGreaterThan(0)
  }, 3_600_000)
})
