/**
 * The LIVE half of the harness: run a fixture against a real model and collect its tool
 * calls, so tier-1/2a assertions can be applied to actual output rather than a replay.
 *
 * Two rules make this trustworthy as a comparison instrument:
 *
 *   1. Everything except the variable under test is held CONSTANT. The payload is built
 *      explicitly here rather than scraped off the live app's stores, so a run cannot be
 *      quietly influenced by whatever references, decisions or budget happen to be set.
 *      The two derivations that matter — the scene summary and the waypoint registry — are
 *      the real production ones, because those are what the model actually reads.
 *   2. Nothing runs by default. The suite is free and offline unless WRIGHT_EVAL_LIVE=1.
 *
 * Talks straight to the backend (default http://localhost:8000), bypassing the Vite proxy.
 */
import type { ToolCall } from '../resolver/client'
import type { Scene } from '../scene/types'
import { sceneSummary } from '../scene/serialize'
import { buildWaypoints } from '../scene/waypoints'
import { _setCatalogForTest, type Asset } from '../scene/asset-catalog'

export const LIVE_ENABLED = process.env.WRIGHT_EVAL_LIVE === '1'
const BASE = process.env.WRIGHT_EVAL_API ?? 'http://localhost:8000'

export interface LiveOptions {
  /** OpenRouter model id. Omit to use the backend's configured default. */
  model?: string | null
  profileId?: string
  /** Milliseconds before the run is abandoned. */
  timeoutMs?: number
}

export interface LiveTurn {
  calls: ToolCall[]
  message: string
  error: string | null
  ms: number
}

export interface StreamTiming {
  /** ms to the first SSE event of any kind — the model's think time before it says anything. */
  ttfb: number | null
  /** ms to the first tool_call event. THIS is when the viewport updates, so it is the
   *  latency the user actually feels in a co-editing loop. */
  ttfc: number | null
  /** ms to the first narration token. */
  ttft: number | null
  /** ms to stream close. */
  total: number
}

export interface StreamResult {
  calls: ToolCall[]
  message: string
  error: string | null
  timing: StreamTiming
}

/**
 * ONE round against the resolver, with an arbitrary conversation. This is the primitive the
 * agentic runner in session.ts loops over; liveTurn below is the single-round convenience
 * the simple fixtures use.
 */
export async function streamOnce(
  messages: unknown[],
  scene: Scene,
  opts: LiveOptions & { recentEdits?: unknown[] } = {},
): Promise<StreamResult> {
  const t0 = Date.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 120_000)
  try {
    const res = await fetch(`${BASE}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        messages,
        profile_id: opts.profileId ?? 'japandi',
        model: opts.model ?? null,
        scene: sceneSummary(scene),
        waypoints: buildWaypoints(scene),
        // Held constant except recent_edits, which the co-editing fixtures depend on.
        recent_edits: opts.recentEdits ?? [],
        selection_item_ids: [], can_undo: false, can_redo: false,
        reference_matches: [], confirmed_decisions: [], attached_ref_urls: [],
        bill_egp: null, budget_egp: null,
      }),
    })
    if (!res.ok) throw new Error(`chat/stream ${res.status}: ${await res.text()}`)
    const calls: ToolCall[] = []
    let message = ''
    let error: string | null = null
    let ttfb: number | null = null, ttfc: number | null = null, ttft: number | null = null
    for await (const evt of sseEvents(res)) {
      ttfb ??= Date.now() - t0
      if (evt.type === 'tool_call') {
        ttfc ??= Date.now() - t0
        calls.push({ name: String(evt.name), arguments: (evt.arguments ?? {}) as Record<string, unknown> })
      } else if (evt.type === 'message_delta') { ttft ??= Date.now() - t0; message += String(evt.text ?? '') }
      else if (evt.type === 'message') { ttft ??= Date.now() - t0; message = String(evt.text ?? '') }
      else if (evt.type === 'error') error = String(evt.detail ?? 'unknown error')
    }
    return { calls, message, error, timing: { ttfb, ttfc, ttft, total: Date.now() - t0 } }
  } finally {
    clearTimeout(timer)
  }
}

/** One user turn against the live resolver. Returns everything the assertions need. */
export async function liveTurn(scene: Scene, brief: string, opts: LiveOptions = {}): Promise<LiveTurn> {
  const started = Date.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 120_000)

  try {
    const res = await fetch(`${BASE}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        messages: [{ role: 'user', content: brief }],
        profile_id: opts.profileId ?? 'japandi',
        model: opts.model ?? null,
        scene: sceneSummary(scene),
        waypoints: buildWaypoints(scene),
        // Held constant and empty on purpose -- see rule 1 above.
        recent_edits: [], selection_item_ids: [],
        can_undo: false, can_redo: false,
        reference_matches: [], confirmed_decisions: [], attached_ref_urls: [],
        bill_egp: null, budget_egp: null,
      }),
    })
    if (!res.ok) throw new Error(`chat/stream ${res.status}: ${await res.text()}`)

    const calls: ToolCall[] = []
    let message = ''
    let error: string | null = null

    for await (const evt of sseEvents(res)) {
      if (evt.type === 'tool_call') calls.push({ name: String(evt.name), arguments: (evt.arguments ?? {}) as Record<string, unknown> })
      else if (evt.type === 'message_delta') message += String(evt.text ?? '')
      else if (evt.type === 'message') message = String(evt.text ?? '')
      else if (evt.type === 'error') error = String(evt.detail ?? 'unknown error')
    }
    return { calls, message, error, ms: Date.now() - started }
  } finally {
    clearTimeout(timer)
  }
}

/** Parse an SSE body into decoded `data:` payloads. */
async function* sseEvents(res: Response): AsyncGenerator<Record<string, unknown>> {
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const parts = buf.split('\n\n')
    buf = parts.pop() ?? ''
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data:'))
      if (!line) continue
      const raw = line.slice(5).trim()
      if (raw === '[DONE]') return
      try { yield JSON.parse(raw) } catch { /* keep-alive or partial frame */ }
    }
  }
}

// --- variance / noise floor ----------------------------------------------------------
// Before any A/B result is believed, the harness has to show it can tell two runs of the
// SAME config apart from two runs of DIFFERENT configs. If within-config variance is as
// large as the between-config gap, the instrument cannot rank anything and every number it
// produces is theatre. This is the check homemade evals almost always skip.

/** The tool-name sequence a turn emitted — the coarsest thing worth comparing. */
export const shape = (calls: ToolCall[]): string => calls.map((c) => c.name).join(' > ')

const jaccard = (a: Set<string>, b: Set<string>): number => {
  if (a.size === 0 && b.size === 0) return 1
  let hits = 0
  for (const x of a) if (b.has(x)) hits += 1
  return hits / (a.size + b.size - hits)
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0)

export interface Variance {
  runs: number
  /** Share of run PAIRS whose tool sequence is identical. 1 = perfectly repeatable. */
  exactShapeAgreement: number
  /** Mean Jaccard over the SET of tools used — tolerant of ordering. */
  toolSetAgreement: number
  /** Distinct tool sequences observed. */
  distinctShapes: string[]
  meanCalls: number
  meanMs: number
}

/** Pairwise agreement across repeated runs of one config. */
export function variance(turns: LiveTurn[]): Variance {
  const shapes = turns.map((t) => shape(t.calls))
  const sets = turns.map((t) => new Set(t.calls.map((c) => c.name)))
  const exact: number[] = []
  const jac: number[] = []
  for (let i = 0; i < turns.length; i++) {
    for (let j = i + 1; j < turns.length; j++) {
      exact.push(shapes[i] === shapes[j] ? 1 : 0)
      jac.push(jaccard(sets[i], sets[j]))
    }
  }
  return {
    runs: turns.length,
    exactShapeAgreement: mean(exact),
    toolSetAgreement: mean(jac),
    distinctShapes: [...new Set(shapes)],
    meanCalls: mean(turns.map((t) => t.calls.length)),
    meanMs: mean(turns.map((t) => t.ms)),
  }
}

/**
 * Can this harness distinguish two configs at all?
 *
 * `separation` is the between-config difference minus the within-config noise. At or below
 * zero the two configs are indistinguishable given this much data — the honest report is
 * "no signal", not a winner.
 */
export function canDistinguish(a: LiveTurn[], b: LiveTurn[]): {
  withinA: number; withinB: number; between: number; separation: number; verdict: string
} {
  const withinA = variance(a).toolSetAgreement
  const withinB = variance(b).toolSetAgreement
  const cross: number[] = []
  for (const x of a) {
    for (const y of b) cross.push(jaccard(new Set(x.calls.map((c) => c.name)), new Set(y.calls.map((c) => c.name))))
  }
  const between = mean(cross)
  const noiseFloor = (withinA + withinB) / 2
  const separation = noiseFloor - between
  return {
    withinA, withinB, between, separation,
    verdict: separation > 0.1
      ? 'configs are distinguishable'
      : 'NO SIGNAL — within-config noise is as large as the between-config gap; add fixtures or repeats before believing any ranking',
  }
}


/**
 * Load the real asset catalog for a live run.
 *
 * The app's own loader builds a RELATIVE url (the browser hands it to the Vite proxy), which
 * node's fetch cannot resolve — so under vitest the catalog silently stayed empty and every
 * genuine asset key was reported as hallucinated. Fetch from the eval base directly.
 */
export async function loadCatalogForEval(): Promise<number> {
  const res = await fetch(`${BASE}/api/catalog/assets`)
  if (!res.ok) throw new Error(`catalog ${res.status} from ${BASE}`)
  const assets = (await res.json()) as Asset[]
  _setCatalogForTest(assets)
  return assets.length
}
