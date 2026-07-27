/**
 * Asset import: bake real-world product dimensions into a GLB and mirror them in the
 * catalog, so the mesh, placement, collision, and BOM all describe the same object.
 *
 * Why this exists: SAM / image-to-3D extractions (trimesh, TripoSR…) export normalized
 * to a unit bounding box, and Sketchfab GLBs ship at arbitrary unit scales. The viewport
 * (GLBMesh in SceneCanvas.tsx) rescales UNIFORMLY to the catalog's longest dimension, so
 * whenever the mesh's proportions differ from the catalog dims, the rendered footprint
 * silently diverges from what placement/collision reasoned about — furniture clips
 * through walls. Running every new GLB through this script makes mesh proportions and
 * catalog dims agree exactly, which turns the renderer's uniform scale into a no-op and
 * guarantees true real-world size on all three axes.
 *
 * Usage (from frontend/):
 *   node scripts/import-asset.mjs public/assets/grey_sofa.glb \
 *     --width 2.54 --depth 1.80 --height 0.95 --key sofa.grey [--rotation-offset 180]
 *
 * Dimensions are metres, in the product spec's convention: width = along the wall,
 * depth = into the room, height = floor to top. Axis convention required of the GLB:
 * X = width, Y = up, Z = depth (front facing ±Z). If the asset's catalog entry uses a
 * 90°/270° rotationY offset (mesh authored sideways), pass --rotation-offset so the
 * width/depth targets land on the correct mesh axes.
 *
 * --key updates the matching entry in backend/data/assets.json in place.
 */
import { NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { transformPrimitive } from '@gltf-transform/functions'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const glbPath = args.find((a) => !a.startsWith('--'))
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const width = Number(opt('width'))
const depth = Number(opt('depth'))
const height = Number(opt('height'))
const key = opt('key')
const rotationOffset = Number(opt('rotation-offset') ?? 0)

if (!glbPath || !(width > 0) || !(depth > 0) || !(height > 0)) {
  console.error(
    'Usage: node scripts/import-asset.mjs <file.glb> --width <m> --depth <m> --height <m> [--key <asset key>] [--rotation-offset <deg>]',
  )
  process.exit(1)
}
if (width > 10 || depth > 10 || height > 10) {
  console.error('Dimensions look too large — pass metres, not centimetres.')
  process.exit(1)
}

// Placement convention → mesh axes. A 90°/270° per-asset rotation offset means the mesh's
// X/Z axes are swapped relative to the catalog's width/depth (same rule as GLBMesh).
const swap = Math.abs(Math.sin((rotationOffset * Math.PI) / 180)) > Math.SQRT1_2
const target = { x: swap ? depth : width, y: height, z: swap ? width : depth }

// Registered extensions so optimized GLBs (EXT_texture_webp etc.) round-trip.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(glbPath)
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]
if (!scene) {
  console.error('GLB has no scene.')
  process.exit(1)
}

const before = getBounds(scene)
const size = {
  x: before.max[0] - before.min[0],
  y: before.max[1] - before.min[1],
  z: before.max[2] - before.min[2],
}
const s = [target.x / (size.x || 1), target.y / (size.y || 1), target.z / (size.z || 1)]

// Bake: for every node carrying a mesh, push (worldMatrix, then world-space scale) into
// the vertex data, then flatten all node transforms to identity. Baking into vertices
// (rather than leaving a non-uniform scale on a node) keeps the file self-describing for
// any consumer. Shared meshes would be double-transformed, so instancing is rejected.
// Collect every (mesh, worldMatrix) pair BEFORE touching a single transform. Flattening as
// we walk would corrupt every nested model: getWorldMatrix() derives from the parent chain,
// so zeroing a parent before descending makes its children compute their world matrix
// against an identity ancestor and silently lose that ancestor's scale and rotation. Shallow
// files survive it; a Sketchfab export, which nests the mesh several levels under a scaled
// root, comes out orders of magnitude wrong.
const seen = new Set()
const pending = []
const collect = (node) => {
  const mesh = node.getMesh()
  if (mesh) {
    if (seen.has(mesh)) {
      console.error('GLB instances a mesh under multiple nodes — un-instance it first (e.g. gltf-transform dedup && flatten).')
      process.exit(1)
    }
    seen.add(mesh)
    pending.push([mesh, node.getWorldMatrix()])
  }
  for (const child of node.listChildren()) collect(child)
}
for (const node of scene.listChildren()) collect(node)

for (const [mesh, w] of pending) {
  // m = S ⋅ W with S diagonal: scale each output row of the world matrix.
  const m = [...w]
  for (let col = 0; col < 4; col++) for (let row = 0; row < 3; row++) m[col * 4 + row] = w[col * 4 + row] * s[row]
  for (const prim of mesh.listPrimitives()) transformPrimitive(prim, m)
}

// Only now flatten — the vertex data already carries every transform.
const flatten = (node) => {
  node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
  for (const child of node.listChildren()) flatten(child)
}
for (const node of scene.listChildren()) flatten(node)

const after = getBounds(scene)
const fmt = (b) =>
  `${(b.max[0] - b.min[0]).toFixed(3)}w × ${(b.max[2] - b.min[2]).toFixed(3)}d × ${(b.max[1] - b.min[1]).toFixed(3)}h`
await io.write(glbPath, doc)
console.log(`${glbPath}\n  before: ${fmt(before)} (mesh axes)\n  after:  ${fmt(after)} (mesh axes)`)

if (key) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const assetsPath = resolve(repoRoot, 'backend', 'data', 'assets.json')
  const assets = JSON.parse(await readFile(assetsPath, 'utf8'))
  const existing = assets.find((a) => a.key === key)

  if (!existing) {
    // A new asset needs a catalog row before it can be placed, priced or drawn. Creating one
    // is opt-in (--create) so that a typo'd key on an EXISTING asset still fails loudly
    // rather than quietly forking a near-duplicate entry nobody notices.
    if (!args.includes('--create')) {
      console.error(
        `No asset with key "${key}" in ${assetsPath} — GLB was rescaled but the catalog was not updated.\n` +
        `To add it, pass:  --create --name "Display Name" --category <category> ` +
        `[--price <egp>] [--retailer <id>] [--url <product url>]`,
      )
      process.exit(1)
    }
    const entry = {
      key,
      name: opt('name') ?? key.split('.').slice(1).join(' '),
      category: opt('category') ?? key.split('.')[0],
      profile_tags: [],
      glb_url: `/assets/${glbPath.split(/[\\/]/).pop()}`,
      dimensions: { width, depth, height },
      description: opt('description') ?? '',
    }
    // Price/retailer only when supplied. An invented price would put a fabricated number
    // into a bill whose entire claim is that every line is a real, buyable product.
    if (opt('price')) entry.price_egp = Number(opt('price'))
    if (opt('retailer')) entry.retailer = opt('retailer')
    if (opt('url')) entry.product_url = opt('url')
    if (rotationOffset) entry.transform = { rotationY: rotationOffset }
    assets.push(entry)
    await writeFile(assetsPath, JSON.stringify(assets, null, 2) + '\n')
    console.log(`  catalog: CREATED ${key} (${entry.category})` +
      (entry.price_egp ? ` — EGP ${entry.price_egp}` : ' — unpriced'))
  } else {
    existing.dimensions = { width, depth, height }
    if (opt('price')) existing.price_egp = Number(opt('price'))
    if (opt('retailer')) existing.retailer = opt('retailer')
    if (opt('url')) existing.product_url = opt('url')
    await writeFile(assetsPath, JSON.stringify(assets, null, 2) + '\n')
    console.log(`  catalog: ${key} dimensions → {width: ${width}, depth: ${depth}, height: ${height}}`)
  }
}
