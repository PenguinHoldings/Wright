/**
 * Bake the model library for phones: download each whitelisted Poly Haven glTF (1k), then
 * simplify, Draco-compress and WebP its textures (gltf-transform) into
 * backend/data/library/<id>.glb, which the model route serves before falling back to packing
 * the raw scan. A 96k-polygon plant goes from 6.3 MB to under 1 MB.
 *
 * Usage: node scripts/library-optimize.mjs [id …]   (after scripts/library.mjs)
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const specs = JSON.parse(readFileSync(resolve(root, 'backend', 'data', 'library_models.json'), 'utf8'))
const out = resolve(root, 'backend', 'data', 'library')
mkdirSync(out, { recursive: true })
const only = process.argv.slice(2)
// Big organic meshes (plants, books) simplify hard; furniture keeps more of its shape.
const RATIO = { potted_plant_01: 0.3, potted_plant_02: 0.35, book_encyclopedia_set_01: 0.25, wooden_bowl_01: 0.4, modern_wooden_cabinet: 0.5, Chandelier_01: 0.5, brass_vase_01: 0.5 }

for (const [id, spec] of Object.entries(specs)) {
  if (only.length && !only.includes(id)) continue
  const dir = mkdtempSync(join(tmpdir(), `lib-${id}-`))
  try {
    const gltfPath = join(dir, `${id}.gltf`)
    writeFileSync(gltfPath, Buffer.from(await (await fetch(spec.gltf)).arrayBuffer()))
    for (const [rel, url] of Object.entries(spec.files)) {
      const path = join(dir, rel)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, Buffer.from(await (await fetch(url)).arrayBuffer()))
    }
    const target = resolve(out, `${id}.glb`)
    execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', [
      '-y', '@gltf-transform/cli@4', 'optimize', gltfPath, target,
      '--compress', 'draco', '--texture-compress', 'webp', '--texture-size', '1024',
      '--simplify-ratio', String(RATIO[id] ?? 0.75), '--simplify-error', '0.002',
    ], { stdio: 'pipe', shell: process.platform === 'win32' })
    console.log('✓', id, `${Math.round(statSync(target).size / 1024)} KB`)
  } catch (err) {
    console.error('✗', id, String(err).slice(0, 200))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
