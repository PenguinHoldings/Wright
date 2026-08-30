/**
 * Download the selected products' models and emit the asset catalogue.
 *
 *   node scripts/ikea-build.mjs --picks picks.json --assets public/assets/ikea --out catalog.json
 *
 * Input is the curator's output, which already carries each product's model URLs, so this
 * pass never touches a product page -- it talks only to the CDN.
 *
 * THE MESH IS THE MEASUREMENT. Nothing here guesses a dimension: the GLB is authored at true
 * metric scale, so its bounding box is the product's size. The only thing the title is used
 * for is ORIENTATION -- IKEA authors some products with their long side down Z, and the title
 * states width first, which is enough to tell which of the two horizontal axes is width.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs'
import { NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const PICKS = arg('picks', 'ikea-picks.json')
const ASSETS = arg('assets', 'public/assets/ikea')
const OUT = arg('out', 'ikea-catalog.json')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36'
/** A room holds a dozen of these. IKEA's top build of POANG is 5 MB; the next tier down is
 *  indistinguishable at room distance. */
const MAX_BYTES = 2_000_000
const TIERS = ['rqp3', 'isp3', 'rqp2', 'isp2', 'rqp1', 'isp1', 'iqp3', 'iqp2', 'iqp1', 'simple']

/** The app's own category vocabulary; the curator's kinds map onto it. */
const CATEGORY = {
  sofa: 'sofa', armchair: 'armchair', stool: 'stool', dining_table: 'dining_table',
  dining_chair: 'dining_chair', chair: 'chair', coffee_table: 'table', side_table: 'nightstand',
  desk: 'desk', tv_bench: 'console', shelf: 'shelf', cabinet: 'console', wardrobe: 'wardrobe',
  bed: 'bed', rug: 'rug', floor_lamp: 'floor_lamps', table_lamp: 'lamp', ceiling: 'lamp',
  mirror: 'mirror', art: 'art', plant: 'plant', decor: 'art', curtain: 'art', storage_box: 'shelf',
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco.createDecoderModule(),
  'draco3d.encoder': await draco.createEncoderModule(),
})

const rank = (u) => { const i = TIERS.findIndex((t) => u.includes(`/${t}/`)); return i < 0 ? 99 : i }
const titleFootprint = (t) => { const m = /(\d{2,3})\s*[x×]\s*(\d{2,3})/.exec(t); return m ? [+m[1] / 100, +m[2] / 100] : null }
const fold = (w) => [w.normalize('NFD').replace(/[̀-ͯ]/g, ''), w.replace(/ä/gi, 'ae').replace(/ö/gi, 'oe').replace(/å/gi, 'aa').replace(/é/gi, 'e')]

/**
 * IKEA states the cover, colour and finish in the URL slug, not in the title. The resolver
 * lists each asset as "key -- name, dims, price" and selects on that line alone, so a name
 * without a colour is a product the model cannot pick deliberately.
 */
function displayName(title, url) {
  const slug = (url.match(/\/p\/([a-z0-9-]+?)-s?\d{6,}\/?$/) || [, ''])[1]
  const words = (title.toLowerCase().match(/[a-zäöåé0-9]+/g) || []).flatMap(fold)
  const colour = slug.split('-').filter((w) => !words.includes(w) && !/^\d+x\d+$/.test(w)).join(' ')
  return colour ? `${title}, ${colour}` : title
}

mkdirSync(ASSETS, { recursive: true })
const picks = JSON.parse(readFileSync(PICKS, 'utf8'))
const out = []
const seenKey = new Map()
let bytes = 0, failed = 0

for (const [i, p] of picks.entries()) {
  const sku = p.retailer_sku || p.url.match(/(\d{6,})\/?$/)?.[1]
  const dest = `${ASSETS}/${sku}.glb`
  try {
    if (!existsSync(dest)) {
      const urls = [...p.models].sort((a, b) => rank(a) - rank(b))
      let chosen = urls[0]
      for (const u of urls) {
        const n = Number((await fetch(u, { method: 'HEAD', headers: { 'user-agent': UA } })).headers.get('content-length') || 0)
        if (n && n <= MAX_BYTES) { chosen = u; break }
      }
      writeFileSync(dest, Buffer.from(await (await fetch(chosen, { headers: { 'user-agent': UA } })).arrayBuffer()))
      p.model_url = chosen
    }
    const doc = await io.read(dest)
    const b = getBounds(doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0])
    const r = (v) => Math.round((v) * 1000) / 1000
    const box = { x: r(b.max[0] - b.min[0]), y: r(b.max[1] - b.min[1]), z: r(b.max[2] - b.min[2]) }
    // Flat goods are legitimately thin -- a desk pad is 2 mm -- so the height floor only has
    // to catch a mesh that failed to load, not a thin product.
    if (!(box.x > 0.01 && box.y > 0.001 && box.z > 0.01)) throw new Error(`degenerate bbox ${box.x}x${box.y}x${box.z}`)

    const t = titleFootprint(p.title)
    const near = (a, c) => Math.abs(a - c) < 0.07
    const rotated = !!t && !(near(box.x, t[0]) && near(box.z, t[1])) && near(box.z, t[0]) && near(box.x, t[1])

    // CROSS-CHECK THE MESH AGAINST THE PRODUCT. When the title states a footprint, one of the
    // two orientations must reproduce it, or the GLB is not this product at the size it is
    // sold in -- MAVINN "Rug 70x200" comes back 0.20 x 0.74 m, a third of the rug. Rescaling
    // to the title would be worse than useless: it would stretch whatever the mesh actually
    // is. Refuse it, and let the miss be visible.
    if (t) {
      const fits = (a, c) => Math.abs(a - c) <= Math.max(0.07, 0.15 * c)
      const pair = (a, c) => fits(a, t[0]) && fits(c, t[1])
      // A title's two numbers are width x depth for something that stands on the floor, but
      // width x HEIGHT for anything that hangs on a wall -- a mirror, a blind, a curtain. Any
      // of those readings is a match; none of them is a mesh that isn't this product.
      // Curtains are sold as a pair and modelled hung apart, so the mesh is legitimately wider
      // than the stated single-panel width -- the DROP is the dimension that has to be right.
      // This is not a free pass for everything that hangs: a roller blind modelled half
      // retracted (0.9 x 1.0 for a 90x190 blind) still fails on exactly that number.
      const hangs = /curtain|drape/i.test(p.title) && fits(box.y, t[1])
      const ok = hangs || pair(box.x, box.z) || pair(box.z, box.x) || pair(box.x, box.y) || pair(box.z, box.y)
      if (!ok) throw new Error(`mesh disagrees with title: ${box.x}x${box.y}x${box.z} vs ${t[0]}x${t[1]}`)
    }
    const dimensions = {
      width: rotated ? box.z : box.x,
      depth: rotated ? box.x : box.z,
      height: box.y,
    }

    const family = fold(p.title.split(/[\s,/]/)[0])[0].toLowerCase().replace(/[^a-z0-9]/g, '')
    let key = `${CATEGORY[p.kind] || 'art'}.ikea_${family}`
    if (seenKey.has(key)) key += `_${sku.slice(-4)}`   // colourways of one family share a name
    seenKey.set(key, true)

    const name = displayName(p.title, p.url)
    out.push({
      key, name, category: CATEGORY[p.kind] || 'art', profile_tags: [],
      glb_url: `/assets/ikea/${sku}.glb`,
      dimensions, description: name,
      price_egp: Number(p.price ?? p.price_egp) || null,
      retailer: 'IKEA',
      ...(rotated ? { transform: { rotationY: 90 } } : {}),
      // Provenance the old catalogue almost entirely lacked: mesh, price and dimensions all
      // come from one manufacturer record and can be re-fetched or re-checked.
      source: { retailer: 'ikea_eg', sku, url: p.url, model_url: p.model_url || p.models[0] },
    })
    bytes += statSync(dest).size
  } catch (e) {
    failed++
    console.log(`  FAIL ${p.title.slice(0, 44).padEnd(46)} ${String(e.message || e).slice(0, 60)}`)
  }
  if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${picks.length}   ${out.length} built, ${failed} failed, ${(bytes / 1e6).toFixed(0)} MB`)
}

writeFileSync(OUT, JSON.stringify(out, null, 1))
console.log(`\n${out.length} assets (${(bytes / 1e6).toFixed(0)} MB, ${(bytes / out.length / 1e3).toFixed(0)} KB avg), ${failed} failed -> ${OUT}`)
