/**
 * Scrape true product dimensions from IKEA product pages.
 *
 *   node scripts/ikea-dimensions.mjs --in skus.json --out dims.json
 *   node scripts/ikea-dimensions.mjs --url <product-url>          # single, prints result
 *
 * WHY. The catalog's dimensions are category defaults, not measurements: 42% of assets share
 * a size with another asset, and several contradict their own product name by 10x. They come
 * from CATEGORY_DIMS in services/asset_gen.py, whose own comment says to replace them "when
 * the sourcing pipeline captures them". This is that pipeline.
 *
 * The governing idea: DIMENSION IS A PROPERTY OF THE PRODUCT, NOT THE MESH. A photo-to-3D
 * reconstruction has arbitrary scale -- there is no ruler in the picture -- so size has to
 * come from the retailer, and the mesh gets scaled to it.
 *
 * TWO TRAPS, both hit while working this out:
 *
 *   1. Measurements are behind an accordion and are not in the initial HTML. A plain fetch
 *      returns the page without them, so this drives a real browser and clicks it open.
 *   2. The page carries TWO measurement blocks. The prominent one is PACKAGING
 *      ("Width 65, Height 19, Length 174, Weight 27.22 kg" for a sofa that is really 171 cm
 *      wide). Taking the first match gives you the flat-pack carton. The product block is the
 *      one WITHOUT a weight, and it uses Width/Depth/Height rather than Width/Height/Length.
 */
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const IN = arg('in', null)
const OUT = arg('out', 'dims.json')
const ONE = arg('url', null)

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36'

/** Pull the PRODUCT measurement block (not the packaging one) from an open product page. */
async function measure(page) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('button,[role=button],summary,a')) {
      if (/^measurements?$/i.test((el.textContent || '').trim())) el.click()
    }
  })
  await page.waitForTimeout(3000)

  return page.evaluate(() => {
    const label = /(width|depth|height|length|diameter)/i
    const blocks = []
    for (const el of document.querySelectorAll('dl,table,ul,section,aside,div')) {
      const t = (el.innerText || '').trim()
      if (t.length > 8 && t.length < 600 && t.includes('cm') && label.test(t)) blocks.push(t)
    }
    // Packaging blocks quote a weight and a "Length"; the product block does not.
    const product = [...new Set(blocks)]
      .filter((t) => !/\bkg\b/i.test(t))
      .sort((a, b) => b.length - a.length)[0] || ''

    // The labels run together with no separators ("Armrest width3.5 cmDepth78 cmWidth171 cm"),
    // so a per-label regex matches "Width" inside "Armrest width" and returns 3.5 for a sofa
    // that is really 171 cm wide. Tokenise into label/value pairs first, then look the label
    // up EXACTLY.
    const table = {}
    const tok = /([A-Za-z][A-Za-z ]*?)([0-9]{1,3}(?:[.,][0-9])?)\s*cm/g
    let t
    while ((t = tok.exec(product))) {
      // Units bleeding in from the value before ("Max.13 WHeight150 cm" -> "WHeight"): a lone
      // capital glued to a capitalised word is a unit symbol (W, V), not part of the label.
      const label = t[1].replace(/^cm/, '').replace(/^[A-Z](?=[A-Z][a-z])/, '').trim().toLowerCase()
      if (label) table[label] = Number(String(t[2]).replace(',', '.'))
    }
    const grab = (name) => (name.toLowerCase() in table ? table[name.toLowerCase()] : null)
    // "Height" alone can be the backrest height on seating; prefer the explicit one.
    const height = grab('Height backrest') ?? grab('Total height') ?? grab('Height')
    return {
      width: grab('Width'), depth: grab('Depth'), height,
      length: grab('Length'), baseDiameter: grab('Base diameter'),
      diameter: grab('Diameter'),
      seatHeight: grab('Seat height'), seatDepth: grab('Seat depth'),
      table,
      raw: product.replace(/\s*\n\s*/g, ' | ').slice(0, 220),
    }
  })
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ userAgent: UA, locale: 'en-GB' })
const page = await ctx.newPage()

/**
 * Dimensions from the product TITLE, which IKEA states for 61% of its catalog
 * ("LACK Coffee table 90x55 cm", "BILLY Bookcase 40x28x202 cm"). Free, and it needs no page
 * load at all -- most of the catalog never has to be scraped.
 *
 * Two numbers mean the footprint with height unknown; three mean width x depth x height,
 * except for flat goods (rug, curtain, cushion) where the pair is the spread on the floor or
 * wall and height is nominal.
 */
const isFlat = (t) => /(rug|carpet|curtain|cushion|throw|mat|blind)/i.test(t)

function fromTitle(title) {
  const m = /(\d{2,3})\s*[x×]\s*(\d{2,3})(?:\s*[x×]\s*(\d{2,3}))?\s*cm/i.exec(title)
  if (!m) return null
  const a = +m[1] / 100, b = +m[2] / 100, c = m[3] ? +m[3] / 100 : null
  const flat = isFlat(title)
  if (flat) {
    // A 200x300 rug lies 2.0 across and 3.0 deep; thickness is nominal.
    return { width: Math.min(a, b), depth: Math.max(a, b), height: /curtain|blind/i.test(title) ? Math.max(a, b) : 0.02 }
  }
  if (c != null) return { width: a, depth: b, height: c }
  return { width: a, depth: b, height: null }
}

async function one(url, title = '') {
  // Prefer the title -- it is free, already scraped, and states the product size directly.
  const titled = fromTitle(title)
  if (titled && titled.height != null) return { dims: titled, source: 'title' }

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(3000)
  const m = await measure(page)
  const cm = (v) => v / 100

  // Metres, app axis convention: width across, depth toward the viewer, height up.
  let dims = null
  let source = 'page'
  if (m.width && m.depth && m.height) dims = { width: cm(m.width), depth: cm(m.depth), height: cm(m.height) }
  // Lamps and round tables state a diameter instead of width/depth.
  else if (m.diameter && m.height) dims = { width: cm(m.diameter), depth: cm(m.diameter), height: cm(m.height) }
  else if (m.baseDiameter && m.height) dims = { width: cm(m.baseDiameter), depth: cm(m.baseDiameter), height: cm(m.height) }
  // Tables and benches often state Length/Width/Height rather than Width/Depth/Height.
  else if (m.length && m.width && m.height) dims = { width: cm(Math.max(m.length, m.width)), depth: cm(Math.min(m.length, m.width)), height: cm(m.height) }
  // Flat goods state length and width and no height at all.
  else if (m.length && m.width && isFlat(title)) dims = { width: cm(Math.min(m.length, m.width)), depth: cm(Math.max(m.length, m.width)), height: 0.02 }
  // The title gave a footprint, the page supplies the missing height.
  else if (titled && m.height) { dims = { ...titled, height: cm(m.height) }; source = 'title+page' }
  // REFUSE rather than guess. Stamping a plausible height is exactly the habit that produced
  // CATEGORY_DIMS and left a coffee table 2 cm tall -- an asset with no trustworthy height
  // should block on a human, not quietly enter the catalog wrong.
  else if (titled && isFlat(title)) { dims = { ...titled, height: 0.02 }; source = 'title(flat)' }
  else { dims = null; source = 'needs-height' }

  return { dims, source, measured: m }
}

if (ONE) {
  const r = await one(ONE, arg('title', ''))
  console.log(JSON.stringify(r, null, 1))
} else {
  const skus = JSON.parse(readFileSync(IN, 'utf8'))
  const out = []
  for (const s of skus) {
    try {
      const r = await one(s.url, s.title)
      out.push({ ...s, ...r })
      console.log(`${r.dims ? 'OK  ' : 'MISS'} ${s.title.slice(0, 44).padEnd(46)} ${r.dims ? `${r.dims.width}x${r.dims.depth}x${r.dims.height} m  [${r.source}]` : (r.measured?.raw || '').slice(0, 56)}`)
    } catch (e) {
      out.push({ ...s, dims: null, error: String(e).slice(0, 90) })
      console.log(`ERR  ${s.title.slice(0, 46)}  ${String(e).slice(0, 60)}`)
    }
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1))
  const ok = out.filter((o) => o.dims).length
  console.log(`\n${ok}/${out.length} measured -> ${OUT}`)
}

await browser.close()
