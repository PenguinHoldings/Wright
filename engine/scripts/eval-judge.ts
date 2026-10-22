/**
 * The pairwise critic (docs/archive/designer-agent.md §Evaluation) — "does it look good", measured without
 * asking anyone for a score:
 * - Two versions of the same room, same cameras, side by side; per rubric criterion the judge says
 *   which is better or tie (data/eval/rubric.json, each with written anchors).
 * - Blind: the options are X and Y, never "new" and "old".
 * - Both orders: every pair is asked twice with the sides swapped; a criterion counts only when the
 *   answer survives the swap, otherwise it's a tie (position bias, measured and cancelled).
 * - Repeated (samples) and across judge models; majority per judge, agreement between judges.
 * - The judge is told to judge the design, not the rendering (both are rendered the same way).
 * Calibration against the owner's own picks (eval-calibrate.ts) decides which criteria to trust.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { askCodex } from './codex'

const root = join(import.meta.dirname, '../..')
const require = createRequire(join(root, 'package.json'))
const sharp = require('sharp')

export type Verdict = 'A' | 'B' | 'tie'
interface Criterion { id: string; name: string; question: string; better: string; worse: string; onlyWithReference?: boolean }
export const RUBRIC = (JSON.parse(readFileSync(join(root, 'data/eval/rubric.json'), 'utf8')) as { criteria: Criterion[] }).criteria

export interface Side { images: string[] }
export interface PairInput { a: Side; b: Side; brief: string; reference?: string; samples?: number; judges?: string[]; tmp: string }
export interface JudgeResult {
  final: Record<string, Verdict>
  /** Per judge: its majority verdict per criterion, how often its answers survived the side swap, and its reasons. */
  judges: Record<string, { verdicts: Record<string, Verdict>; consistency: number; reasons: Record<string, string> }>
  /** Share of criteria on which all judges gave the same final verdict. */
  agreement: number
}

/** Each version's views in one strip, so a judge compares two pictures, not six. */
async function strip(images: string[], out: string): Promise<string> {
  const H = 560
  const tiles = await Promise.all(images.map((f) => sharp(f).resize({ height: H }).toBuffer({ resolveWithObject: true })))
  const W = tiles.reduce((t: number, x: { info: { width: number } }) => t + x.info.width + 8, -8)
  let left = 0
  const comp = tiles.map((t: { data: Buffer; info: { width: number } }) => { const c = { input: t.data, left, top: 0 }; left += t.info.width + 8; return c })
  await sharp({ create: { width: W, height: H, channels: 3, background: '#ffffff' } }).composite(comp).jpeg({ quality: 88 }).toFile(out)
  return out
}

const schema = (criteria: Criterion[]) => ({
  type: 'object', additionalProperties: false, required: ['criteria'],
  properties: { criteria: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'verdict', 'reason'], properties: { id: { type: 'string', enum: criteria.map((c) => c.id) }, verdict: { type: 'string', enum: ['X', 'Y', 'tie'] }, reason: { type: 'string' } } } } },
})

function prompt(criteria: Criterion[], brief: string, hasRef: boolean): string {
  return `You are a senior interior designer judging two design options for the same room, for the same client. Both are rendered by the same 3D engine from the same cameras — judge the DESIGN (what was chosen and how it's arranged), not the rendering quality.

THE CLIENT'S BRIEF: ${brief}

Images: 1 = option X (its views side by side), 2 = option Y (the same views).${hasRef ? ' 3 = the reference photograph the room should recreate.' : ''}

For each criterion, decide which option is better, or "tie" if you genuinely can't separate them. Use the definitions; give one sentence naming what you actually see.
${criteria.map((c) => `- ${c.id} — ${c.question}\n    Better looks like: ${c.better}\n    Worse looks like: ${c.worse}`).join('\n')}`
}

async function ask(judge: string, criteria: Criterion[], images: string[], brief: string, hasRef: boolean): Promise<Record<string, { v: 'X' | 'Y' | 'tie'; reason: string }>> {
  const prev = process.env.DEV_LLM
  const [provider, model] = judge.split(':')
  process.env.DEV_LLM = provider
  if (provider === 'claude' && model) process.env.CLAUDE_MODEL = model
  if (provider === 'opencode' && model) process.env.OPENCODE_MODEL = model
  try {
    const out = await askCodex<{ criteria: { id: string; verdict: 'X' | 'Y' | 'tie'; reason: string }[] }>({ prompt: prompt(criteria, brief, hasRef), schema: schema(criteria), images, effort: 'medium' }, 2)
    return Object.fromEntries(out.criteria.map((c) => [c.id, { v: c.verdict, reason: c.reason }]))
  } finally {
    process.env.DEV_LLM = prev
  }
}

export async function judgePair(p: PairInput): Promise<JudgeResult> {
  const criteria = RUBRIC.filter((c) => !c.onlyWithReference || p.reference)
  const a = await strip(p.a.images, join(p.tmp, 'judge-a.jpg'))
  const b = await strip(p.b.images, join(p.tmp, 'judge-b.jpg'))
  const ref = p.reference ? [p.reference] : []
  const samples = p.samples ?? 1
  const judges: JudgeResult['judges'] = {}
  for (const judge of p.judges ?? ['claude:sonnet']) {
    const votes: Record<string, Verdict[]> = {}
    const reasons: Record<string, string> = {}
    let kept = 0, asked = 0
    for (let k = 0; k < samples; k++) {
      // A as X, then B as X: an answer that flips with the sides is position, not judgement.
      const ab = await ask(judge, criteria, [a, b, ...ref], p.brief, !!p.reference)
      const ba = await ask(judge, criteria, [b, a, ...ref], p.brief, !!p.reference)
      for (const c of criteria) {
        const first: Verdict = ab[c.id]?.v === 'X' ? 'A' : ab[c.id]?.v === 'Y' ? 'B' : 'tie'
        const second: Verdict = ba[c.id]?.v === 'X' ? 'B' : ba[c.id]?.v === 'Y' ? 'A' : 'tie'
        asked++
        if (first === second) kept++
        ;(votes[c.id] ??= []).push(first === second ? first : 'tie')
        reasons[c.id] ??= `${ab[c.id]?.reason ?? ''} / swapped: ${ba[c.id]?.reason ?? ''}`
      }
    }
    const verdicts = Object.fromEntries(criteria.map((c) => {
      const v = votes[c.id] ?? []
      const count = (x: Verdict) => v.filter((y) => y === x).length
      return [c.id, count('A') > count('B') && count('A') > count('tie') ? 'A' : count('B') > count('A') && count('B') > count('tie') ? 'B' : 'tie'] as [string, Verdict]
    }))
    judges[judge] = { verdicts, consistency: asked ? kept / asked : 0, reasons }
  }
  const names = Object.keys(judges)
  const final = Object.fromEntries(criteria.map((c) => {
    const vs = names.map((n) => judges[n]!.verdicts[c.id]!)
    return [c.id, vs.every((v) => v === vs[0]) ? vs[0]! : 'tie'] as [string, Verdict]
  }))
  const agreement = criteria.filter((c) => names.every((n) => judges[n]!.verdicts[c.id] === judges[names[0]!]!.verdicts[c.id])).length / criteria.length
  return { final, judges, agreement }
}
