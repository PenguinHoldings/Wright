/**
 * Asset optimizer (perf track) — Draco-compress the GLB library so the 3D assets stop being
 * a ~1.2 GB anchor on load. Reads public/assets/*.glb, applies dedup + prune + weld + Draco
 * geometry compression, and writes the optimized set to an out dir (default: .asset-build/,
 * gitignored). Prints a per-file and total before/after so the win is measurable.
 *
 * This produces the CDN-bound assets; it does NOT touch the live app. Serving them also needs
 * the DRACO loader wired into the viewport (a live-verified step) — see DEPLOY.md.
 *
 *   node scripts/optimize-assets.mjs [--out <dir>] [--limit N]
 */
import { readdirSync, statSync, mkdirSync } from 'node:fs'
import { join, basename } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, weld, draco } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'

const args = process.argv.slice(2)
const outDir = (() => {
  const i = args.indexOf('--out')
  return i >= 0 ? args[i + 1] : '.asset-build'
})()
const limit = (() => {
  const i = args.indexOf('--limit')
  return i >= 0 ? Number(args[i + 1]) : Infinity
})()

const SRC = 'public/assets'
const kb = (n) => (n / 1024).toFixed(0).padStart(6) + ' KB'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
})

mkdirSync(outDir, { recursive: true })
const files = readdirSync(SRC).filter((f) => f.toLowerCase().endsWith('.glb')).slice(0, limit)

let before = 0
let after = 0
let failed = 0

for (const file of files) {
  const inPath = join(SRC, file)
  const outPath = join(outDir, file)
  const inSize = statSync(inPath).size
  before += inSize
  try {
    const doc = await io.read(inPath)
    await doc.transform(dedup(), prune(), weld(), draco())
    await io.write(outPath, doc)
    const outSize = statSync(outPath).size
    after += outSize
    console.log(`${kb(inSize)} -> ${kb(outSize)}  (${((1 - outSize / inSize) * 100).toFixed(0)}% )  ${basename(file)}`)
  } catch (err) {
    failed += 1
    after += inSize // count the original if we couldn't compress it
    console.warn(`SKIP (${err.message})  ${basename(file)}`)
  }
}

console.log('\n' + '─'.repeat(48))
console.log(`files:   ${files.length}  (${failed} skipped)`)
console.log(`before:  ${(before / 1024 / 1024).toFixed(1)} MB`)
console.log(`after:   ${(after / 1024 / 1024).toFixed(1)} MB`)
console.log(`saved:   ${((1 - after / before) * 100).toFixed(0)}%  ->  out: ${outDir}/`)
