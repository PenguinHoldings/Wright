/**
 * Pull IKEA's OWN 3D models -- geometry, materials and true scale -- straight from the
 * product page.
 *
 *   node scripts/ikea-assets.mjs --in skus.json --out dir/
 *
 * WHY THIS REPLACES THE PLAN WE HAD. We were going to reconstruct meshes from product photos
 * (SAM/image-to-3D) and then scale them with dimensions scraped off the page, because a photo
 * reconstruction has no ruler in it. Both halves of that were unnecessary: IKEA publishes a
 * Draco-compressed GLB per SKU, authored at true metric scale. The manufacturer's own mesh is
 * better than any reconstruction of it, and its bounding box IS the product's dimensions --
 * so the mesh and the measurement come from a single fetch, and they can never disagree.
 *
 * It is also plain HTTP. The URLs sit in the product page's server-rendered HTML, so this
 * needs no browser, no accordion clicking, and no per-page timing luck (the measurements
 * accordion never rendered for LACK at all; its GLB was there the whole time).
 *
 * Tiers, low to high: iqp1 < iqp2 < rqp3. Every tier ships as `glb`, `glb_draco` and `gltf`;
 * we take the highest tier's Draco build.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs'
import { NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const IN = arg('in', null)
const OUT = arg('out', 'ikea-assets')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36'
const TIERS = ['rqp3', 'isp3', 'rqp2', 'isp2', 'rqp1', 'isp1', 'iqp3', 'iqp2', 'iqp1', 'simple']
/** A room holds a dozen of these. One 5 MB armchair costs more than the rest combined. */
const MAX_BYTES = 2_000_000

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco.createDecoderModule(),
  'draco3d.encoder': await draco.createEncoderModule(),
})

/** Every GLB the product page advertises, best tier first. */
async function modelUrls(pageUrl) {
  const html = await (await fetch(pageUrl, { headers: { 'user-agent': UA } })).text()
  const all = [...new Set(html.match(/https:\/\/web-api\.ikea\.com\/dimma\/[^"'\ ]*?\.glb(\?[^"'\ ]*)?/g) || [])]
  const draco = all.filter((u) => u.includes('/glb_draco/'))
  const pick = draco.length ? draco : all
  return pick.sort((a, b) => {
    const rank = (u) => { const i = TIERS.findIndex((t) => u.includes(`/${t}/`)); return i < 0 ? 99 : i }
    return rank(a) - rank(b)
  })
}

/**
 * The bounding box IS the product's dimensions. GLTF is Y-up and IKEA authors depth along Z,
 * which is the app's convention too: width across X, depth along Z, height up Y.
 */
async function measureGlb(path) {
  const doc = await io.read(path)
  const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0]
  const b = getBounds(scene)
  const r = (v) => Math.round(v * 1000) / 1000
  return {
    width: r(b.max[0] - b.min[0]),
    height: r(b.max[1] - b.min[1]),
    depth: r(b.max[2] - b.min[2]),
    meshes: doc.getRoot().listMeshes().length,
    textures: doc.getRoot().listTextures().length,
  }
}

mkdirSync(OUT, { recursive: true })
const skus = JSON.parse(readFileSync(IN, 'utf8'))
const out = []

for (const s of skus) {
  const dest = `${OUT}/${s.slot.replace(/\s+/g, '_')}.glb`
  try {
    const urls = await modelUrls(s.url)
    if (!urls.length) { out.push({ ...s, glb: null, note: 'no 3D model published' }); console.log(`--   ${s.slot.padEnd(14)} no 3D model`); continue }
    // Top tier first, but drop a tier when it is oversized for a room asset: IKEA's highest
    // build of POANG is 5 MB, more than the other eight pieces put together, and the next
    // tier down is visually indistinguishable at room distance.
    let chosen = urls[0]
    for (const u of urls) {
      const head = await fetch(u, { method: 'HEAD', headers: { 'user-agent': UA } })
      const n = Number(head.headers.get('content-length') || 0)
      if (n && n <= MAX_BYTES) { chosen = u; break }
    }
    if (!existsSync(dest)) {
      const buf = Buffer.from(await (await fetch(chosen, { headers: { 'user-agent': UA } })).arrayBuffer())
      writeFileSync(dest, buf)
    }
    const dims = await measureGlb(dest)
    const kb = Math.round(statSync(dest).size / 1024)
    const tier = TIERS.find((t) => chosen.includes(`/${t}/`)) || '?'
    out.push({ ...s, glb: dest, source: chosen, tier, kb, dims })
    console.log(`OK   ${s.slot.padEnd(14)} ${`${dims.width}x${dims.depth}x${dims.height}`.padEnd(20)} ${String(kb).padStart(5)} KB  ${tier}  ${dims.textures} tex`)
  } catch (e) {
    out.push({ ...s, glb: null, error: String(e).slice(0, 100) })
    console.log(`ERR  ${s.slot.padEnd(14)} ${String(e).slice(0, 70)}`)
  }
}

writeFileSync(`${OUT}/manifest.json`, JSON.stringify(out, null, 1))
console.log(`\n${out.filter((o) => o.glb).length}/${out.length} with real IKEA geometry -> ${OUT}/manifest.json`)
