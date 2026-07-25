/**
 * Fetch CC0 models from Poly Haven and pack them into single-file GLBs under public/assets/.
 *
 * Poly Haven ships models as .gltf + external .bin + texture JPGs; this downloads the set at
 * the requested texture resolution (default 1k — furniture at room viewing distance doesn't
 * need more, and it keeps each packed GLB ~1-2 MB), packs it with gltf-transform, and prints
 * the real-world bounding box (Poly Haven models are authored at true scale) so the catalog
 * entry's dimensions can be copied verbatim.
 *
 * Usage (from frontend/):
 *   node scripts/fetch-polyhaven.mjs dining_table dining_chair_02 [--res 1k]
 */
import { NodeIO, getBounds } from '@gltf-transform/core'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const ids = args.filter((a) => !a.startsWith('--'))
const resIdx = args.indexOf('--res')
const res = resIdx >= 0 ? args[resIdx + 1] : '1k'
if (ids.length === 0) {
  console.error('Usage: node scripts/fetch-polyhaven.mjs <asset_id> [<asset_id>…] [--res 1k|2k]')
  process.exit(1)
}

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = resolve(frontendRoot, 'public', 'assets')
const io = new NodeIO()

async function download(url, dest) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status} ${url}`)
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, Buffer.from(await r.arrayBuffer()))
}

for (const id of ids) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json()
  const entry = files?.gltf?.[res]?.gltf
  if (!entry) {
    console.error(`✗ ${id}: no gltf at ${res} (keys: ${Object.keys(files?.gltf ?? {}).join(', ')})`)
    continue
  }
  const tmp = resolve(frontendRoot, `.ph-tmp-${id}`)
  try {
    const gltfPath = join(tmp, `${id}.gltf`)
    await download(entry.url, gltfPath)
    for (const [rel, f] of Object.entries(entry.include ?? {})) await download(f.url, join(tmp, rel))
    const doc = await io.read(gltfPath)
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]
    const b = getBounds(scene)
    const out = join(outDir, `ph_${id}.glb`)
    await io.write(out, doc)
    const dims = {
      width: +(b.max[0] - b.min[0]).toFixed(3),
      depth: +(b.max[2] - b.min[2]).toFixed(3),
      height: +(b.max[1] - b.min[1]).toFixed(3),
    }
    console.log(`✓ ${id} → public/assets/ph_${id}.glb  dims(m): ${JSON.stringify(dims)}`)
  } catch (e) {
    console.error(`✗ ${id}: ${e.message}`)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}
