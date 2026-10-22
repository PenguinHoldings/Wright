/**
 * The model library: CC0 3D scans from Poly Haven (polyhaven.com, no account, no spend) used
 * where no retailer model exists — styling (plants, vases, bowls) and, per look, illustrative
 * stand-ins for furniture we price but have no real model of (docs/archive/REWORK.md §6).
 *
 * Writes engine/src/library-data.json (dimensions in metres, author, licence, source) and
 * backend/data/library_models.json (the whitelist + glTF URLs the model route packs into GLB).
 * Usage: node scripts/library.mjs
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const IDS = [
  // Styling
  'potted_plant_01', 'potted_plant_02', 'potted_plant_04',
  'ceramic_vase_01', 'ceramic_vase_02', 'ceramic_vase_03', 'ceramic_vase_04', 'antique_ceramic_vase_01', 'brass_vase_01',
  'wooden_bowl_01', 'book_encyclopedia_set_01',
  // Furniture stand-ins
  'ArmChair_01', 'ClassicConsole_01', 'ClassicNightstand_01', 'Chandelier_01',
  'mid_century_lounge_chair', 'modern_arm_chair_01', 'coffee_table_round_01', 'modern_wooden_cabinet', 'modern_ceiling_lamp_01',
]

const models = {}
const backend = {}
for (const id of IDS) {
  const [info, files] = await Promise.all([
    fetch(`https://api.polyhaven.com/info/${id}`).then((r) => r.json()),
    fetch(`https://api.polyhaven.com/files/${id}`).then((r) => r.json()),
  ])
  const g = files.gltf?.['1k']?.gltf
  if (!g) { console.error('✗', id, 'no 1k glTF'); continue }
  // Poly Haven dimensions are Blender millimetres: x = width, y = depth, z = height.
  const [x, y, z] = info.dimensions.map((v) => Math.round(v) / 1000)
  models[id] = { name: info.name, dims: { w: x, d: y, h: z }, author: Object.keys(info.authors ?? {}).join(', '), license: 'CC0', source: `https://polyhaven.com/a/${id}` }
  backend[id] = { gltf: g.url, files: Object.fromEntries(Object.entries(g.include ?? {}).map(([path, f]) => [path, f.url])) }
  console.log('✓', id, x, y, z)
}
writeFileSync(resolve(root, 'engine', 'src', 'library-data.json'), `${JSON.stringify(models, null, 2)}\n`)
writeFileSync(resolve(root, 'backend', 'data', 'library_models.json'), `${JSON.stringify(backend, null, 2)}\n`)
