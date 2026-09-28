/**
 * One learning model for every way someone shows their taste. Each piece of evidence is kept, in
 * order, on the profile; the profile's numbers are always re-fitted from it, so a profile can be
 * replayed, audited and explained ("you said…", "you loved the arches in…").
 *
 * The model: a person's liking for a room (or piece, or detail) is a logistic function of its
 * features on the taste vocabulary — P(keep) = σ(θ·x + b). Evidence enters three ways:
 *  - `said` (the designer interview): a prior on θ — "I hate grey" pulls θ[neutral:grey] down,
 *    firmly or softly by how strongly it was said;
 *  - `swipe` (the deck): keep / pass / love on a photographed room, plus the elements in it they
 *    tapped as loved or not for them — logistic observations;
 *  - `pair` (two versions of their own room): Bradley–Terry on the difference, the strongest
 *    evidence because it is their home.
 * Fitting is MAP by Newton's method over ~60 features — well under a millisecond in a browser.
 * The posterior spread per dimension is what the profile calls "how sure Wright is".
 */
import { z } from 'zod'
import { DECK, DeckCard, deckCard, parseToken, Token } from './deck'
import { MULTIS, SCALES, SETS, type MultiDim, type Scale, type SetDim } from './vocabulary'

export const Evidence = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('said'), token: Token, sign: z.union([z.literal(1), z.literal(-1)]), strength: z.number().min(0).max(1), quote: z.string().max(200) }),
  z.object({
    kind: z.literal('swipe'), card: z.string(), verdict: z.enum(['keep', 'pass', 'love']),
    /** Element indexes (DeckCard.elements) tapped as loved / not for me. */
    loved: z.array(z.number().int().min(0)).optional(), disliked: z.array(z.number().int().min(0)).optional(),
  }),
  z.object({ kind: z.literal('pair'), round: z.number(), room: z.string(), axes: z.array(z.string()), choice: z.enum(['a', 'b', 'both', 'neither']) }),
])
export type Evidence = z.infer<typeof Evidence>

// ─── Features ──────────────────────────────────────────────────────────────

const SCALE_KEYS = Object.keys(SCALES) as Scale[]
const SET_KEYS = Object.entries(SETS).flatMap(([d, vs]) => vs.map((v) => `${d}:${v}`))
const MULTI_KEYS = Object.entries(MULTIS).flatMap(([d, vs]) => vs.map((v) => `${d}:${v}`))
/** Feature order: scales, set values, textiles, then the swipe bias (how picky someone is). */
export const FEATURES: readonly string[] = [...SCALE_KEYS, ...SET_KEYS, ...MULTI_KEYS, 'bias']
const IDX = new Map(FEATURES.map((f, i) => [f, i]))
const N = FEATURES.length
const BIAS = N - 1

type Vec = Float64Array
const vec = () => new Float64Array(N)

/** A room photograph's features. */
export function cardFeatures(c: DeckCard): Vec {
  const x = vec()
  for (const d of SCALE_KEYS) x[IDX.get(d)!] = c.scales[d] ?? 0
  for (const [d, v] of Object.entries(c.sets)) if (v && IDX.has(`${d}:${v}`)) x[IDX.get(`${d}:${v}`)!] = 1
  for (const t of c.textiles) if (IDX.has(`textiles:${t}`)) x[IDX.get(`textiles:${t}`)!] = 1
  x[BIAS] = 1
  return x
}

/** One element's features ("curved bouclé armchairs" → line:+, textiles:boucle). */
export function tokenFeatures(tokens: string[], bias = true): Vec {
  const x = vec()
  for (const t of tokens) {
    const p = parseToken(t)
    if (!p) continue
    if (p.kind === 'scale') x[IDX.get(p.dim)!] = p.sign
    else x[IDX.get(`${p.dim}:${p.value}`)!] = 1
  }
  if (bias) x[BIAS] = 1
  return x
}

/** Where a pair's A and B differ (learn.ts sides: the first axis puts A on the + side). */
function pairFeatures(e: Extract<Evidence, { kind: 'pair' }>): Vec {
  const x = vec()
  e.axes.forEach((key, k) => {
    const sideA = k === 0 ? 1 : e.round % 2 ? 1 : -1
    const [dim, ab] = key.split(':') as [string, string | undefined]
    if (!ab) { if (IDX.has(dim)) x[IDX.get(dim)!] = sideA * 1.6; return }
    const [a, b] = ab.split('/') as [string, string]
    if (IDX.has(`${dim}:${a}`)) x[IDX.get(`${dim}:${a}`)!] = sideA
    if (IDX.has(`${dim}:${b}`)) x[IDX.get(`${dim}:${b}`)!] = -sideA
  })
  return x
}

// ─── Fitting ───────────────────────────────────────────────────────────────

/** Model settings, tuned with engine/scripts/taste-sim.ts. */
export const MODEL = {
  /** How far a firm statement moves the prior (logit units), and how sure it makes it. */
  said: 1.6, saidPrecision: 2.5,
  /** Observation weights. */
  keep: 1, pass: 0.7, love: 1.6, element: 0.8, pair: 1.5,
  /** θ → profile mean: tanh(θ / k). */
  meanScale: 1.3,
}

/** Everyone starts slightly toward light and warm (the market), otherwise open. */
const PRIOR_MEAN: Record<string, number> = { lightness: 0.5, temperature: 0.4, bias: -0.2 }

interface Obs { x: Vec; y: number; w: number }

export interface Fit { theta: Vec; cov: Float64Array[]; informed: Set<number> }

function observations(evidence: Evidence[]): { obs: Obs[]; m: Vec; tau: Vec; informed: Set<number> } {
  const m = vec()
  const tau = vec().fill(1)
  const informed = new Set<number>()
  for (const [k, v] of Object.entries(PRIOR_MEAN)) m[IDX.get(k)!] = v
  const obs: Obs[] = []
  const touch = (x: Vec) => x.forEach((v, i) => { if (v && i !== BIAS) informed.add(i) })
  for (const e of evidence) {
    if (e.kind === 'said') {
      const p = parseToken(e.token)
      if (!p) continue
      const i = p.kind === 'scale' ? IDX.get(p.dim)! : IDX.get(`${p.dim}:${p.value}`)!
      const target = (p.kind === 'scale' ? p.sign : 1) * e.sign * MODEL.said * e.strength
      const t = MODEL.saidPrecision * e.strength
      // Precision-weighted: two statements about one thing combine; the first "1" is the base prior.
      m[i] = (m[i]! * tau[i]! + target * t) / (tau[i]! + t)
      tau[i] = tau[i]! + t
      informed.add(i)
    } else if (e.kind === 'swipe') {
      const c = deckCard(e.card)
      if (!c) continue
      const x = cardFeatures(c)
      obs.push({ x, y: e.verdict === 'pass' ? 0 : 1, w: MODEL[e.verdict] })
      touch(x)
      for (const [list, y] of [[e.loved, 1], [e.disliked, 0]] as const) {
        for (const k of list ?? []) {
          const el = c.elements[k]
          if (!el) continue
          const xe = tokenFeatures(el.tokens)
          obs.push({ x: xe, y, w: MODEL.element })
          touch(xe)
        }
      }
    } else if (e.choice === 'a' || e.choice === 'b') {
      const x = pairFeatures(e)
      obs.push({ x, y: e.choice === 'a' ? 1 : 0, w: MODEL.pair })
      touch(x)
    }
  }
  return { obs, m, tau, informed }
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z))
const dot = (a: Vec, b: Vec) => { let s = 0; for (let i = 0; i < N; i++) s += a[i]! * b[i]!; return s }

/** Invert a symmetric positive-definite matrix (Gauss–Jordan; N is ~60). */
function invert(A: Float64Array[]): Float64Array[] {
  const n = A.length
  const M = A.map((r, i) => { const row = new Float64Array(2 * n); row.set(r); row[n + i] = 1; return row })
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r
    ;[M[c], M[p]] = [M[p]!, M[c]!]
    const piv = M[c]![c]!
    for (let k = 0; k < 2 * n; k++) M[c]![k]! /= piv
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = M[r]![c]!
      if (f) for (let k = 0; k < 2 * n; k++) M[r]![k]! -= f * M[c]![k]!
    }
  }
  return M.map((row) => row.slice(n))
}

/** The MAP fit of θ and its posterior covariance. */
export function fit(evidence: Evidence[]): Fit {
  const { obs, m, tau, informed } = observations(evidence)
  const theta = Float64Array.from(m)
  let cov: Float64Array[] = []
  for (let iter = 0; iter < 12; iter++) {
    const g = vec()
    const H = Array.from({ length: N }, () => vec())
    for (let i = 0; i < N; i++) { g[i] = tau[i]! * (theta[i]! - m[i]!); H[i]![i] = tau[i]! }
    for (const { x, y, w } of obs) {
      const p = sigmoid(dot(theta, x))
      const r = w * (p - y)
      const s = w * p * (1 - p)
      for (let i = 0; i < N; i++) {
        if (!x[i]) continue
        g[i]! += r * x[i]!
        for (let j = 0; j < N; j++) if (x[j]) H[i]![j]! += s * x[i]! * x[j]!
      }
    }
    cov = invert(H)
    let step = 0
    for (let i = 0; i < N; i++) {
      let d = 0
      for (let j = 0; j < N; j++) d += cov[i]![j]! * g[j]!
      theta[i]! -= d
      step = Math.max(step, Math.abs(d))
    }
    if (step < 1e-4) break
  }
  return { theta, cov, informed }
}

/** How likely they are to keep a card, and how unsure that guess is (for picking the next one). */
export function predict(f: Fit, c: DeckCard): { p: number; v: number } {
  const x = cardFeatures(c)
  let v = 0
  for (let i = 0; i < N; i++) { if (!x[i]) continue; for (let j = 0; j < N; j++) if (x[j]) v += x[i]! * f.cov[i]![j]! * x[j]! }
  return { p: sigmoid(dot(f.theta, x)), v }
}

// ─── Fit → profile numbers ─────────────────────────────────────────────────

export interface Learned {
  scales: Partial<Record<Scale, [number, number]>>
  sets: Partial<Record<SetDim, Record<string, number>>>
  multi: Partial<Record<MultiDim, Record<string, number>>>
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** The profile's numbers from a fit: means tanh(θ/k), spread the posterior sd. Only informed values. */
export function learned(f: Fit): Learned {
  const out: Learned = { scales: {}, sets: {}, multi: {} }
  for (const d of SCALE_KEYS) {
    const i = IDX.get(d)!
    const sd = Math.sqrt(Math.max(0, f.cov[i]![i]!))
    if (!f.informed.has(i) && !(d in PRIOR_MEAN)) continue
    out.scales[d] = [r2(Math.tanh(f.theta[i]! / MODEL.meanScale)), r2(Math.min(1, Math.max(0.08, sd)))]
  }
  for (const [kind, keys] of [['sets', SET_KEYS], ['multi', MULTI_KEYS]] as const) {
    for (const key of keys) {
      const i = IDX.get(key)!
      if (!f.informed.has(i)) continue
      const [d, v] = key.split(':') as [string, string]
      const bucket = ((out[kind] as Record<string, Record<string, number>>)[d] ??= {})
      bucket[v] = r2(Math.tanh(f.theta[i]! / MODEL.meanScale))
    }
  }
  return out
}

// ─── Choosing the next card ────────────────────────────────────────────────

/** Deck length: at least MIN cards, at most MAX, stopping early once little is left to learn. */
export const DECK_RUN = { min: 12, max: 24, enough: 0.2 }

/**
 * The next most informative card: where the model is least sure whether they'd keep it, weighted
 * by how much that answer would teach (σ′(m)·xᵀΣx). Room types vary so it never feels repetitive.
 */
export function nextCard(evidence: Evidence[], deck: readonly DeckCard[] = DECK): DeckCard | null {
  const shown = evidence.filter((e): e is Extract<Evidence, { kind: 'swipe' }> => e.kind === 'swipe').map((e) => e.card)
  const pool = deck.filter((c) => !shown.includes(c.id))
  if (!pool.length || shown.length >= DECK_RUN.max) return null
  const f = fit(evidence)
  const last = shown.slice(-2).map((id) => deck.find((c) => c.id === id)?.room)
  const scored = pool.map((c) => {
    const { p, v } = predict(f, c)
    let s = p * (1 - p) * v
    if (last.includes(c.room)) s *= 0.6
    // Open warmly: the first few are whole rooms they will probably like (what they said is the
    // prior) — not bathrooms or close-ups — then explore.
    if (shown.length < 3) s *= (0.3 + p) ** 2 * (c.room === 'bath' || c.room === 'detail' ? 0.3 : 1)
    return { c, s }
  }).sort((a, b) => b.s - a.s || a.c.id.localeCompare(b.c.id))
  const best = scored[0]!
  if (shown.length >= DECK_RUN.min && best.s < DECK_RUN.enough) return null
  return best.c
}

export const swipes = (evidence: Evidence[]) => evidence.filter((e) => e.kind === 'swipe').length
