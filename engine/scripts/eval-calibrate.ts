/**
 * How far can the critic be trusted? Agreement between the owner's blind picks (calibration.json,
 * saved from a compare's calibration.html) and the critic's verdicts on the same pairs, per
 * criterion. A criterion is trusted at 75% agreement or better; below that its rubric anchors get
 * rewritten or it's dropped from the ship decision. Ties on either side count as half agreement
 * with a win (an honest "can't separate them" isn't a contradiction).
 *   npx tsx engine/scripts/eval-calibrate.ts <calibration.json> [--out .eval]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { RUBRIC, type Verdict } from './eval-judge'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const file = args.find((a) => a.endsWith('.json'))
if (!file) throw new Error('usage: eval-calibrate.ts <calibration.json>')
const OUT = flag('--out', join(root, '.eval'))
const human = JSON.parse(readFileSync(file, 'utf8')) as { pairs: { id: string; picks: Record<string, Verdict> }[] }

const score = (h: Verdict, j: Verdict) => (h === j ? 1 : h === 'tie' || j === 'tie' ? 0.5 : 0)
const per: Record<string, { agree: number; n: number }> = {}
for (const p of human.pairs) {
  const [A, B, id] = p.id.split('|')
  const res = join(OUT, `compare-${A}-vs-${B}`, 'results.json')
  if (!existsSync(res)) continue
  const judged = (JSON.parse(readFileSync(res, 'utf8')) as { cases: { id: string; judged: { final: Record<string, Verdict> } | null }[] }).cases.find((c) => c.id === id)?.judged
  if (!judged) continue
  for (const [c, h] of Object.entries(p.picks)) {
    const j = judged.final[c]
    if (!j) continue
    const t = (per[c] ??= { agree: 0, n: 0 })
    t.agree += score(h, j)
    t.n++
  }
}
const lines = RUBRIC.filter((c) => per[c.id]).map((c) => {
  const t = per[c.id]!, rate = t.agree / t.n
  return { id: c.id, name: c.name, agreement: rate, n: t.n, trusted: rate >= 0.75 && t.n >= 5 }
})
writeFileSync(join(OUT, 'calibration-result.json'), JSON.stringify({ at: new Date().toISOString(), criteria: lines }, null, 1))
for (const l of lines) console.log(`${l.trusted ? '✓ trusted ' : '✗ not yet'}  ${l.name}: ${Math.round(l.agreement * 100)}% agreement over ${l.n} picks${l.n < 5 ? ' (too few to decide)' : ''}`)
