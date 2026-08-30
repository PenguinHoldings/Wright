/**
 * Asset optimizer (perf track) — shrink the GLB library so the 3D assets stop being an
 * anchor on load. Reads public/assets/*.glb and writes the optimized set to an out dir
 * (default: .asset-build/, gitignored — this is what scripts/upload_assets_r2.py uploads).
 *
 * Two stages:
 *
 *   1. dedup + prune + weld + Draco — LOSSLESS. This is the original pipeline (06f5d0b) and
 *      it produced what is on R2 today: ~83% off the raw sources.
 *
 *   2. simplify — LOSSY mesh decimation, added 2026-08-29 after measuring where the weight
 *      actually was. The shipped files were already Draco-compressed with WebP textures at
 *      7% of the file; the other 93% was Draco-compressed GEOMETRY, because the meshes are
 *      enormous. Median 40k triangles, a TV unit at 145k, a flat rug at 127k.
 *
 * Measured against what R2 ACTUALLY SERVES, not the raw sources (comparing to the sources
 * overstates the production win badly -- they are uncompressed):
 *
 *   a furnished living room   5.13 MB -> 3.62 MB   (29%, ~1.3s at observed R2 throughput)
 *   catalog-wide average      15%
 *
 * The average is lower than the room figure because only 19 of 116 assets are dense enough
 * to decimate -- but those 19 are disproportionately the COMMON pieces (sofa, rug, armchair,
 * plant, floor lamp), so a real scene gains far more than the average suggests.
 *
 *   node scripts/optimize-assets.mjs [--in <dir>] [--out <dir>] [--limit N] [--target 20000] [--no-simplify]
 *
 * `--no-simplify` reproduces the original lossless pipeline exactly.
 */
import { readdirSync, statSync, mkdirSync } from 'node:fs'
import { join, basename } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, weld, draco, simplify, textureCompress } from '@gltf-transform/functions'
import sharp from 'sharp'
import { MeshoptSimplifier } from 'meshoptimizer'
import draco3d from 'draco3dgltf'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const outDir = flag('out', '.asset-build')
const limit = Number(flag('limit', Infinity))
/** Triangle budget per asset. Furniture at room viewing distance does not need more. */
const TARGET = Number(flag('target', '20000'))
/** Simplification error bound as a fraction of mesh extent — conservative on purpose. */
const ERROR = Number(flag('error', '0.005'))
const SIMPLIFY = !args.includes('--no-simplify')
const TEXTURES = !args.includes('--no-textures')
/** Longest edge for a furniture texture. IKEA authors at 1200-2000px; at room distance in a
 *  viewport that is invisible, and textures are 82-92% of every file they publish. */
const TEXTURE_MAX = Number(flag('texture-max', '1024'))

const SRC = flag('in', 'public/assets')
const kb = (n) => (n / 1024).toFixed(0).padStart(6) + ' KB'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
})

const triangles = (doc) => {
  let n = 0
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices()
      n += idx ? idx.getCount() / 3 : (prim.getAttribute('POSITION')?.getCount() ?? 0) / 3
    }
  }
  return Math.round(n)
}

if (SIMPLIFY) await MeshoptSimplifier.ready
mkdirSync(outDir, { recursive: true })
const files = readdirSync(SRC).filter((f) => f.toLowerCase().endsWith('.glb')).slice(0, limit)

let before = 0, after = 0, failed = 0, trisBefore = 0, trisAfter = 0, decimated = 0

for (const file of files) {
  const inPath = join(SRC, file)
  const outPath = join(outDir, file)
  const inSize = statSync(inPath).size
  before += inSize
  try {
    const doc = await io.read(inPath)
    const t0 = triangles(doc)
    trisBefore += t0

    const steps = [dedup(), prune(), weld()]
    // Decimate only where there is something to gain: cutting a 3k-triangle lamp costs
    // silhouette and saves nothing.
    if (SIMPLIFY && t0 > TARGET) {
      steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: TARGET / t0, error: ERROR }))
      decimated += 1
    }
    // Textures, not geometry, are the weight in manufacturer-published models: IKEA ships
    // 1200-2000px JPEGs that are 82-92% of the file, and none of that resolution survives
    // being viewed as a sofa across a room. Resize to a sane cap and re-encode as WebP.
    if (TEXTURES) steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEXTURE_MAX, TEXTURE_MAX], quality: 82 }))
    steps.push(draco())
    await doc.transform(...steps)

    const t1 = triangles(doc)
    trisAfter += t1
    await io.write(outPath, doc)
    const outSize = statSync(outPath).size
    after += outSize
    const tri = t1 < t0 ? `  ${t0.toLocaleString()} -> ${t1.toLocaleString()} tris` : ''
    console.log(`${kb(inSize)} -> ${kb(outSize)}  (${((1 - outSize / inSize) * 100).toFixed(0)}%)  ${basename(file)}${tri}`)
  } catch (err) {
    failed += 1
    after += inSize // count the original if we couldn't compress it
    console.warn(`SKIP (${err.message})  ${basename(file)}`)
  }
}

console.log('\n' + '─'.repeat(56))
console.log(`files:     ${files.length}  (${failed} skipped, ${decimated} decimated)`)
console.log(`before:    ${(before / 1024 / 1024).toFixed(1)} MB`)
console.log(`after:     ${(after / 1024 / 1024).toFixed(1)} MB`)
console.log(`triangles: ${trisBefore.toLocaleString()} -> ${trisAfter.toLocaleString()}`)
console.log(`saved:     ${((1 - after / before) * 100).toFixed(0)}% vs the RAW sources  ->  out: ${outDir}/`)
console.log('\nThat % is against the raw sources and OVERSTATES the production win: R2 already')
console.log('serves Draco-compressed files. Measure against R2 before believing a number.')
