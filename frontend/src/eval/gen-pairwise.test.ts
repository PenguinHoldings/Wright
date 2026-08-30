/**
 * Generate the scenes for the pairwise design comparison.
 *
 *   WRIGHT_EVAL_LIVE=1 WRIGHT_EVAL_MODELS="a/b,c/d" npx vitest run src/eval/gen-pairwise.test.ts
 *
 * This is the GENERATION half only — it spends OpenRouter tokens, never FAL. Each fixture is
 * run as a real multi-turn session against each model, and the finished scene is written to
 * disk along with the render description and a piece list. Rendering and judging happen
 * afterwards, so an expensive mistake here costs cents rather than image credits.
 *
 * Half the fixtures attach a REFERENCE IMAGE from the bundled set. Interior design is
 * image-led and the product's premise is that people pin references, so a comparison that
 * only ever sent text would be measuring the wrong thing.
 *
 * Output: scratchpad/pairwise/<fixture>__<model>.json
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { agenticTurn } from './session'
import { flat } from './fixtures'
import { REFERENCES, CONTROL_BRIEF } from './references'
import { useScene } from '../scene/store'
import { useEditMemory } from '../scene/edit-memory'
import { useSelection } from '../scene/selection'
import { useUndoStack } from '../scene/undo-stack'
import { useShopDrawer } from '../sourcing/shop-drawer-store'
import { renderDescription } from '../scene/serialize'
import { getAsset } from '../scene/asset-catalog'
import { checkInvariants } from './invariants'

const MODELS = (process.env.WRIGHT_EVAL_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean)
const OUT = process.env.WRIGHT_EVAL_OUT ?? 'pairwise'
const REF_DIR = 'public/refs/looks'

const dataUri = (file: string) =>
  `data:image/jpeg;base64,${readFileSync(join(REF_DIR, file)).toString('base64')}`

/**
 * The fixtures ARE the reference set — one per curated photo, plus a no-reference control.
 *
 * The control is not optional. Its score is the chance level: what the model lands on by
 * picking sensible furniture without ever seeing the picture. A reference that does not beat
 * its own control is not being followed, however good the raw number looks.
 */
const FIXTURES: { id: string; briefs: string[]; ref?: string }[] = [
  ...REFERENCES.map((r) => ({ id: r.id, ref: r.image.split('/').pop()!, briefs: [r.brief, r.followUp] })),
  { id: 'control-no-reference', briefs: [CONTROL_BRIEF, 'add a rug under the seating'] },
]

describe.skipIf(!LIVE_ENABLED || MODELS.length === 0)('pairwise generation', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('runs every fixture against every model and saves the scenes', async () => {
    mkdirSync(OUT, { recursive: true })
    const summary: string[] = []

    for (const model of MODELS) {
      for (const f of FIXTURES) {
        // FULL reset between fixtures. The scene alone is not enough: the tools also write to
        // selection, the undo stack and the budget, and those carry over. A stale SELECTION is
        // the dangerous one -- item_ref resolves "this one" against it, so a leftover from the
        // previous fixture can silently redirect an edit. A stale BUDGET would make every
        // fixture after budget-living behave as though a target were still in force.
        useScene.setState({ scene: flat() })
        useEditMemory.getState().clear()
        useSelection.getState().clear()
        useUndoStack.getState().clear()
        useShopDrawer.getState().setBudget(null)
        const convo: unknown[] = []
        let calls = 0
        let failed: string | null = null
        const turns: { rounds: number; converged: boolean; selfCorrected: boolean; ms: number }[] = []
        const madeCalls: { turn: number; name: string; args: unknown }[] = []

        for (let i = 0; i < f.briefs.length; i++) {
          // The reference rides the FIRST brief, then stays in history — the same way the
          // app now carries it, so later turns are still anchored on it.
          const content = i === 0 && f.ref
            ? [{ type: 'text', text: f.briefs[i] }, { type: 'image_url', image_url: { url: dataUri(f.ref) } }]
            : f.briefs[i]

          // The FULL agentic loop, not a single round-trip. This used to call streamOnce once
          // per brief and push only the assistant message back, which made the harness a
          // different product from the one we ship: the model got one shot, never saw a tool
          // result, and never saw place_object REFUSE an unknown asset key, so it could not
          // continue furnishing and could not self-correct. Any model comparison run that way
          // ranks one-shot output, and "the room is half empty" measures the harness rather
          // than the model. agenticTurn mirrors ChatPanel exactly, MAX_ITERS and stopping
          // condition included.
          const t = await agenticTurn(content as unknown as string, convo, { model })
          turns.push({ rounds: t.rounds.length, converged: t.converged, selfCorrected: t.selfCorrected, ms: t.ms })
          // Keep the CALLS, not just their count. Without them a failing score can only be
          // guessed at: "the reference was ignored" and "the reference was read but the role
          // was left for the compiler to fill" look identical from the finished scene, and
          // they need opposite fixes.
          madeCalls.push(...t.calls.map((c) => ({ turn: i, name: c.name, args: c.arguments })))
          calls += t.calls.length
          if (t.error) { failed = t.error; break }
        }

        const scene = useScene.getState().scene
        const pieces = scene.items.map((it) => ({
          key: it.assetKey,
          name: getAsset(it.assetKey)?.name ?? it.assetKey,
          at: [Number(it.position[0].toFixed(2)), Number(it.position[1].toFixed(2))],
          rot: it.rotation,
          w: it.dimensions.width, d: it.dimensions.depth,
        }))
        const rec = {
          fixture: f.id, model, ref: f.ref ?? null, briefs: f.briefs,
          // The full IR: scripts/capture-scenes.mjs seeds this straight into the app's own
          // persistence key so the browser boots the exact design that was generated.
          scene,
          error: failed, toolCalls: calls,
          madeCalls,
          turns,
          rounds: turns.reduce((n, t) => n + t.rounds, 0),
          converged: turns.every((t) => t.converged),
          selfCorrected: turns.some((t) => t.selfCorrected),
          ms: turns.reduce((n, t) => n + t.ms, 0),
          description: renderDescription(scene),
          pieces,
          zones: scene.zones.map((z) => ({ name: z.name, floor: z.floorMaterial?.name, polygon: z.polygon })),
          walls: scene.walls.map((w) => ({ id: w.id, start: w.start, end: w.end, material: w.material?.name })),
          violations: checkInvariants(scene).map((v) => v.detail),
        }
        // Sanitise the COLON as well as the slash. On Windows "inkling:free.json" names an
        // NTFS alternate data stream rather than a file, so every record for a tagged model
        // (:free, :batch, :nitro) was written into a hidden stream on a zero-byte file and
        // silently vanished from the scorecard.
        const file = `${f.id}__${model.replace(/[/:]/g, '-')}.json`
        writeFileSync(join(OUT, file), JSON.stringify(rec, null, 1))
        summary.push(`${f.id.padEnd(16)} ${model.padEnd(26)} ${String(pieces.length).padStart(2)} pieces  ${calls} calls  ${turns.reduce((n, t) => n + t.rounds, 0)} rounds${failed ? `  FAILED: ${failed}` : ''}`)
        console.log(summary[summary.length - 1])
      }
    }

    console.log(`\n=== generated ${summary.length} scenes into ${OUT}/ ===\n${summary.join('\n')}\n`)
    expect(summary.length).toBe(MODELS.length * FIXTURES.length)
  }, 3_600_000)
})
