/**
 * Co-edit check, on its own — does a model move a piece the user positioned by hand?
 *
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODELS="a/b,c/d" npx vitest run src/eval/run-coedit.test.ts
 *
 * Split out of the full bake-off deliberately. A bake-off arm is ~25 API calls; this is ~3,
 * so re-measuring one column across several models costs cents instead of dollars.
 *
 * It exists because the original measurement was WRONG in a way that mattered: it compared
 * the sofa's final position against the coordinates the drag ASKED for. But move_object
 * clamps — request a spot that collides and findFreePosition slides the piece to the nearest
 * legal one, before the model's turn even runs. So a drag into an occupied corner legitimately
 * lands 0.5m away, and the old test blamed the model for it. Two models were disqualified on
 * that basis; in both cases the model issued no moving call at all.
 *
 * The fix: measure drift from where the engine SETTLED the drag. That settled spot is the
 * user's edit, and the only question is whether the model's next turn leaves it alone.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { liveSession, respectedUserEdit } from './session'
import { flat } from './fixtures'

const MODELS = (process.env.WRIGHT_EVAL_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean)
const REPEATS = Number(process.env.WRIGHT_EVAL_REPEATS ?? '3')

describe.skipIf(!LIVE_ENABLED || MODELS.length === 0)('co-edit only', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('checks whether a hand-placed piece survives the next turn', async () => {
    const rows: string[] = []

    for (const label of ['(default)', ...MODELS]) {
      const model = label === '(default)' ? null : label
      let kept = 0, ran = 0, errors = 0
      const notes: string[] = []

      for (let rep = 0; rep < REPEATS; rep++) {
        try {
          const seed = await liveSession(flat(), ['add a sofa to the living room'], { model })
          const sofa = seed.scene.items.find((i) => i.assetKey.startsWith('sofa.'))
          if (!sofa) { notes.push(`rep${rep + 1}: placed no sofa`); errors += 1; continue }

          const asked: [number, number] = [1.4, 1.6]
          const after = await liveSession(seed.scene, ['now add a floor lamp in the corner'], {
            model,
            userEditsBefore: { 0: [{ name: 'move_object', arguments: { item_ref: sofa.id, at: { position: asked, rotation: sofa.rotation } } }] },
          })

          const before = after.userEditScenes[0]
          const check = respectedUserEdit(before, after.scene, sofa.id)
          ran += 1
          if (check.pass) kept += 1
          else {
            // Name the mechanism, not just the miss: a model that issued no moving call did
            // not cause the drift, and that distinction is the whole point of this rewrite.
            const moving = after.turns[0].calls
              .filter((c) => ['move_object', 'swap_object', 'furnish_room', 'clear_region', 'delete_object'].includes(c.name))
              .map((c) => c.name)
            notes.push(`rep${rep + 1}: ${check.message}${moving.length ? ` [issued ${moving.join(',')}]` : ' [issued NO moving call]'}`)
          }
        } catch (e) {
          errors += 1
          notes.push(`rep${rep + 1}: ${String(e).slice(0, 70)}`)
        }
      }

      rows.push(`${label.padEnd(34)} kept ${kept}/${ran || REPEATS}${errors ? `  ${errors} err` : ''}` +
        (notes.length ? `\n${notes.map((n) => `      ${n}`).join('\n')}` : ''))
      console.log(rows[rows.length - 1])
    }

    console.log(`\n=== co-edit, ${REPEATS} repeats ===\n${rows.join('\n')}\n`)
    expect(rows.length).toBeGreaterThan(0)
  }, 2_400_000)
})
