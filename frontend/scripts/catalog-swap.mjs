/**
 * Replace the asset catalogue with the manufacturer-sourced one.
 *
 *   node scripts/catalog-swap.mjs --new ikea-catalog.json [--apply]
 *
 * Prints the diff by default; --apply writes backend/data/assets.json and keeps a timestamped
 * backup beside it.
 *
 * REPLACE, NOT EXTEND. Dropping nine real assets into a catalogue of 121 moved nothing: the
 * model picked them twice in 39 placements, because the generated meshes carry descriptive
 * keys (sofa.white_linen) that read as design language while a real product key reads as
 * nothing. As long as both are on the list the invented pieces win, so the invented pieces go.
 *
 * The exception is a category the real set cannot fill -- the pricebook scrape never covered
 * decor, so there are no plants or vases to buy. Those entries are kept until the sourcing
 * scrape reaches those categories, and they are the honest remaining gap.
 */
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const NEW = arg('new', 'ikea-catalog.json')
const TARGET = '../backend/data/assets.json'
const APPLY = process.argv.includes('--apply')

const old = JSON.parse(readFileSync(TARGET, 'utf8'))
const next = JSON.parse(readFileSync(NEW, 'utf8'))
const covered = new Set(next.map((a) => a.category))
const kept = old.filter((a) => !covered.has(a.category) && !/ikea_/.test(a.key))
const merged = [...next, ...kept]

const count = (list) => list.reduce((m, a) => (m[a.category] = (m[a.category] || 0) + 1, m), {})
const before = count(old), after = count(merged)
const cats = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()

console.log('category           before   after')
for (const c of cats) {
  const b = before[c] || 0, a = after[c] || 0
  const note = a === 0 ? '  DROPPED' : kept.some((k) => k.category === c) ? '  (kept: no real products sourced)' : ''
  console.log(`  ${c.padEnd(16)} ${String(b).padStart(5)} ${String(a).padStart(7)}${note}`)
}
const priced = merged.filter((a) => a.price_egp).length
const sourced = merged.filter((a) => a.source).length
console.log(`\n  assets     ${old.length} -> ${merged.length}`)
console.log(`  priced     ${old.filter((a) => a.price_egp).length} -> ${priced}`)
console.log(`  provenance ${old.filter((a) => a.source).length} -> ${sourced}`)
console.log(`  kept from the old set: ${kept.length}  (${[...new Set(kept.map((k) => k.category))].join(', ') || 'none'})`)

if (APPLY) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  copyFileSync(TARGET, `${TARGET}.${stamp}.bak`)
  writeFileSync(TARGET, JSON.stringify(merged, null, 2) + '\n')
  console.log(`\napplied -> backend/data/assets.json  (backup: assets.json.${stamp}.bak)`)
} else {
  console.log('\ndry run — pass --apply to write it')
}
