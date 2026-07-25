/**
 * Batch GLB optimizer — the step every new asset must pass through before it ships.
 *
 * Why this exists: the SAM 3D batch (scripts/batch_gen_assets.py) wrote its meshes
 * straight into public/assets/ without optimizing, so 56 products landed at 13-33 MB
 * each and the folder reached 597 MB. Every one of those bytes is paid on download, on
 * decode, in VRAM, and again on every raycast and shadow pass — a furnish call that
 * places twenty products was pulling hundreds of megabytes. The earlier hand-run pass
 * took the legacy assets 165 MB -> 29 MB with these same settings.
 *
 * What it does, per file: dedupe, prune unused nodes/materials, weld vertices, simplify
 * meshes (error 2e-4 — visually lossless at furniture scale), flatten + join draw calls,
 * then re-encode every texture to WebP capped at 1024px. Rewrites in place, and skips
 * files it has already processed unless --force is passed.
 *
 * Usage (from frontend/):
 *   node scripts/optimize-assets.mjs                    # every GLB in public/assets
 *   node scripts/optimize-assets.mjs --dry-run          # report sizes, change nothing
 *   node scripts/optimize-assets.mjs sofa.glb rug.glb   # named files only
 *   node scripts/optimize-assets.mjs --force            # re-run on already-small files
 *
 * Originals are copied to public/assets/.pre-optimize/ on first run so a bad simplify
 * is always recoverable. That directory is gitignored.
 */
import { readdir, mkdir, copyFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import {
  dedup, prune, weld, simplify, normals, flatten, join, textureCompress, resample,
} from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const ASSET_DIR = path.resolve('public/assets')
const BACKUP_DIR = path.join(ASSET_DIR, '.pre-optimize')

// Files already at or under this size are assumed optimized (the legacy pass left
// everything under ~4 MB). --force overrides.
const SKIP_UNDER_BYTES = 5 * 1024 * 1024

// What SAM 3D actually hands back: POSITION + COLOR_0, no NORMAL, no UV, no material —
// roughly 845k triangles for a table lamp, with appearance carried entirely in per-vertex
// colour. Two consequences drive the settings below. First, a uniform simplify ratio is
// meaningless across a catalogue, so we solve for a per-file ratio that lands on a
// triangle budget instead. Second, with no NORMAL attribute three.js flat-shades every
// face, which is what makes the furniture read as faceted plastic in the viewport, so we
// compute normals after simplifying. Note that per-vertex colour is nearly unique per
// vertex, so weld() can almost never merge anything here — expect unindexed output.
const TARGET_TRIS = 40_000

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const force = args.includes('--force')
const named = args.filter((a) => !a.startsWith('--'))

const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1)

function countTris(doc) {
  let tris = 0
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices()
      // SAM 3D meshes come back unindexed, so fall back to the position count.
      tris += indices ? indices.getCount() / 3 : prim.getAttribute('POSITION').getCount() / 3
    }
  }
  return Math.round(tris)
}

async function optimize(file) {
  const src = path.join(ASSET_DIR, file)
  const before = (await stat(src)).size

  if (before <= SKIP_UNDER_BYTES && !force) {
    return { file, before, after: before, skipped: true }
  }
  if (dryRun) return { file, before, after: before, dryRun: true }

  // Keep an escape hatch before the first destructive write.
  await mkdir(BACKUP_DIR, { recursive: true })
  const backup = path.join(BACKUP_DIR, file)
  if (!existsSync(backup)) await copyFile(src, backup)

  // ALL_EXTENSIONS so already-WebP GLBs round-trip instead of throwing on an
  // unregistered extension (the lesson from import-asset.mjs).
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.read(src)

  await doc.transform(dedup(), flatten(), join(), weld())

  const trisBefore = countTris(doc)
  const ratio = Math.min(1, TARGET_TRIS / Math.max(trisBefore, 1))

  await doc.transform(
    simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.05 }),
    // After simplify, so normals describe the shipped geometry rather than the dense
    // original. This is what stops three.js flat-shading the mesh.
    normals({ overwrite: true }),
    resample(),
    prune({ keepAttributes: false, keepLeaves: false }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024] }),
  )

  await io.write(src, doc)
  const after = (await stat(src)).size
  return { file, before, after, trisBefore, trisAfter: countTris(doc) }
}

const all = (await readdir(ASSET_DIR)).filter((f) => f.toLowerCase().endsWith('.glb'))
const targets = named.length ? named.filter((f) => all.includes(f)) : all

if (named.length && targets.length !== named.length) {
  const missing = named.filter((f) => !all.includes(f))
  console.error(`Not found in public/assets: ${missing.join(', ')}`)
  process.exit(1)
}

console.log(`${targets.length} GLB(s)${dryRun ? ' — dry run' : ''}\n`)

let totalBefore = 0
let totalAfter = 0
let failed = 0

for (const file of targets) {
  try {
    const r = await optimize(file)
    totalBefore += r.before
    totalAfter += r.after
    if (r.skipped) console.log(`  skip  ${file} (${mb(r.before)} MB, already small)`)
    else if (r.dryRun) console.log(`  would ${file} (${mb(r.before)} MB)`)
    else {
      const cut = (100 * (1 - r.after / r.before)).toFixed(0)
      const tris = `${(r.trisBefore / 1000).toFixed(0)}k -> ${(r.trisAfter / 1000).toFixed(0)}k tris`
      console.log(`  ok    ${file}  ${mb(r.before)} -> ${mb(r.after)} MB  (-${cut}%)  ${tris}`)
    }
  } catch (err) {
    failed++
    console.error(`  FAIL  ${file}: ${err.message}`)
  }
}

console.log(`\nTotal ${mb(totalBefore)} MB -> ${mb(totalAfter)} MB`)
if (failed) console.log(`${failed} file(s) failed — originals untouched in .pre-optimize/`)
