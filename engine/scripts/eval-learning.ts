/**
 * Offline evaluation of taste learning with synthetic buyers (docs/archive/taste-design.md §9).
 *
 * Each buyer is a hidden target profile (the nine seeds, plus blends and jittered variants).
 * They start from the seeds they'd tap (the two nearest), answer up to 10 pairs honestly, then:
 *  - prediction: on held-out pairs (random axes, not asked), does the learned profile predict
 *    which version the buyer prefers? Gate ≥ 75%.
 *  - gain: does the compiled reception match the hidden taste better than the seed start?
 *
 * Run: npx tsx scripts/eval-learning.ts
 */
import { PLANS } from '../src'
import { answer, confident, nextPair, roomAffinity, SEEDS, seedProfile, type Choice, type Pair } from '../src/taste/learn'
import { profileSimilarity, type Profile } from '../src/taste/profile'
import { tasteDesign } from '../src/taste/design'

const plan = PLANS[0]!.id

let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

function jitter(p: Profile, amount: number): Profile {
  const scales = Object.fromEntries(Object.entries(p.scales).map(([d, [mu, s]]) => [d, [Math.max(-1, Math.min(1, mu + (rand() * 2 - 1) * amount)), s]]))
  return { ...p, scales }
}

function buyers(): Profile[] {
  const out: Profile[] = []
  for (const s of SEEDS) out.push(s.profile, jitter(s.profile, 0.35))
  return out
}

const honest = (target: Profile, pair: Pair): Choice => {
  const a = roomAffinity(target, pair.a, pair.roomId)
  const b = roomAffinity(target, pair.b, pair.roomId)
  return Math.abs(a - b) < 0.2 ? 'both' : a > b ? 'a' : 'b'
}

export function evaluate(): { prediction: number; gain: number; rounds: number } {
  seed = 7 // every evaluation sees the same buyers and probes
  let correct = 0
  let total = 0
  let gains = 0
  let rounds = 0
  const all = buyers()
  for (const target of all) {
    const nearest = [...SEEDS].sort((x, y) => profileSimilarity(target, y.profile) - profileSimilarity(target, x.profile)).slice(0, 2).map((s) => s.id)
    const start = seedProfile(nearest)
    let p = start
    const asked: string[] = []
    let n = 0
    while (!confident(p, n)) {
      const pair = nextPair(p, plan, n < 8 ? 'reception' : 'master', n + 1, asked)
      if (!pair) break
      asked.push(...pair.axes.map((x) => (x.kind === 'scale' ? x.dim : `${x.dim}:${x.a}/${x.b}`)))
      p = answer(p, pair, honest(target, pair))
      n++
    }
    rounds += n
    // Held-out pairs: from the target's own point of view, generated around a neutral start.
    for (let k = 0; k < 4; k++) {
      const probe = nextPair(jitter(seedProfile([SEEDS[Math.floor(rand() * SEEDS.length)]!.id]), 0.3), plan, 'reception', 100 + k)
      if (!probe) continue
      const truth = honest(target, probe)
      if (truth === 'both' || truth === 'neither') continue
      const guess = roomAffinity(p, probe.a, 'reception') > roomAffinity(p, probe.b, 'reception') ? 'a' : 'b'
      total++
      if (guess === truth) correct++
    }
    const before = roomAffinity(target, tasteDesign(plan, start), 'reception')
    const after = roomAffinity(target, tasteDesign(plan, p), 'reception')
    if (after >= before) gains++
  }
  return { prediction: correct / Math.max(1, total), gain: gains / all.length, rounds: rounds / all.length }
}

if (process.argv[1]?.endsWith('eval-learning.ts')) {
  const t0 = performance.now()
  console.log(JSON.stringify(evaluate()), `${((performance.now() - t0) / 1000).toFixed(1)}s`)
}
