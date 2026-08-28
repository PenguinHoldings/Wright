/**
 * The live sweep. Skipped unless WRIGHT_EVAL_LIVE=1, because it spends tokens.
 *
 *   # tier 1 + 2a against the configured default model
 *   WRIGHT_EVAL_LIVE=1 npx vitest run src/eval/run-live.test.ts
 *
 *   # noise floor: same config N times, is the harness stable enough to rank anything?
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_REPEATS=3 npx vitest run src/eval/run-live.test.ts
 *
 *   # A/B two configs
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODEL_B=anthropic/claude-sonnet-5 npx vitest run src/eval/run-live.test.ts
 *
 * Requires the backend on http://localhost:8000 (override with WRIGHT_EVAL_API).
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, liveTurn, variance, canDistinguish, shape, loadCatalogForEval, type LiveTurn } from './live'
import { FIXTURES, OPEN_FIXTURES } from './fixtures'
import { runTurn, sceneIsSound } from './harness'

const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '1')
const MODEL_A = process.env.WRIGHT_EVAL_MODEL_A ?? null
const MODEL_B = process.env.WRIGHT_EVAL_MODEL_B ?? null
const pct = (x: number) => `${(x * 100).toFixed(0)}%`

describe.skipIf(!LIVE_ENABLED)('live sweep', () => {
  // The real catalog, so assetsExist and the invariants judge against production data.
  beforeAll(async () => {
    const n = await loadCatalogForEval()
    console.log(`catalog: ${n} assets`)
  }, 30_000)

  it('runs every fixture and reports tier 1 + 2a', async () => {
    const rows: string[] = []
    let passed = 0, total = 0

    for (const f of FIXTURES) {
      const t = await liveTurn(f.scene(), f.brief, { model: MODEL_A })
      const checks = f.expect(t.calls)
      const failed = checks.filter((c) => !c.pass)

      // Tier 2a: replay the model's own calls and inspect the scene they leave behind.
      const replay = runTurn(f.scene(), t.calls)
      const sound = sceneIsSound(replay)
      if (!sound.pass) failed.push(sound)

      total += checks.length + 1
      passed += checks.length + 1 - failed.length
      rows.push(
        `${failed.length === 0 ? 'PASS' : 'FAIL'}  ${f.id.padEnd(26)} ${String(t.ms).padStart(6)}ms  ${shape(t.calls) || '(no calls)'}` +
        (t.error ? `\n        error: ${t.error}` : '') +
        failed.map((c) => `\n        - ${c.message}`).join(''),
      )
    }

    console.log(`\n=== live sweep ${MODEL_A ?? '(backend default)'} ===\n${rows.join('\n')}\n` +
      `checks: ${passed}/${total} (${pct(passed / total)})\n`)
    expect(total).toBeGreaterThan(0)
  }, 600_000)

  it.skipIf(REPEATS < 2)('measures the noise floor before any ranking is believed', async () => {
    const report: string[] = []
    for (const f of OPEN_FIXTURES) {
      const turns: LiveTurn[] = []
      for (let i = 0; i < REPEATS; i++) turns.push(await liveTurn(f.scene(), f.brief, { model: MODEL_A }))
      const v = variance(turns)
      report.push(
        `${f.id.padEnd(26)} exact ${pct(v.exactShapeAgreement).padStart(4)}  set ${pct(v.toolSetAgreement).padStart(4)}` +
        `  ${v.distinctShapes.length} distinct shape(s)` +
        (v.distinctShapes.length > 1 ? `\n    ${v.distinctShapes.join('\n    ')}` : ''),
      )
    }
    console.log(`\n=== noise floor (${REPEATS} repeats/fixture) ===\n${report.join('\n')}\n` +
      `Read this FIRST: if exact agreement is low, a single-run A/B cannot rank configs.\n`)
    expect(report.length).toBeGreaterThan(0)
  }, 900_000)

  it.skipIf(!MODEL_B)('A/B two models, and refuses to call a winner without signal', async () => {
    const n = Math.max(REPEATS, 2)
    const rows: string[] = []

    for (const f of OPEN_FIXTURES) {
      const a: LiveTurn[] = []; const b: LiveTurn[] = []
      for (let i = 0; i < n; i++) a.push(await liveTurn(f.scene(), f.brief, { model: MODEL_A }))
      for (let i = 0; i < n; i++) b.push(await liveTurn(f.scene(), f.brief, { model: MODEL_B }))

      const score = (ts: LiveTurn[]) =>
        ts.reduce((s, t) => s + f.expect(t.calls).filter((c) => c.pass).length, 0) / (ts.length || 1)
      const d = canDistinguish(a, b)
      rows.push(
        `${f.id.padEnd(26)} A ${score(a).toFixed(1)}  B ${score(b).toFixed(1)}  ` +
        `within A ${pct(d.withinA)} / B ${pct(d.withinB)}  between ${pct(d.between)}  sep ${d.separation.toFixed(2)}\n    ${d.verdict}`,
      )
    }
    console.log(`\n=== A/B  A=${MODEL_A ?? 'default'}  B=${MODEL_B} (${n} runs each) ===\n${rows.join('\n')}\n`)
    expect(rows.length).toBeGreaterThan(0)
  }, 1_800_000)
})
