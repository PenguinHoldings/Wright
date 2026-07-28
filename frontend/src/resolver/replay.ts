/**
 * Record and replay resolver turns — a filmable, deterministic run of the real thing.
 *
 * WHAT THIS IS NOT: a fake model. Nothing here writes an assistant's words or invents a
 * tool call. A fixture can only be produced by RECORDING a live run, so everything it
 * replays is something the resolver actually did, and every tool call it emits goes through
 * the ordinary mutator path and mutates the real scene. The drawings, the bill and the
 * programme downstream are therefore genuinely computed, not staged.
 *
 * WHY IT EXISTS: a demo take should not be hostage to a 20-second round trip, a flaky
 * network, or the model choosing differently than it did in rehearsal. Recording the take
 * you like and replaying it makes the run reproducible while keeping it honest — the answer
 * to "is that real?" is "it's a recorded run, and here it is live", not "it's scripted".
 *
 * IT IS ALSO A TEST FIXTURE. A recorded fit-out is the closest thing this codebase has to
 * an end-to-end test of the agentic loop, and it costs nothing to run.
 *
 * ⚠️ Freeze a fixture LAST. Every real defect found in this loop — services skipping three
 * rooms, the kitchen getting no plumbing, the dining-set thrash — surfaced because a live
 * model ran against a live scene. Replay would have hidden all of them.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ToolCall } from './client'

/** One event from the resolver stream, in the order it arrived. */
export type ReplayEvent =
  | { type: 'message_delta'; text: string }
  | { type: 'message'; text: string }
  | { type: 'tool_call'; call: ToolCall }

/** One round of the agentic loop: everything the resolver emitted for a single request. */
export interface ReplayTurn {
  events: ReplayEvent[]
  /** Wall-clock ms the live turn took, so replay can pace itself the same way. */
  durationMs: number
}

export interface ReplayFixture {
  name: string
  recordedAt: number
  /** The user directive that opened the run — recorded so a fixture is self-describing. */
  directive: string
  turns: ReplayTurn[]
}

export type ReplayMode = 'off' | 'record' | 'replay'

interface ReplayState {
  mode: ReplayMode
  fixture: ReplayFixture | null
  /** Which turn replay will serve next. */
  cursor: number
  /** Fraction of the original timing to replay at — 0 is instant, 1 is true to life. */
  speed: number
  setMode: (m: ReplayMode) => void
  setSpeed: (s: number) => void
  setFixture: (f: ReplayFixture | null) => void
  reset: () => void
  /** Append a recorded turn (record mode). */
  pushTurn: (turn: ReplayTurn) => void
  /** Take the next turn to replay, advancing the cursor. Null when the fixture is spent. */
  takeTurn: () => ReplayTurn | null
}

export const useReplay = create<ReplayState>()(
  persist(
    (set, get) => ({
      mode: 'off',
      fixture: null,
      cursor: 0,
      speed: 1,
      setMode: (mode) =>
        set((s) => ({
          mode,
          cursor: 0,
          // Starting a recording discards the previous take; replaying keeps it.
          fixture: mode === 'record' ? { name: 'take', recordedAt: Date.now(), directive: '', turns: [] } : s.fixture,
        })),
      setSpeed: (speed) => set({ speed: Math.max(0, Math.min(1, speed)) }),
      setFixture: (fixture) => set({ fixture, cursor: 0 }),
      reset: () => set({ cursor: 0 }),
      pushTurn: (turn) =>
        set((s) => (s.fixture ? { fixture: { ...s.fixture, turns: [...s.fixture.turns, turn] } } : {})),
      takeTurn: () => {
        const { fixture, cursor } = get()
        const turn = fixture?.turns[cursor] ?? null
        if (turn) set({ cursor: cursor + 1 })
        return turn
      },
    }),
    {
      name: 'wright.replay.v1',
      // `mode` persists deliberately. Arming replay happens in the dev bar behind ?dev, and
      // filming happens WITHOUT ?dev so the bar is off camera — which is a reload. If mode
      // reset on load, that reload would silently drop the take back onto the live model,
      // exactly when it matters most. `cursor` is not persisted: a fresh load should start
      // the take from the beginning.
      partialize: (s) => ({ fixture: s.fixture, speed: s.speed, mode: s.mode }),
    },
  ),
)

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Play one recorded turn back through the same handlers the live stream drives.
 *
 * Text is re-streamed in chunks rather than dumped, because the typing cadence is most of
 * what makes the transcript read as live. Tool calls fire in their recorded order, so the
 * scene is mutated by the real dispatch path in the real sequence.
 */
export async function replayTurn(
  turn: ReplayTurn,
  handlers: {
    onToolCall: (call: ToolCall) => void
    onMessageDelta?: (chunk: string) => void
    onMessage: (text: string) => void
  },
  speed = 1,
): Promise<void> {
  // Deltas arrive from the resolver as single TOKENS, not sentences, so replay paces one
  // delta at a time — re-splitting them into words would be inventing a cadence the model
  // never had. Tool calls get a slightly longer beat because each one visibly mutates the
  // scene and the eye needs a moment to catch it.
  const deltas = turn.events.filter((e) => e.type === 'message_delta').length
  const tools = turn.events.filter((e) => e.type === 'tool_call').length
  const toolBeat = Math.min(400, 250 * speed)
  // Whatever the turn really took, minus the tool beats, spread across the tokens.
  const budget = Math.max(0, turn.durationMs * speed - tools * toolBeat)
  const perDelta = deltas ? Math.min(60, budget / deltas) : 0

  for (const ev of turn.events) {
    if (ev.type === 'tool_call') {
      handlers.onToolCall(ev.call)
      await wait(toolBeat)
    } else if (ev.type === 'message_delta') {
      ;(handlers.onMessageDelta ?? handlers.onMessage)(ev.text)
      if (perDelta > 0) await wait(perDelta)
    } else if (ev.type === 'message') {
      handlers.onMessage(ev.text)
      await wait(Math.min(300, 200 * speed))
    }
  }
}

/** Serialise the current fixture for download — a take worth keeping goes in the repo. */
export function exportFixture(): string {
  return JSON.stringify(useReplay.getState().fixture, null, 2)
}
