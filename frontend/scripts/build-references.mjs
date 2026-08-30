/**
 * Turn the reference answer keys into scenes the capture pipeline can render.
 *
 *   node scripts/build-references.mjs --out <dir>
 *
 * The reference image and the answer key come from the same definition, so they cannot drift
 * apart: if a product is swapped in src/eval/references.ts, the picture changes with it.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const OUT = arg('out', 'reference-scenes')
const BASE = arg('base', null)

const assets = JSON.parse(readFileSync('../backend/data/assets.json', 'utf8'))
const byKey = new Map(assets.map((a) => [a.key, a]))

// Parse the reference table out of the TypeScript rather than duplicating it here.
const src = readFileSync('src/eval/references.ts', 'utf8')
const refs = []
for (const m of src.matchAll(/id: '([a-z-]+)',\s*\n\s*note: '([^']+)'/g)) refs.push({ id: m[1], note: m[2] })
const blocks = src.split(/\{\s*\n\s*id: '/).slice(1)
refs.forEach((r, i) => {
  r.slots = [...blocks[i].matchAll(/(sofa|armchair|rug|table|side|tv|lamp): '([^']+)'/g)].map((m) => [m[1], m[2]])
})

const AT = { rug: [3.0, 2.6], sofa: [3.0, 1.05], armchair: [1.25, 2.9], table: [3.0, 2.55], side: [1.3, 1.5], tv: [3.0, 4.72], lamp: [5.5, 1.1] }
const ROT = { rug: 0, sofa: 0, armchair: 90, table: 0, side: 0, tv: 180, lamp: 0 }

const base = JSON.parse(readFileSync(BASE, 'utf8'))
mkdirSync(OUT, { recursive: true })

for (const r of refs) {
  const items = []
  const pieces = []
  let total = 0
  for (const [slot, key] of r.slots) {
    const a = byKey.get(key)
    if (!a) { console.log(`  MISSING ${r.id}: ${key}`); continue }
    items.push({ id: `ref_${items.length}`, type: 'item', assetKey: key, position: AT[slot], rotation: ROT[slot], dimensions: a.dimensions, placedBy: 'wright_ai' })
    pieces.push({ key, name: a.name, at: AT[slot], rot: ROT[slot], w: a.dimensions.width, d: a.dimensions.depth })
    total += a.price_egp || 0
  }
  writeFileSync(`${OUT}/${r.id}.json`, JSON.stringify({ fixture: r.id, model: 'reference', scene: { ...base.scene, items }, pieces, zones: base.zones, walls: base.walls }, null, 1))
  console.log(`${r.id.padEnd(16)} ${String(items.length).padStart(2)} pieces   EGP ${total.toLocaleString().padStart(9)}`)
}
console.log(`\n${refs.length} reference scenes -> ${OUT}`)
