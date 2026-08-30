/**
 * Build the scenes for the orientation batch, through the REAL tool path.
 *
 *   WRIGHT_EVAL_LIVE=1 npx vitest run src/eval/make-facing-fixtures.test.ts
 *   node scripts/capture-scenes.mjs --in facing-check --out facing-shots --view orbit --dolly 3
 *
 * No model is involved: every placement here is issued directly, so the pictures show what the
 * ENGINE does with a heading and nothing else. That is the point — the render convention was
 * mirrored about the east-west axis, so the two chairs at the sides of a table looked right
 * while the ones at the head and foot had their backs turned. If that is fixed, these scenes
 * are correct; if it is not, they are visibly wrong in a way no one can argue about.
 */
import { describe, it, beforeAll } from 'vitest'
import { writeFileSync, mkdirSync } from 'node:fs'
import { LIVE_ENABLED, loadCatalogForEval } from './live'
import { dispatch } from '../scene/mutators'
import { useScene } from '../scene/store'
import { flat } from './fixtures'
import { allAssets } from '../scene/asset-catalog'
import type { ToolCall } from '../resolver/client'

const call = (name: string, args: Record<string, unknown>): ToolCall =>
  ({ name, arguments: args }) as ToolCall

describe.skipIf(!LIVE_ENABLED)('orientation batch', () => {
  beforeAll(async () => { await loadCatalogForEval() }, 30_000)

  it('writes the scenes', () => {
    mkdirSync('facing-check', { recursive: true })
    const cat = allAssets()
    const pick = (re: RegExp) => cat.find((a) => re.test(`${a.key} ${a.name} ${a.category}`))?.key
    /** Biggest asset in a category — a 50x80 mat under a sofa proves nothing. */
    const biggest = (c: string) => cat.filter((a) => a.category === c)
      .sort((x, y) => (y.dimensions.width * y.dimensions.depth) - (x.dimensions.width * x.dimensions.depth))[0]?.key
    const table = pick(/dining_table\./) ?? pick(/table\.dining/)!
    const chair = pick(/dining_chair\./) ?? pick(/^chair\./)!
    const sofa = pick(/^sofa\./)!
    const coffee = pick(/coffee/i) ?? pick(/^table\.ikea_lack/) ?? pick(/^table\./)!
    const rug = biggest('rug')

    // 1 — six chairs round a table. Every chair should face the table.
    useScene.getState().resetToShell?.()
    useScene.setState({ scene: { ...structuredClone(flat()), items: [] } as never })
    // Coordinates, not a waypoint: the point is what the engine does with a HEADING, so the
    // scene must not depend on which waypoints this fixture happens to expose.
    const poly = useScene.getState().scene.zones[0].polygon
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1])
    const mid: [number, number] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    const north = Math.max(...ys)
    let r = dispatch([call('place_object', { asset_key: table, at: { x: mid[0], y: mid[1], rotation: 0 } })])
    console.log('TABLE:', JSON.stringify(r[0]), 'key=', table)
    const tbl = useScene.getState().scene.items.at(-1)
    if (!tbl) throw new Error('no table placed')
    r = dispatch([call('place_object', { asset_key: chair, at: { of: tbl.id, relation: 'around', count: 6 } })])
    console.log('table+chairs:', r[0].ok ? r[0].detail : r[0].error)
    writeFileSync('facing-check/1-chairs-round-a-table.json',
      JSON.stringify({ fixture: 'chairs round a table', scene: useScene.getState().scene }, null, 2))

    // 2 — a sofa against a wall with a coffee table in front of it, and a rug beneath.
    // The sofa must face INTO the room and the coffee table must sit in front of it, not behind.
    useScene.setState({ scene: { ...structuredClone(flat()), items: [] } as never })
    // Against the north wall, facing SOUTH (180) — i.e. into the room. Under the old mirrored
    // convention this rendered facing north, straight into the wall behind it.
    r = dispatch([call('place_object', { asset_key: sofa, at: { x: mid[0], y: north - 0.7, rotation: 180 } })])
    console.log('SOFA:', JSON.stringify(r[0]))
    const sf = useScene.getState().scene.items.at(-1)!
    console.log('sofa:', r[0].detail)
    r = dispatch([call('place_object', { asset_key: coffee, at: { of: sf.id, relation: 'facing', gap: 0.45 } })])
    console.log('coffee table:', r[0].ok ? r[0].detail : r[0].error)
    if (rug) {
      const res = dispatch([call('place_object', { asset_key: rug, at: { of: sf.id, relation: 'facing', gap: 0.1 } })])
      console.log('rug:', res[0].ok ? res[0].detail : res[0].error)
    }
    writeFileSync('facing-check/2-sofa-against-a-wall.json',
      JSON.stringify({ fixture: 'sofa against a wall', scene: useScene.getState().scene }, null, 2))

    console.log('\nwrote facing-check/1-chairs-round-a-table.json, facing-check/2-sofa-against-a-wall.json\n')
  })
})
