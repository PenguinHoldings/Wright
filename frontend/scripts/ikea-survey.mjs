/**
 * Sweep every IKEA product page in the pricebook and record which ones publish a 3D model,
 * along with the model URLs themselves.
 *
 *   node scripts/ikea-survey.mjs --out survey.json [--concurrency 8]
 *
 * The URLs are saved so the download pass never re-fetches a product page: one sweep of the
 * catalogue, then any selection of it can be pulled straight from the CDN. Resumable -- an
 * existing --out is loaded first and only unseen URLs are fetched, so an interrupted run
 * costs nothing to restart.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const OUT = arg('out', 'ikea-survey.json')
const CONC = Number(arg('concurrency', '8'))
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36'

const rows = JSON.parse(readFileSync('../backend/data/prices/ikea_eg.json', 'utf8')).rows
const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : []
const seen = new Set(done.map((d) => d.url))
const todo = rows.filter((r) => !seen.has(r.url))
console.log(`${rows.length} products, ${seen.size} already surveyed, ${todo.length} to go`)

const out = [...done]
let n = 0
const queue = [...todo]
const worker = async () => {
  while (queue.length) {
    const it = queue.shift()
    try {
      const html = await (await fetch(it.url, { headers: { 'user-agent': UA } })).text()
      const urls = [...new Set(html.match(/https:\/\/web-api\.ikea\.com\/dimma\/[^"'\ ]*?\.glb(\?[^"'\ ]*)?/g) || [])]
      const draco = urls.filter((u) => u.includes('/glb_draco/'))
      out.push({ ...it, models: (draco.length ? draco : urls).slice(0, 12) })
    } catch (e) {
      out.push({ ...it, models: null, error: String(e).slice(0, 60) })
    }
    if (++n % 50 === 0) { writeFileSync(OUT, JSON.stringify(out)); console.log(`  ${n}/${todo.length}  ${out.filter((o) => o.models?.length).length} with models`) }
  }
}
await Promise.all(Array.from({ length: CONC }, worker))
writeFileSync(OUT, JSON.stringify(out))
const hit = out.filter((o) => o.models?.length).length
console.log(`\n${hit}/${out.length} publish a 3D model (${Math.round(100 * hit / out.length)}%) -> ${OUT}`)
