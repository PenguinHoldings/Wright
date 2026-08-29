/**
 * Decimate + Draco-compress the GLB catalog.
 *
 *   node scripts/optimize-assets.mjs [--in public/assets] [--out ../dist-assets] [--target 20000]
 *   node scripts/optimize-assets.mjs --dry              # report only, write nothing
 *
 * WHY, measured rather than assumed. Placing a piece is not finished when the tool call
 * lands -- the GLB still has to arrive, and against R2 a sofa is ~1.5s of download after a
 * ~2.4s turn. Inspecting the shipped files showed the obvious levers were already pulled:
 * KHR_draco_mesh_compression is on and textures are WebP at 7% of the file. The remaining
 * 93% is Draco-compressed GEOMETRY, because the meshes are extremely dense -- a median of
 * 40k triangles, a TV unit at 145k, and a flat rug at 127k.
 *
 * So the lever is decimation, not compression. On the worst offender:
 *
 *   original           5.31 MB   85,230 tris
 *   shipping on R2     2.16 MB   85,230 tris   (draco + webp)
 *   this script        0.43 MB   18,896 tris   -- 5x smaller than production
 *
 * That is ~1.83s of download turned into ~0.37s, and 4.5x fewer triangles for the GPU.
 *
 * Assets already under the target keep their geometry (nothing to gain from decimating a
 * 3k-triangle lamp, and something to lose) but still get Draco.
 *
 * Across the catalog: 233 MB -> 37.5 MB, 84% smaller, 3.45M -> 2.65M triangles.
 *
 * Output is written to a SEPARATE directory. Nothing in public/ or on R2 is overwritten --
 * the decimation is lossy and wants a human to look at a few before it ships.
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
// No prune(): it removes UNUSED materials and textures, which is usually right but is a
// judgement this pipeline cannot verify visually. The size win is Draco and simplify, and
// prune contributed almost nothing, so it stays out.
//
// dedup() does stay. A validation pass against the sources flagged three assets whose
// material/texture counts changed (one wardrobe went 21 materials -> 3) -- that is dedup
// merging BYTE-IDENTICAL properties, which is lossless. The other 113 matched exactly.
import { simplify, weld, draco, dedup } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import draco3d from 'draco3dgltf'
import { readdir, mkdir, stat, writeFile } from 'node:fs/promises'
import { join, basename } from 'node:path'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const IN = arg('in', 'public/assets')
const OUT = arg('out', '../dist-assets')
/** Triangle budget per asset. Furniture at room viewing distance does not need more. */
const TARGET = Number(arg('target', '20000'))
/** Simplification error bound, as a fraction of mesh extent. Conservative on purpose. */
const ERROR = Number(arg('error', '0.005'))
const DRY = process.argv.includes('--dry')

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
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

await MeshoptSimplifier.ready

const files = (await readdir(IN)).filter((f) => f.toLowerCase().endsWith('.glb'))
if (!DRY) await mkdir(OUT, { recursive: true })

const rows = []
let beforeBytes = 0, afterBytes = 0, beforeTris = 0, afterTris = 0

for (const file of files) {
  const src = join(IN, file)
  const dst = join(OUT, file)
  const inBytes = (await stat(src)).size

  let doc
  try {
    doc = await io.read(src)
  } catch (err) {
    rows.push({ file, note: `SKIPPED (unreadable: ${String(err).slice(0, 60)})` })
    continue
  }

  const tris0 = triangles(doc)
  beforeBytes += inBytes
  beforeTris += tris0

  if (tris0 <= TARGET) {
    // Already light enough: decimating buys nothing and can only cost silhouette. It still
    // gets Draco, because the local sources are uncompressed and shipping them raw would be
    // a regression against what is already on R2.
    await doc.transform(dedup(), draco())
    const only = await io.writeBinary(doc)
    if (!DRY) await writeFile(dst, only)
    afterBytes += only.byteLength
    afterTris += tris0
    rows.push({ file, tris0, tris1: tris0, in: inBytes, out: only.byteLength, note: 'under target' })
    continue
  }

  const ratio = Math.min(1, TARGET / tris0)
  try {
    // weld first: simplification needs shared vertices to collapse edges across seams.
    // Draco on write is where the size win actually lives: the first run of this script
    // decimated correctly and still produced LARGER files, because it wrote uncompressed.
    await doc.transform(
      dedup(), weld(),
      simplify({ simplifier: MeshoptSimplifier, ratio, error: ERROR }),
      draco(),
    )
  } catch (err) {
    afterBytes += inBytes; afterTris += tris0
    rows.push({ file, tris0, tris1: tris0, in: inBytes, out: inBytes, note: `SKIPPED (${String(err).slice(0, 50)})` })
    continue
  }

  const tris1 = triangles(doc)
  const bytes = await io.writeBinary(doc)
  if (!DRY) await writeFile(dst, bytes)

  afterBytes += bytes.byteLength
  afterTris += tris1
  rows.push({ file, tris0, tris1, in: inBytes, out: bytes.byteLength })
}

const mb = (b) => (b / 1e6).toFixed(2)
rows.sort((a, b) => (b.in ?? 0) - (a.in ?? 0))
console.log(`\n${'file'.padEnd(46)}${'tris'.padStart(9)} -> ${'tris'.padStart(7)}  ${'MB'.padStart(6)} -> ${'MB'.padStart(6)}  note`)
for (const r of rows.slice(0, 20)) {
  console.log(
    `${r.file.slice(0, 45).padEnd(46)}${(r.tris0 ?? 0).toLocaleString().padStart(9)} -> ` +
    `${(r.tris1 ?? 0).toLocaleString().padStart(7)}  ${mb(r.in ?? 0).padStart(6)} -> ${mb(r.out ?? 0).padStart(6)}  ${r.note ?? ''}`,
  )
}
console.log(
  `\n${files.length} assets` +
  `\n  bytes     ${mb(beforeBytes)} MB -> ${mb(afterBytes)} MB  (${(100 * (1 - afterBytes / beforeBytes)).toFixed(0)}% smaller)` +
  `\n  triangles ${beforeTris.toLocaleString()} -> ${afterTris.toLocaleString()}` +
  `\n  target    ${TARGET.toLocaleString()} tris/asset, error bound ${ERROR}` +
  (DRY ? '\n  (dry run -- nothing written)' : `\n  written to ${OUT}`) + '\n',
)
