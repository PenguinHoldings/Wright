// Performance transfer budget (HANDOFF step 8, no-browser half).
//
// Measures what a production server actually serves for a route: the HTML plus every
// JS/CSS file it references. Run against a production build (`npm run build` then the
// standalone server or `npm start`), NOT the dev server:
//
//   node scripts/perf-budget.mjs --url http://127.0.0.1:3100 --routes /, /projects/new, /projects/demo
//
// Budgets (bytes):
//   - HTML-referenced JS/CSS gzip must not regress above the 2026-09-14 baseline of
//     265,231 without an explicit review.
//   - Pascal/editor loaded gzip is browser-measured; this script reports the transfer
//     total as a lower bound and flags the 1.6 MiB temporary ceiling for the browser run.
//
// Browser-only checks (canvas count, WebGL contexts, heap growth, first-interactive,
// console errors) live in scripts/perf-smoke.playwright.mjs and need a real browser.
import { gzipSync } from 'node:zlib'

const HTML_REFERENCED_GZIP_BASELINE = 265231
const LOADED_GZIP_CEILING = 1.6 * 1024 * 1024

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : (process.argv[i + 1] ?? fallback)
}

async function fetchBytes(url) {
  const res = await fetch(url, { headers: { 'accept-encoding': 'identity' } })
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  return { buf, contentType: res.headers.get('content-type') ?? '' }
}

function refs(html, base) {
  const out = new Set()
  for (const m of html.matchAll(/<(?:script[^>]+src|link[^>]+href)="([^"]+)"/g)) {
    const ref = m[1]
    if (!/\.(js|css)($|\?)/.test(ref)) continue
    out.add(new URL(ref, base).href)
  }
  return [...out]
}

async function measureRoute(base, route, failures) {
  const url = new URL(route, base).href
  const { buf: html } = await fetchBytes(url)
  const assets = refs(html.toString('utf8'), url)
  let raw = html.length
  let gzip = gzipSync(html).length
  const files = [{ url, raw: html.length, gzip: gzipSync(html).length, kind: 'html' }]
  for (const asset of assets) {
    try {
      const { buf } = await fetchBytes(asset)
      const gz = gzipSync(buf).length
      raw += buf.length
      gzip += gz
      files.push({ url: asset, raw: buf.length, gzip: gz, kind: asset.endsWith('.css') ? 'css' : 'js' })
    } catch (err) {
      failures.push(`${asset}: ${err.message}`)
    }
  }
  return { route, fileCount: files.length, files, raw, gzip }
}

const base = (arg('url', 'http://127.0.0.1:3100') ?? '').replace(/\/$/, '')
const routes = (arg('routes', '/') ?? '/').split(',').map((s) => s.trim()).filter(Boolean)
const failures = []
const results = []
for (const route of routes) results.push(await measureRoute(base, route, failures))

let failed = false
for (const r of results) {
  const code = r.files.filter((f) => f.kind !== 'html')
  const codeGzip = code.reduce((sum, f) => sum + f.gzip, 0)
  const codeRaw = code.reduce((sum, f) => sum + f.raw, 0)
  const flag = codeGzip > HTML_REFERENCED_GZIP_BASELINE ? '  <-- ABOVE BASELINE, needs review' : ''
  if (flag) failed = true
  console.log(`${r.route}: ${code.length} code files (+html), code raw ${codeRaw} B, code gzip ${codeGzip} B (baseline ${HTML_REFERENCED_GZIP_BASELINE})${flag}`)
  for (const f of [...code].sort((a, b) => b.gzip - a.gzip).slice(0, 6)) {
    console.log(`    gzip ${String(f.gzip).padStart(7)}  raw ${String(f.raw).padStart(8)}  ${f.url.split('/').slice(-2).join('/')}`)
  }
  if (r.gzip > LOADED_GZIP_CEILING) {
    console.log(`  note: above the 1.6 MiB loaded-gzip ceiling discussion point (browser run decides)`)
  }
}
console.log(JSON.stringify({ base, baseline: HTML_REFERENCED_GZIP_BASELINE, results }, null, 1))
if (failures.length) {
  console.log(`broken assets: ${failures.length}`, failures.slice(0, 20))
  process.exit(2)
}
process.exit(failed ? 2 : 0)
