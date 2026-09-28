/**
 * Synthetic buyers for the swipe deck (free maths, no model calls). Each buyer has a hidden θ on
 * the vocabulary and keeps a card with probability σ(θ·x + b). We run the deck and measure:
 *  - held-out prediction: on cards they never saw, does the fitted model predict keep/pass?
 *  - trait recovery: correlation between fitted and hidden θ on the scales.
 * Compares adaptive card choice with a random order, at several deck lengths.
 *
 *   npx tsx engine/scripts/taste-sim.ts
 */
import { DECK, type DeckCard } from '../src/taste/deck'
import { cardFeatures, DECK_RUN, fit, FEATURES, nextCard, predict, type Evidence } from '../src/taste/evidence'

let seed = 7
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand())
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z))

const NS = 13
function buyer(): Float64Array {
  const t = new Float64Array(FEATURES.length)
  // Strong feelings on a few scales, milder on the rest; a few loved and hated set values.
  for (let i = 0; i < NS; i++) t[i] = gauss() * (rand() < 0.4 ? 2.2 : 0.7)
  for (let i = NS; i < FEATURES.length - 1; i++) t[i] = rand() < 0.2 ? gauss() * 1.8 : gauss() * 0.3
  t[FEATURES.length - 1] = -0.3
  return t
}
const util = (t: Float64Array, c: DeckCard) => { const x = cardFeatures(c); let s = 0; for (let i = 0; i < x.length; i++) s += t[i]! * x[i]!; return s }

/** What a buyer might say in the interview: their 3 strongest feelings, as signals. */
function interview(t: Float64Array): Evidence[] {
  return Array.from(t.slice(0, -1)).map((v, i) => ({ v, i })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 3).map(({ v, i }) => {
    const f = FEATURES[i]!
    const token = f.includes(':') ? f : `${f}:${v > 0 ? '+' : '-'}`
    return { kind: 'said' as const, token, sign: (f.includes(':') ? Math.sign(v) : 1) as 1 | -1, strength: 0.7, quote: '' }
  })
}

function run(t: Float64Array, n: number, adaptive: boolean, said = false) {
  const ev: Evidence[] = said ? interview(t) : []
  const order = [...DECK].sort(() => rand() - 0.5)
  for (let k = 0; k < n; k++) {
    const c = adaptive ? nextCardForced(ev) : order[k]!
    if (!c) break
    const keep = rand() < sigmoid(util(t, c))
    ev.push({ kind: 'swipe', card: c.id, verdict: keep ? 'keep' : 'pass' })
  }
  const f = fit(ev)
  const seen = new Set(ev.filter((e) => e.kind === 'swipe').map((e) => e.card))
  const held = DECK.filter((c) => !seen.has(c.id))
  // Held-out: rank agreement — of pairs of unseen cards, does the model order them like the buyer?
  let agree = 0, total = 0
  for (let i = 0; i < held.length; i++) for (let j = i + 1; j < held.length; j++) {
    const du = util(t, held[i]!) - util(t, held[j]!)
    if (Math.abs(du) < 0.5) continue
    const dp = predict(f, held[i]!).p - predict(f, held[j]!).p
    total++
    if (Math.sign(du) === Math.sign(dp)) agree++
  }
  const a = Array.from(t.slice(0, NS)), b = Array.from(f.theta.slice(0, NS))
  return { rank: total ? agree / total : 0.5, corr: corr(a, b) }
}

/** nextCard, ignoring the early stop (we want exactly n cards). */
function nextCardForced(ev: Evidence[]) {
  const saved = { ...DECK_RUN }
  Object.assign(DECK_RUN, { min: 999, max: 999 })
  try { return nextCard(ev) } finally { Object.assign(DECK_RUN, saved) }
}

function corr(a: number[], b: number[]) {
  const ma = a.reduce((s, x) => s + x, 0) / a.length, mb = b.reduce((s, x) => s + x, 0) / b.length
  let n = 0, da = 0, db = 0
  for (let i = 0; i < a.length; i++) { n += (a[i]! - ma) * (b[i]! - mb); da += (a[i]! - ma) ** 2; db += (b[i]! - mb) ** 2 }
  return n / Math.sqrt(da * db || 1)
}

const buyers = Array.from({ length: 60 }, buyer)
console.log(`deck ${DECK.length} cards, ${buyers.length} synthetic buyers`)
for (const n of [8, 12, 16, 20, 24]) {
  for (const [adaptive, said] of [[false, false], [true, false], [true, true]] as const) {
    const rs = buyers.map((t) => run(t, n, adaptive, said))
    const avg = (k: 'rank' | 'corr') => (rs.reduce((s, r) => s + r[k], 0) / rs.length).toFixed(3)
    console.log(`${String(n).padStart(2)} cards ${adaptive ? (said ? 'interview+adaptive' : 'adaptive          ') : 'random            '}  held-out ranking ${avg('rank')}  trait corr ${avg('corr')}`)
  }
}
