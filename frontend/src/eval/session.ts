/**
 * The agentic, multi-turn runner — what the user actually experiences.
 *
 * `liveTurn` in live.ts sends ONE round and stops. Production does not: ChatPanel runs a
 * bounded loop (MAX_ITERS = 9), dispatching each round's calls, feeding the results back as
 * role:'tool' messages, and going round again so the model can self-correct after a rejected
 * placement and emit its closing line. A single-round harness therefore cannot see:
 *
 *   - self-correction (the prompt's whole "placement failures are feedback" mechanism),
 *   - whether the turn CONVERGES or spins until the iteration cap,
 *   - the closing confirmation the user actually reads,
 *   - anything at all about turn 2 onward — which is where the co-editing loop lives.
 *
 * This module closes that gap. The scene is carried forward between turns exactly as it is
 * in the app, so a session fixture tests the thing the product is: a conversation.
 */
import type { ToolCall } from '../resolver/client'
import type { Scene } from '../scene/types'
import { dispatch } from '../scene/mutators'
import { useScene } from '../scene/store'
import { useEditMemory, type EditActor } from '../scene/edit-memory'
import { streamOnce, type StreamResult, type StreamTiming } from './live'

/** Mirrors ChatPanel's MAX_ITERS — the harness must not be more patient than production. */
export const MAX_ITERS = 9

export interface Round {
  calls: ToolCall[]
  message: string
  timing: StreamTiming
  /** Per-call dispatch outcome, in call order. */
  results: { ok: boolean; detail?: string; error?: string }[]
}

export interface TurnOutcome {
  brief: string
  rounds: Round[]
  /** Every call the turn made, flattened across rounds. */
  calls: ToolCall[]
  /** The last non-empty assistant message — the line the user reads. */
  message: string
  /** True if the loop ended on its own; false means it hit MAX_ITERS still calling tools. */
  converged: boolean
  /** A round that had a failure followed by a LATER round making a different call. */
  selfCorrected: boolean
  error: string | null
  ms: number
}

export interface SessionOptions {
  model?: string | null
  profileId?: string
  /** Applied before a turn — simulates the user editing the canvas between messages. */
  userEditsBefore?: Record<number, ToolCall[]>
}

/** Run one user message through the full agentic loop, mutating the live scene as it goes. */
export async function agenticTurn(
  brief: string,
  convo: unknown[],
  opts: SessionOptions = {},
): Promise<TurnOutcome> {
  const started = Date.now()
  const rounds: Round[] = []
  let error: string | null = null
  let converged = false

  convo.push({ role: 'user', content: brief })

  for (let iter = 0; iter < MAX_ITERS; iter++) {
    const scene = useScene.getState().scene
    let res: StreamResult
    try {
      res = await streamOnce(convo, scene, {
        model: opts.model ?? null,
        profileId: opts.profileId,
        recentEdits: useEditMemory.getState().recent(),
      })
    } catch (e) {
      error = String(e)
      break
    }
    if (res.error) { error = res.error; break }

    // A round with no tool calls is the model's closing line: the turn is done.
    if (res.calls.length === 0) {
      rounds.push({ calls: [], message: res.message, results: [], timing: res.timing })
      converged = true
      break
    }

    const dispatched = dispatch(res.calls)
    rounds.push({
      calls: res.calls,
      message: res.message,
      timing: res.timing,
      results: dispatched.map((d) => ({ ok: d.ok, detail: d.detail, error: d.error })),
    })

    // Feed the round back exactly as ChatPanel does, so the model can self-correct.
    convo.push({
      role: 'assistant',
      content: res.message || null,
      tool_calls: res.calls.map((c, i) => ({
        id: `call_${iter}_${i}`, type: 'function',
        function: { name: c.name, arguments: JSON.stringify(c.arguments) },
      })),
    })
    res.calls.forEach((_, i) => {
      const d = dispatched[i]
      convo.push({
        role: 'tool', tool_call_id: `call_${iter}_${i}`,
        content: !d ? 'ok' : d.ok ? `ok: ${d.detail ?? 'done'}` : `error: ${d.error ?? 'failed'}`,
      })
    })

    // Mirrors ChatPanel: a clean, narrated round ends the turn. The harness must not be
    // more patient than production, or its latency numbers describe a different product.
    if (dispatched.every((d) => d.ok) && res.message.trim().length > 0) {
      converged = true
      break
    }
  }

  const calls = rounds.flatMap((r) => r.calls)
  const failedAt = rounds.findIndex((r) => r.results.some((x) => !x.ok))
  const selfCorrected =
    failedAt >= 0 &&
    rounds.slice(failedAt + 1).some((r) =>
      r.calls.some((c) => !rounds[failedAt].calls.some((f) =>
        f.name === c.name && JSON.stringify(f.arguments) === JSON.stringify(c.arguments))))

  return {
    brief, rounds, calls,
    message: [...rounds].reverse().find((r) => r.message)?.message ?? '',
    converged, selfCorrected, error,
    ms: Date.now() - started,
  }
}

export interface SessionOutcome {
  turns: TurnOutcome[]
  scene: Scene
}

/**
 * A whole conversation against one starting scene. `userEditsBefore[i]` dispatches calls as
 * the USER (canvas gizmo) before turn i, so a fixture can test whether the model respects a
 * manual correction — the co-editing case the single-turn harness could never reach.
 */
export async function liveSession(start: Scene, briefs: string[], opts: SessionOptions = {}): Promise<SessionOutcome> {
  useScene.setState({ scene: start })
  useEditMemory.getState().clear()

  const convo: unknown[] = []
  const turns: TurnOutcome[] = []

  for (let i = 0; i < briefs.length; i++) {
    const edits = opts.userEditsBefore?.[i]
    if (edits?.length) dispatch(edits, undefined, 'user' as EditActor)
    turns.push(await agenticTurn(briefs[i], convo, opts))
  }
  return { turns, scene: useScene.getState().scene }
}

// --- session-level assertions --------------------------------------------------------

export interface Check { pass: boolean; message: string }

/** The turn stopped on its own rather than burning the iteration cap. */
export const converged = (t: TurnOutcome): Check => ({
  pass: t.converged,
  message: `turn did not converge — still calling tools at MAX_ITERS (${t.rounds.length} rounds: ${t.rounds.map((r) => r.calls.map((c) => c.name).join('+') || '(text)').join(' > ')})`,
})

/** The turn ended with prose. A silent finish reads as a hang. */
export const saidSomething = (t: TurnOutcome): Check => ({
  pass: t.message.trim().length > 0,
  message: 'the turn ended without any message to the user',
})

/** No round left an unrecovered failure. */
export const noUnrecoveredFailure = (t: TurnOutcome): Check => {
  const last = t.rounds.filter((r) => r.calls.length > 0).pop()
  const failed = last?.results.filter((x) => !x.ok) ?? []
  return {
    pass: failed.length === 0,
    message: `final acting round left ${failed.length} failure(s): ${failed.map((f) => f.error).join('; ')}`,
  }
}

/** An item the user positioned by hand is still where they put it. */
export const respectedUserEdit = (scene: Scene, itemId: string, at: [number, number]): Check => {
  const it = scene.items.find((x) => x.id === itemId)
  if (!it) return { pass: false, message: `item ${itemId} was deleted — the user placed it there` }
  const moved = Math.hypot(it.position[0] - at[0], it.position[1] - at[1])
  return { pass: moved < 0.05, message: `item ${itemId} moved ${moved.toFixed(2)}m from where the user put it` }
}

/** Rounds actually spent. */
export const roundCount = (t: TurnOutcome): number => t.rounds.length

/**
 * Time until the viewport first changed — ChatPanel dispatches inside onToolCall, so this is
 * when the user SEES their edit. In a co-editing loop this matters far more than the total:
 * everything after it is narration the user reads while already looking at the result.
 */
export const timeToFirstEdit = (t: TurnOutcome): number | null => {
  let acc = 0
  for (const r of t.rounds) {
    if (r.timing.ttfc != null) return acc + r.timing.ttfc
    acc += r.timing.total
  }
  return null
}
