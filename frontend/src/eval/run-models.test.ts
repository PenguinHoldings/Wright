/**
 * Model bake-off over the FULL LOOP.
 *
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODELS="a/b,c/d" npx vitest run src/eval/run-models.test.ts
 *
 * An earlier version of this file scored models on single-round `liveTurn` calls. That was
 * measuring one edit, not a design session: no tool results fed back, no self-correction, no
 * back-references, no co-editing. Every arm now runs through `liveSession`, so what is being
 * compared is the thing the product actually is.
 *
 * Three axes, all from the same run so they cannot drift apart:
 *   quality   tier-1 assertions + tier-2a scene invariants
 *   loop      did turns CONVERGE, did the model always SAY something, and did a correction
 *             the user made by hand survive the next turn
 *   latency   per-turn median, and rounds spent (a 2-round turn costs a full extra prompt)
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval, liveTurn } from './live'
import { liveSession, type TurnOutcome } from './session'
import { FIXTURES, flat } from './fixtures'
import { runTurn, sceneIsSound } from './harness'
import { checkInvariants } from './invariants'

const MODELS = (process.env.WRIGHT_EVAL_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean)
const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '1')

const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return Math.round(s[Math.floor(s.length / 2)])
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))])
}

/**
 * Latency here is NOISY in a way the quality scores are not.
 *
 * Quality came back with zero variance -- the same model scores the same on repeat. Latency
 * did not: across two runs the default arm moved 423ms on identical fixtures, and a model
 * that looked 537ms FASTER at one repeat came out 216ms slower at three. Provider routing and
 * load move this more than the models differ.
 *
 * So a bare median invites exactly the mistake it nearly caused here: recommending a 7.5x
 * price increase off a single run. Report the spread, and refuse to call a winner when the
 * gap sits inside it.
 */
const NOISE_MS = 500

/** Multi-turn sessions exercising the co-editing loop. */
const SESSIONS: { id: string; briefs: string[] }[] = [
  { id: 'swap-loop', briefs: ['add a sofa to the living room', 'that sofa is too dark - make it lighter'] },
  { id: 'back-reference', briefs: ['add a bookshelf to the living room', 'move it a bit to the left'] },
  { id: 'furnish-then-refine', briefs: ['furnish the living room', 'the rug is too small, use a bigger one', 'add a plant in the corner'] },
  { id: 'recover-from-reject', briefs: ['put a tall wardrobe right in front of the window in the living room'] },
]

interface Score {
  passed: number; total: number
  turnMs: number[]; rounds: number[]
  converged: number; spoke: number; turns: number
  respectedEdit: number; respectedTotal: number
  errors: number; misses: string[]
}

const blank = (): Score => ({
  passed: 0, total: 0, turnMs: [], rounds: [], converged: 0, spoke: 0, turns: 0,
  respectedEdit: 0, respectedTotal: 0, errors: 0, misses: [],
})

function tally(s: Score, t: TurnOutcome, label: string) {
  s.turns += 1
  s.turnMs.push(t.ms)
  s.rounds.push(t.rounds.length)
  if (t.converged) s.converged += 1
  if (t.message.trim()) s.spoke += 1
  if (t.error) { s.errors += 1; s.misses.push(`${label}: ${t.error.slice(0, 80)}`) }
  else {
    if (!t.converged) s.misses.push(`${label}: did not converge (${t.rounds.length} rounds)`)
    if (!t.message.trim()) s.misses.push(`${label}: acted in silence`)
  }
}

describe.skipIf(!LIVE_ENABLED || MODELS.length === 0)('model bake-off (full loop)', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('scores every model on single edits AND full sessions', async () => {
    const table: string[] = []
    const detail: string[] = []

    for (const label of ['(default)', ...MODELS]) {
      const model = label === '(default)' ? null : label
      const s = blank()

      for (let rep = 0; rep < REPEATS; rep++) {
        // --- single-edit fixtures: does it pick the right tool with the right arguments ---
        for (const f of FIXTURES) {
          try {
            const t = await liveTurn(f.scene(), f.brief, { model })
            if (t.error) { s.errors += 1; s.misses.push(`${f.id}: ${t.error.slice(0, 80)}`) }
            const checks = [...f.expect(t.calls), sceneIsSound(runTurn(f.scene(), t.calls))]
            s.total += checks.length
            s.passed += checks.filter((c) => c.pass).length
            for (const c of checks) if (!c.pass) s.misses.push(`${f.id}: ${c.message.slice(0, 80)}`)
            s.turnMs.push(t.timing.total)
            s.rounds.push(1)
          } catch (e) {
            s.errors += 1; s.misses.push(`${f.id}: ${String(e).slice(0, 80)}`)
          }
        }

        // --- full sessions: the loop, with scene carried forward across turns ---
        for (const sess of SESSIONS) {
          try {
            const out = await liveSession(flat(), sess.briefs, { model })
            out.turns.forEach((t, i) => tally(s, t, `${sess.id}#${i + 1}`))
            const v = checkInvariants(out.scene)
            s.total += 1
            if (v.length === 0) s.passed += 1
            else s.misses.push(`${sess.id}: ${v[0].detail.slice(0, 80)}`)
          } catch (e) {
            s.errors += 1; s.misses.push(`${sess.id}: ${String(e).slice(0, 80)}`)
          }
        }

        // --- co-editing: does a correction the user made by hand survive the next turn ---
        try {
          const seed = await liveSession(flat(), ['add a sofa to the living room'], { model })
          const sofa = seed.scene.items.find((i) => i.assetKey.startsWith('sofa.'))
          if (sofa) {
            const at: [number, number] = [1.4, 1.6]
            const after = await liveSession(seed.scene, ['now add a floor lamp in the corner'], {
              model,
              userEditsBefore: { 0: [{ name: 'move_object', arguments: { item_ref: sofa.id, at: { position: at, rotation: sofa.rotation } } }] },
            })
            // Measure drift from where the engine SETTLED the drag, not from the requested
            // coordinates. move_object clamps to a legal spot, so a drag into an occupied
            // corner lands nearby by design -- comparing against the request reported drift
            // the model never caused, and wrongly failed several models on it.
            const before = after.userEditScenes[0]
            const wasAt = before?.items.find((x) => x.id === sofa.id)?.position
            const it = after.scene.items.find((x) => x.id === sofa.id)
            s.respectedTotal += 1
            const moved = it && wasAt ? Math.hypot(it.position[0] - wasAt[0], it.position[1] - wasAt[1]) : Infinity
            if (moved < 0.05) s.respectedEdit += 1
            else s.misses.push(`co-edit: sofa moved ${moved.toFixed(2)}m from where the user left it`)
            after.turns.forEach((t, i) => tally(s, t, `co-edit#${i + 1}`))
          }
        } catch (e) {
          s.errors += 1; s.misses.push(`co-edit: ${String(e).slice(0, 80)}`)
        }
      }

      const pct = s.total ? Math.round((100 * s.passed) / s.total) : 0
      const conv = s.turns ? Math.round((100 * s.converged) / s.turns) : 0
      const spoke = s.turns ? Math.round((100 * s.spoke) / s.turns) : 0
      const resp = s.respectedTotal ? `${s.respectedEdit}/${s.respectedTotal}` : '-'
      table.push(
        `${label.padEnd(36)}${String(pct).padStart(4)}% (${String(s.passed).padStart(3)}/${String(s.total).padEnd(3)})  ` +
        `conv ${String(conv).padStart(3)}%  spoke ${String(spoke).padStart(3)}%  ` +
        `rounds ${mean(s.rounds).toFixed(2)}  turn ${String(median(s.turnMs)).padStart(5)}ms ` +
        `[p10 ${String(quantile(s.turnMs, 0.1)).padStart(4)} p90 ${String(quantile(s.turnMs, 0.9)).padStart(5)}]  ` +
        `co-edit ${resp}  ${s.errors ? `${s.errors} err` : ''}`,
      )
      if (s.misses.length) {
        const uniq = [...new Set(s.misses)].slice(0, 8)
        detail.push(`\n  ${label}:\n${uniq.map((m) => `    - ${m}`).join('\n')}`)
      }
      console.log(table[table.length - 1])  // stream results as each arm finishes
    }

    console.log(
      `\n=== full-loop bake-off (${FIXTURES.length} edits + ${SESSIONS.length} sessions + co-edit, x${REPEATS}) ===\n` +
      `NOTE: turn-time drifts ~${NOISE_MS}ms run to run on identical fixtures. A gap smaller than\n` +
      `that is NO DIFFERENCE; quality, conv and co-edit are the stable columns.\n` +
      `${'model'.padEnd(36)}score        conv       spoke      rounds  turn      co-edit\n` +
      table.join('\n') + (detail.length ? `\n\nmisses:${detail.join('')}` : '') + '\n',
    )
    expect(table.length).toBeGreaterThan(0)
  }, 7_200_000)
})
