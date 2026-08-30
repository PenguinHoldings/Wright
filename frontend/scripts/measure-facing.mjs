/**
 * Which way does each seat's MESH actually face?
 *
 * The scene IR stores a rotation in degrees and the viewport renders
 * `item.rotation + asset.transform.rotationY`. That offset is currently set by exactly one
 * rule in ikea-build.mjs: 90° when the bounding box is swapped versus the title's stated
 * width × depth. That corrects the FOOTPRINT. It says nothing about facing — a chair modelled
 * back-to-front has an identical bounding box — so facing has never been calibrated at all.
 *
 * Which means a chair can be turned exactly toward a table in the IR and render with its back
 * to it, and no amount of model reasoning can fix that.
 *
 * HOW FACING IS MEASURED. A seat's backrest is its tall part. Take the vertices in the upper
 * band of the mesh, take their centroid in plan, and compare it with the centroid of the whole
 * footprint: the offset points BACKWARD, so forward is its opposite. For a piece with a clear
 * backrest this is unambiguous; where the two centroids nearly coincide (a stool, a round
 * table) the answer is reported as UNCLEAR rather than guessed.
 *
 *   node scripts/measure-facing.mjs [category-substring]
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco3d from 'draco3dgltf'
import { MeshoptDecoder } from 'meshoptimizer'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const CATALOG = resolve('../backend/data/assets.json')
const filter = (process.argv[2] ?? 'chair').toLowerCase()

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'meshopt.decoder': MeshoptDecoder,
  })

/** Every vertex position in the file, in world axes, with the node transforms applied. */
function worldPositions(doc) {
  const out = []
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]
  const walk = (node, parent) => {
    const m = node.getWorldMatrix ? node.getWorldMatrix() : null
    const mesh = node.getMesh?.()
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION')
        if (!pos) continue
        for (let i = 0; i < pos.getCount(); i++) {
          const v = [0, 0, 0]
          pos.getElement(i, v)
          if (m) {
            const x = v[0], y = v[1], z = v[2]
            out.push([
              m[0] * x + m[4] * y + m[8] * z + m[12],
              m[1] * x + m[5] * y + m[9] * z + m[13],
              m[2] * x + m[6] * y + m[10] * z + m[14],
            ])
          } else out.push(v.slice())
        }
      }
    }
    for (const child of node.listChildren()) walk(child, node)
  }
  for (const node of scene.listChildren()) walk(node, null)
  return out
}

/**
 * The mesh's forward heading in degrees (0 = +Z, matching a scene rotation of 0 before any
 * offset), plus how confident the read is.
 */
function facingOf(points) {
  if (points.length < 24) return null
  const ys = points.map((p) => p[1])
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const h = maxY - minY
  if (h <= 0.01) return null

  const all = points
  const upper = points.filter((p) => p[1] > minY + h * 0.62)
  if (upper.length < 8) return null

  const mean = (arr, i) => arr.reduce((s, p) => s + p[i], 0) / arr.length
  const cx = mean(all, 0), cz = mean(all, 2)
  const ux = mean(upper, 0), uz = mean(upper, 2)

  // The backrest sits behind the seat, so forward is the opposite of (upper - centre).
  const bx = ux - cx, bz = uz - cz
  const xs = all.map((p) => p[0]), zs = all.map((p) => p[2])
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) || 1
  const offset = Math.hypot(bx, bz) / span            // how decisively the mass sits to one side

  const heading = (Math.atan2(-bx, -bz) * 180) / Math.PI
  return { heading, offset }
}

const assets = JSON.parse(readFileSync(CATALOG, 'utf8'))
const list = (Array.isArray(assets) ? assets : assets.assets ?? [])
  .filter((a) => `${a.category} ${a.key}`.toLowerCase().includes(filter))

console.log(`\n${list.length} assets matching "${filter}"\n`)
const rows = []
for (const a of list) {
  const path = resolve('public' + a.glb_url.replace(/^\/+/, '/'))
  if (!existsSync(path)) { rows.push([a.key, 'MISSING FILE', '', '']); continue }
  try {
    const doc = await io.read(path)
    const f = facingOf(worldPositions(doc))
    if (!f) { rows.push([a.key, 'no read', '', String(a.transform?.rotationY ?? 0)]); continue }
    const snapped = Math.round(f.heading / 90) * 90
    rows.push([
      a.key,
      f.offset < 0.06 ? 'UNCLEAR' : `${((snapped % 360) + 360) % 360}°`,
      f.offset.toFixed(3),
      String(a.transform?.rotationY ?? 0),
    ])
  } catch (e) {
    rows.push([a.key, `ERR ${String(e.message).slice(0, 30)}`, '', ''])
  }
}

console.log('asset'.padEnd(42), 'mesh faces'.padEnd(12), 'conf'.padEnd(7), 'catalog rotationY')
for (const r of rows) console.log(String(r[0]).padEnd(42), String(r[1]).padEnd(12), String(r[2]).padEnd(7), r[3])

const clear = rows.filter((r) => /°$/.test(r[1]))
const tally = {}
for (const r of clear) tally[r[1]] = (tally[r[1]] ?? 0) + 1
console.log(`\nreadable: ${clear.length}/${rows.length}`)
console.log('distribution of mesh facing:', tally)
const needing = clear.filter((r) => r[1] !== '0°')
console.log(`assets whose mesh does NOT face +Z: ${needing.length} — each of these renders turned by that much`)
