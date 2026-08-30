/**
 * Does the model actually USE relative placement — and does it fix the thing it was built for?
 *
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODELS="a/b,c/d" npx vitest run src/eval/run-relations.test.ts
 *
 * The brief is chosen because it is the case that has always failed: chairs at a table. It is
 * pure relationship — where each chair goes means nothing except with respect to the table —
 * and the old surface forced it through six positions and six hand-computed rotations.
 *
 * TWO SEPARATE QUESTIONS, deliberately measured apart:
 *   ADOPTION — did the model reach for at={of,relation} at all? A grammar the model ignores is
 *              worth nothing, and this is the number that says whether the prompt landed.
 *   OUTCOME  — do the chairs FACE the table? This is the user-visible defect, and it is scored
 *              regardless of how the model got there. A model that hand-computes six correct
 *              rotations passes; the point is the room, not the API.
 *
 * Outcome is measured from the scene after the calls are applied, not from the arguments, so
 * the collision nudge and every other engine step are included in the verdict.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { liveSession } from './session'
import { flat } from './fixtures'
import type { Scene, ItemNode } from '../scene/types'

const MODELS = (process.env.WRIGHT_EVAL_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean)
const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '1')

/** 1 = pointing straight at the target, 0 = side on, -1 = back turned. */
function facingScore(it: ItemNode, target: [number, number]): number {
  const r = (it.rotation * Math.PI) / 180
  const to = [target[0] - it.position[0], target[1] - it.position[1]]
  const len = Math.hypot(to[0], to[1]) || 1
  return (Math.sin(r) * to[0] + Math.cos(r) * to[1]) / len
}

const isChair = (i: ItemNode) => /chair|stool/.test(i.assetKey)
const isTable = (i: ItemNode) => /dining_table|table\.|dining/.test(i.assetKey) && !isChair(i)

describe.skipIf(!LIVE_ENABLED || MODELS.length === 0)('relative placement, live', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('seats chairs at a table and turns them toward it', async () => {
    const rows: string[] = []

    for (const label of ['(default)', ...MODELS]) {
      const model = label === '(default)' ? null : label
      let adopted = 0, facedAll = 0, ran = 0
      const notes: string[] = []

      for (let rep = 0; rep < REPEATS; rep++) {
        try {
          // Seed with the table alone, so the chairs are the only thing under test.
          const seed = await liveSession(flat(), ['put a dining table in the dining area'], { model })
          const table = seed.scene.items.find(isTable)
          if (!table) { notes.push(`rep${rep + 1}: placed no table`); continue }

          const after = await liveSession(seed.scene as Scene, ['now seat six people at that table'], { model })
          ran += 1

          const placements = after.turns.flatMap((t) => t.calls).filter((c) => c.name === 'place_object')
          const relational = placements.filter((c) => {
            const at = c.arguments?.at as Record<string, unknown> | undefined
            return at && typeof at === 'object' && typeof at.of === 'string' && typeof at.relation === 'string'
          })
          if (relational.length > 0) adopted += 1

          // Only the chairs THIS turn added. The seeding turn often puts chairs round the
          // table unasked, which made the raw count read 12 for a brief that asked for six.
          const seeded = new Set(seed.scene.items.map((i) => i.id))
          const chairs = after.scene.items.filter((i) => isChair(i) && !seeded.has(i.id))
          const scores = chairs.map((c) => facingScore(c, table.position))
          const worst = scores.length ? Math.min(...scores) : -1
          if (chairs.length >= 4 && worst > 0.7) facedAll += 1

          notes.push(
            `rep${rep + 1}: +${chairs.length} chairs (asked 6), worst-facing ${worst.toFixed(2)}, ` +
            `${relational.length}/${placements.length} placements relational` +
            (relational.length ? ` [${[...new Set(relational.map((c) => String((c.arguments!.at as Record<string, unknown>).relation)))].join(',')}]` : ''),
          )
        } catch (e) {
          notes.push(`rep${rep + 1}: ${(e as Error).message.slice(0, 90)}`)
        }
      }

      rows.push(`${label.padEnd(34)} adopted ${adopted}/${ran || REPEATS}  chairs-face-table ${facedAll}/${ran || REPEATS}`)
      for (const n of notes) rows.push(`    ${n}`)
    }

    console.log('\n' + rows.join('\n') + '\n')
    expect(rows.length).toBeGreaterThan(0)
  }, 900_000)
})
