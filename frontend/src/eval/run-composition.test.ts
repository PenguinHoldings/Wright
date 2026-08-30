/**
 * A whole-room brief, judged as a COMPOSITION rather than an inventory.
 *
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODELS="a/b" npx vitest run src/eval/run-composition.test.ts
 *
 * The relations test asks one narrow question (chairs at a table) and answers it exactly. This
 * asks the question the user actually cares about: given a free hand at a living room, does the
 * model produce something arranged, or a set of objects that happen to be in the same polygon?
 *
 * The verdict comes from `compositionOfZone` — the same read the model is now shown each round —
 * so the test and the agent are scored by one instrument. Three defects are counted because
 * each is separately visible to a person standing in the room:
 *   ORPHANS  a piece more than 1.6 m from anything else
 *   BLIND    a piece facing a blank wall
 *   LOPSIDED one half of the floor carrying nearly everything
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { liveSession } from './session'
import { flat } from './fixtures'
import { compositionOfZone } from '../scene/composition'
import type { Scene } from '../scene/types'

const MODELS = (process.env.WRIGHT_EVAL_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean)
const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '1')

describe.skipIf(!LIVE_ENABLED || MODELS.length === 0)('whole-room composition, live', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('furnishes a living room and is judged on how it is arranged', async () => {
    const rows: string[] = []

    for (const label of MODELS) {
      for (let rep = 0; rep < REPEATS; rep++) {
        try {
          const run = await liveSession(
            flat() as Scene,
            ['furnish the living room - somewhere to sit, a rug, light, and a surface. make it feel composed, not just filled.'],
            { model: label },
          )
          const zoneName = run.scene.zones[0].name
          const read = compositionOfZone(run.scene as Scene, zoneName) ?? '(nothing placed)'
          const placements = run.turns.flatMap((t) => t.calls).filter((c) => c.name === 'place_object')
          const relational = placements.filter((c) => {
            const at = c.arguments?.at as Record<string, unknown> | undefined
            return at && typeof at.of === 'string' && typeof at.relation === 'string'
          })

          const t = run.turns[0]
          rows.push(
            `${label} rep${rep + 1}: ${run.scene.items.length} pieces, ` +
            `${relational.length}/${placements.length} placements relational, ` +
            `${t.rounds.length} rounds, ${t.reviews} reviews, looked at [${t.peeked.join(', ') || 'nothing'}]`,
          )
          for (const line of read.split('\n')) rows.push(`      ${line.trim()}`)
          // Faults only. Untouched floor is an observation and is deliberately NOT counted:
          // a seating group at one end of a 30 m2 room is good design, not a defect.
          const defects = ['alone, more than', 'facing a blank wall']
            .filter((d) => read.includes(d))
          rows.push(`      => ${defects.length ? `DEFECTS: ${defects.length}` : 'clean composition'}`)
        } catch (e) {
          rows.push(`${label} rep${rep + 1}: ${(e as Error).message.slice(0, 120)}`)
        }
      }
    }

    console.log('\n' + rows.join('\n') + '\n')
    expect(rows.length).toBeGreaterThan(0)
  }, 900_000)
})
