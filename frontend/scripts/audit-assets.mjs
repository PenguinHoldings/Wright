/**
 * Audit: for every catalog asset, compare the GLB's true proportions against the catalog
 * dims and print what the viewport actually renders (uniform scale to longest dimension,
 * same math as GLBMesh). Flags any axis where rendered size diverges from catalog intent.
 *
 * Usage (from frontend/): node scripts/audit-assets.mjs
 */
import { NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const assets = JSON.parse(await readFile(resolve(here, '..', '..', 'backend', 'data', 'assets.json'), 'utf8'))
// Optimized assets carry EXT_texture_webp; without the extensions registered every one of
// them fails to read and the audit reports an error for the files it most needs to check.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

const rows = []
for (const a of assets) {
  const glbPath = resolve(here, '..', 'public', a.glb_url.replace(/^\//, ''))
  let mesh
  try {
    const doc = await io.read(glbPath)
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]
    const b = getBounds(scene)
    mesh = { x: b.max[0] - b.min[0], y: b.max[1] - b.min[1], z: b.max[2] - b.min[2] }
  } catch (e) {
    rows.push({ key: a.key, error: e.message })
    continue
  }
  const rot = a.transform?.rotationY ?? 0
  const swap = Math.abs(Math.sin((rot * Math.PI) / 180)) > Math.SQRT1_2
  const cat = a.dimensions
  const k = Math.max(cat.width, cat.depth, cat.height) / (Math.max(mesh.x, mesh.y, mesh.z) || 1)
  // Rendered dims in placement convention (width along wall, depth into room) after offset.
  const rendered = {
    width: (swap ? mesh.z : mesh.x) * k,
    depth: (swap ? mesh.x : mesh.z) * k,
    height: mesh.y * k,
  }
  const pct = (r, c) => ((r / c - 1) * 100)
  rows.push({
    key: a.key,
    rot,
    catalog: cat,
    rendered,
    drift: {
      width: pct(rendered.width, cat.width),
      depth: pct(rendered.depth, cat.depth),
      height: pct(rendered.height, cat.height),
    },
  })
}

const f = (n) => n.toFixed(2)
const d = (n) => `${n >= 0 ? '+' : ''}${n.toFixed(0)}%`
for (const r of rows) {
  if (r.error) { console.log(`${r.key}: ERROR ${r.error}`); continue }
  const c = r.catalog, x = r.rendered, dr = r.drift
  const worst = Math.max(...Object.values(dr).map(Math.abs))
  const flag = worst > 30 ? ' <<<' : worst > 10 ? ' <' : ''
  console.log(
    `${r.key.padEnd(32)} rot=${String(r.rot).padStart(3)}  catalog ${f(c.width)}x${f(c.depth)}x${f(c.height)}  rendered ${f(x.width)}x${f(x.depth)}x${f(x.height)}  drift w${d(dr.width)} d${d(dr.depth)} h${d(dr.height)}${flag}`,
  )
}
