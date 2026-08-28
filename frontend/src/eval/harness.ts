/**
 * Tier 1 — did the agent do its job?
 *
 * Assertions over the TOOL CALLS a turn produced, plus the scene they leave behind. Nothing
 * here involves taste: a request either resolved to the right tool with the right arguments
 * or it did not.
 *
 * The tool calls can come from two places and the assertions do not care which:
 *   - a RECORDED fixture (`cases/*.json`) — free, deterministic, runs in CI on every commit;
 *   - a LIVE model run — costs tokens, used only when comparing models or prompts.
 * That split is the whole point: regressions are caught for nothing, and real spend happens
 * only when a decision needs a number.
 */
import type { ToolCall } from '../resolver/client'
import type { Scene } from '../scene/types'
import { dispatch } from '../scene/mutators'
import { useScene } from '../scene/store'
import { useEditMemory } from '../scene/edit-memory'
import { allAssets } from '../scene/asset-catalog'
import { checkInvariants, violationsExcept, formatViolations, type InvariantId, type Violation } from './invariants'

export interface EvalCase {
  id: string
  /** What the user said. Recorded for readability; the live runner sends it verbatim. */
  brief: string
  /** Scene the turn starts from. */
  scene: () => Scene
  /** Tool calls to replay (recorded mode). Live mode supplies these from the model. */
  calls?: ToolCall[]
  /** Invariants this case deliberately violates and should not be failed for. */
  allowViolations?: InvariantId[]
}

export interface TurnResult {
  calls: ToolCall[]
  scene: Scene
  violations: Violation[]
  /** Tool results from dispatch — `ok: false` entries are refusals, which are often correct. */
  failures: { tool: string; error?: string }[]
}

/** Replay a turn against a starting scene and collect everything the assertions need. */
export function runTurn(startScene: Scene, calls: ToolCall[], allow: InvariantId[] = []): TurnResult {
  useScene.setState({ scene: startScene })
  useEditMemory.getState().clear()

  const results = dispatch(calls)
  const scene = useScene.getState().scene

  return {
    calls,
    scene,
    violations: violationsExcept(scene, allow),
    failures: results.filter((r) => !r.ok).map((r) => ({ tool: r.tool, error: r.error })),
  }
}

// --- tier 1 predicates ---------------------------------------------------------------
// Each returns a { pass, message } so a test can assert with a useful failure string.

export interface Check { pass: boolean; message: string }

const names = (calls: ToolCall[]) => calls.map((c) => c.name)

/** The turn used this tool at least once. */
export const usedTool = (calls: ToolCall[], tool: string): Check => ({
  pass: names(calls).includes(tool),
  message: `expected ${tool}, got [${names(calls).join(', ') || 'nothing'}]`,
})

/** The turn did NOT use this tool — the common failure is reaching for a create when an
 *  edit was asked for ("make that window wider" must not call add_opening). */
export const avoidedTool = (calls: ToolCall[], tool: string): Check => ({
  pass: !names(calls).includes(tool),
  message: `expected NOT to call ${tool}, but it did: [${names(calls).join(', ')}]`,
})

/** A call to `tool` carried this argument value (deep-compared for objects). */
export const calledWith = (calls: ToolCall[], tool: string, arg: string, value: unknown): Check => {
  const matching = calls.filter((c) => c.name === tool)
  const got = matching.map((c) => (c.arguments as Record<string, unknown>)[arg])
  const want = JSON.stringify(value)
  return {
    pass: got.some((g) => JSON.stringify(g) === want),
    message: `expected ${tool}.${arg} = ${want}, got ${JSON.stringify(got)}`,
  }
}

/** A string argument on `tool` contains the substring, case-insensitively. Use for
 *  "honour the material the user named" — 'marble' must survive into the material name. */
export const argContains = (calls: ToolCall[], tool: string, path: string, needle: string): Check => {
  const vals = calls.filter((c) => c.name === tool).map((c) => {
    let cur: unknown = c.arguments
    for (const k of path.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[k]
    return String(cur ?? '')
  })
  return {
    pass: vals.some((val) => val.toLowerCase().includes(needle.toLowerCase())),
    message: `expected ${tool}.${path} to contain "${needle}", got ${JSON.stringify(vals)}`,
  }
}

/** Every asset_key the turn emitted exists in the catalog. This is the hallucinated-asset
 *  class — the exact failure the scrapped proxy feature used to produce. */
export const assetsExist = (calls: ToolCall[]): Check => {
  const known = new Set(allAssets().map((a) => a.key))
  const used = calls.flatMap((c) => {
    const a = c.arguments as Record<string, unknown>
    return [a.asset_key, a.to_asset].filter((x): x is string => typeof x === 'string')
  })
  const bogus = used.filter((k) => !known.has(k))
  return { pass: bogus.length === 0, message: `unknown asset keys: ${bogus.join(', ')}` }
}

/** Passes if ANY of the given checks passes — for briefs with more than one right answer
 *  ("late afternoon" is legitimately either a lighting preset or a time of day). */
export const anyOf = (...cs: Check[]): Check => ({
  pass: cs.some((c) => c.pass),
  message: `none of the alternatives held: ${cs.map((c) => c.message).join(' | ')}`,
})

/** The turn called `tool` exactly n times — catches a compound request half-answered
 *  ("add a sofa AND a coffee table" that places only the sofa). */
export const calledNTimes = (calls: ToolCall[], tool: string, n: number): Check => {
  const got = calls.filter((c) => c.name === tool).length
  return { pass: got === n, message: `expected ${n} x ${tool}, got ${got}` }
}

/** A fully specified directive must act, not ask. */
export const didNotAsk = (calls: ToolCall[]): Check => avoidedTool(calls, 'ask_user')

/** The turn terminated: no tool calls at all means it answered in prose, which for an
 *  action directive is a silent failure. */
export const didSomething = (calls: ToolCall[]): Check => ({
  pass: calls.length > 0,
  message: 'the turn emitted no tool calls at all',
})

/** No hard invariant broken by the resulting scene (tier 2a). */
export const sceneIsSound = (r: TurnResult): Check => ({
  pass: r.violations.length === 0,
  message: formatViolations(r.violations),
})

export { checkInvariants, formatViolations }
