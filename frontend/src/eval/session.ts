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
import { reviewPrompt } from '../workspace/review'
import { compositionReport, compositionOfZone } from '../scene/composition'

/**
 * THE REVIEW ROUND, which this harness did not have.
 *
 * Production does not end a turn when the model stops talking: ChatPanel pushes a review
 * message after any round that changed the scene, and keeps going until a round changes
 * nothing. Without it the harness ended after one round every time — and I read that as the
 * MODEL refusing to iterate and reported it as a finding. It was the harness.
 *
 * peek_room cannot run here: it drives the real camera and captures a canvas that does not
 * exist in node. Rather than let it error (which teaches the model looking is broken, and
 * changes the behaviour under test), the harness answers it with the composition read for that
 * room — a text stand-in for the look. That is NOT the same as seeing the room, so any
 * conclusion about whether looking helps has to come from the app, not from here.
 */
const PEEK_TOOLS = new Set(['peek_room', 'look_at_room'])

/** Mirrors ChatPanel's MAX_ITERS — the harness must not be more patient than production.
 *  It was 9 while production ran 24, which alone made harness runs look like they gave up. */
export const MAX_ITERS = 24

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
  /** How many review rounds the turn earned — i.e. how many times it went back over its work. */
  reviews: number
  /** Rooms the turn asked to look at. */
  peeked: string[]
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

  let reviews = 0
  const peeked = new Set<string>()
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
    res.calls.forEach((c, i) => {
      const d = dispatched[i]
      let content = !d ? 'ok' : d.ok ? `ok: ${d.detail ?? 'done'}` : `error: ${d.error ?? 'failed'}`
      if (PEEK_TOOLS.has(c.name)) {
        const room = String((c.arguments as Record<string, unknown>)?.room ?? (c.arguments as Record<string, unknown>)?.zone ?? '')
        const sc = useScene.getState().scene
        const zone = sc.zones.find((z) => z.name.toLowerCase() === room.toLowerCase()) ?? sc.zones[0]
        if (zone) peeked.add(zone.name)
        content = `(text stand-in for the look) ${compositionOfZone(sc, zone?.name ?? '') ?? 'nothing placed there yet'}`
      }
      convo.push({ role: 'tool', tool_call_id: `call_${iter}_${i}`, content })
    })

    // Mirrors ChatPanel: a clean, narrated round ends the turn...
    if (dispatched.every((d) => d.ok) && res.message.trim().length > 0) {
      // ...but only after a review, exactly as production does. A round that changed the
      // scene earns one more pass, so the turn ends when a review produces no further edits
      // rather than when the model first stops talking.
      const roundEdits = res.calls.filter((c, i) => dispatched[i]?.ok && !PEEK_TOOLS.has(c.name)).length
      if (roundEdits > 0) {
        reviews++
        const sc = useScene.getState().scene
        convo.push({ role: 'user', content: reviewPrompt(sc, [...peeked], compositionReport(sc)) })
        continue
      }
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
    reviews, peeked: [...peeked],
    ms: Date.now() - started,
  }
}

export interface SessionOutcome {
  turns: TurnOutcome[]
  scene: Scene
  /**
   * Scene as it stood immediately AFTER each `userEditsBefore` was applied, keyed by turn.
   *
   * This matters because a user edit does not land where it was asked to. move_object clamps
   * and nudges: request a spot that collides and findFreePosition slides the piece to the
   * nearest legal one. So "did the model respect the edit" has to be measured against where
   * the engine SETTLED it, not against the requested coordinates -- comparing to the request
   * reports drift the model never caused.
   */
  userEditScenes: Record<number, Scene>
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
  const userEditScenes: Record<number, Scene> = {}

  for (let i = 0; i < briefs.length; i++) {
    const edits = opts.userEditsBefore?.[i]
    if (edits?.length) {
      dispatch(edits, undefined, 'user' as EditActor)
      userEditScenes[i] = useScene.getState().scene
    }
    turns.push(await agenticTurn(briefs[i], convo, opts))
  }
  return { turns, scene: useScene.getState().scene, userEditScenes }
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

/**
 * An item the user positioned by hand is still where the engine settled it.
 *
 * Takes the scene from BEFORE the model's turn (see SessionOutcome.userEditScenes) rather
 * than the coordinates the drag asked for. An earlier version compared against the request
 * and reported drift the model never caused: move_object clamps to a legal spot, so a drag
 * into an occupied corner legitimately lands somewhere nearby, and that is the user's edit.
 */
export const respectedUserEdit = (before: Scene, after: Scene, itemId: string): Check => {
  const b = before.items.find((x) => x.id === itemId)
  const a = after.items.find((x) => x.id === itemId)
  if (!b) return { pass: false, message: `item ${itemId} was not in the scene before the turn` }
  if (!a) return { pass: false, message: `item ${itemId} was deleted — the user had placed it` }
  const moved = Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1])
  return {
    pass: moved < 0.05,
    message: `item ${itemId} moved ${moved.toFixed(2)}m from where the user left it ` +
      `(${b.position.map((n) => n.toFixed(2)).join(',')} -> ${a.position.map((n) => n.toFixed(2)).join(',')})`,
  }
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
