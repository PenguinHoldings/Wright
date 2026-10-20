/**
 * The configurator's load, measured: what is downloaded (by kind), how long until the apartment
 * stands, and how the frame rate holds once it does. Run against the production build.
 * Usage: node e2e/perf.mjs [baseUrl] [--gpu] [--net 10] [--json out.json] [--url /design?...]
 *   --design  a Design JSON to open instead of the look in the URL (e.g. engine/scripts/designed-home.ts).
 *   --flow  arrive as a person does: sit on the budget step for six seconds, press Build, and time from the press.
 *   --knobs a,b  leave parts of the scene out (nofx, noitems, nodecor, notex, noshadow) to see what each costs.
 *   --net  download speed in Mbit/s (with 40 ms latency), to see the load as a visitor would.
 *   --gpu  use the machine's GPU (a window opens); without it Chromium renders in software, which
 *          is right for comparing downloads but says nothing about frame rate.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1] ?? true }
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:3000'
const gpu = args.includes('--gpu')
const net = Number(flag('--net')) || 0
const flow = args.includes('--flow')
const design = typeof flag('--design') === 'string' ? readFileSync(flag('--design'), 'utf8') : null
const knobs = typeof flag('--knobs') === 'string' ? `&e2e=1&knobs=${flag('--knobs')}` : ''
const path = flag('--url') ?? (design ? '/design' : `/design?plan=compound-3br-165&look=sand-linen&grade=super_lux${knobs}`)
const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const browser = await chromium.launch({
  headless: !gpu,
  executablePath: process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined),
  args: gpu ? ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})

const kindOf = (url, type) => {
  const u = url.split('?')[0]
  if (/\.glb$|\/models\//.test(u)) return 'models'
  if (/\.(js|mjs)$/.test(u)) return 'js'
  if (/\.css$/.test(u)) return 'css'
  if (/\.(png|jpe?g|webp|avif|svg|ktx2|hdr|exr)$/.test(u)) return 'images'
  if (/\.(woff2?|ttf)$/.test(u)) return 'fonts'
  if (/\/api\//.test(u)) return 'api'
  if (/\.wasm$/.test(u)) return 'wasm'
  return type === 'document' ? 'html' : 'other'
}

async function run(label, context) {
  const page = await context.newPage()
  // --nowarm: as a browser asked to save data, which skips the early fetch of the 3D studio (for comparing).
  if (args.includes('--nowarm')) await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true }))
  if (design) await page.addInitScript((d) => localStorage.setItem('wright.design.v1', d), design)
  if (net) {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (net * 1e6) / 8, uploadThroughput: (net * 1e6) / 16 })
  }
  const reqs = []
  page.on('response', async (res) => {
    const req = res.request()
    let bytes = 0
    await res.finished().catch(() => null)
    const at = Date.now()
    try { bytes = (await req.sizes()).responseBodySize } catch { /* aborted */ }
    reqs.push({ url: res.url(), kind: kindOf(res.url(), req.resourceType()), bytes, at, status: res.status(), cached: !(await res.serverAddr().catch(() => null)), cc: res.headers()['cache-control'] ?? '', enc: res.headers()['content-encoding'] ?? '' })
  })
  let t0 = Date.now()
  if (flow) {
    await page.goto(`${base}/start/budget?plan=compound-3br-165&look=sand-linen`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid=build]')
    await page.waitForTimeout(Number(process.env.FLOW_WAIT) || 6000) // how long the person looks at the budget step
    reqs.length = 0
    t0 = Date.now()
    await page.click('[data-testid=build]')
    await page.waitForURL(/\/design$/)
  } else {
    await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
  }
  const dcl = Date.now() - t0
  await page.waitForSelector('canvas', { timeout: 120000 })
  const canvas = Date.now() - t0
  // Shown: the loading cover is gone and there is an apartment to look at (models may still be arriving).
  await page.waitForFunction(() => document.querySelector('[data-testid=stage-loading]')?.dataset.hidden !== 'false', null, { timeout: 240000 })
  const shown = Date.now() - t0
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 240000 })
  const ready = Date.now() - t0
  // Let late models land, then watch the frames for three seconds.
  await page.waitForTimeout(3000)
  const frames = await page.evaluate(() => new Promise((res) => {
    const ts = []
    const t = performance.now()
    const f = (now) => { ts.push(now); if (now - t < 3000) requestAnimationFrame(f); else res(ts) }
    requestAnimationFrame(f)
  }))
  const gaps = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b)
  const info = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter?.().catch(() => null)
    return { gpu: adapter?.info ? `${adapter.info.vendor} ${adapter.info.architecture} ${adapter.info.description}`.trim() : 'none', heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6) }
  })
  const by = {}
  for (const r of reqs) { const k = (by[r.kind] ??= { n: 0, kB: 0 }); k.n++; k.kB += r.bytes / 1024 }
  for (const k of Object.values(by)) k.kB = Math.round(k.kB)
  const top = [...reqs].sort((a, b) => b.bytes - a.bytes).slice(0, 12).map((r) => `${Math.round(r.bytes / 1024)} kB  ${r.url.replace(base, '').slice(0, 90)}`)
  const out = {
    label, dcl, canvas, shown, ready,
    lastModel: Math.max(0, ...reqs.filter((r) => r.kind === 'models' && r.bytes > 1000).map((r) => r.at - t0)), lastImage: Math.max(0, ...reqs.filter((r) => r.kind === 'images' && r.at - t0 < 60000).map((r) => r.at - t0)), lastJs: Math.max(0, ...reqs.filter((r) => r.kind === 'js').map((r) => r.at - t0)),
    totalMB: +(reqs.reduce((a, r) => a + r.bytes, 0) / 1048576).toFixed(2), requests: reqs.length, by,
    fps: +(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(1), frameP95: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1),
    ...info, failed: reqs.filter((r) => r.status >= 400).length, top,
    fromCache: reqs.filter((r) => r.cached).length,
    other: [...new Set(reqs.filter((r) => r.kind === 'other').map((r) => r.url.replace(base, '').slice(0, 60)))].slice(0, 6),
    headers: ['models', 'js', 'images'].map((k) => { const r = reqs.find((x) => x.kind === k); return r ? `${k}: cache-control "${r.cc}" encoding "${r.enc}"` : '' }),
  }
  await page.close()
  return out
}

const size = { width: 1440, height: 900 }
const cold = await browser.newContext({ viewport: size })
const results = [await run('cold', cold)]
results.push(await run('warm', cold)) // same context: HTTP cache primed
await browser.close()

for (const r of results) {
  console.log(`\n— ${r.label}: DOM ${r.dcl} ms · canvas ${r.canvas} ms · shown ${r.shown} ms · whole ${r.ready} ms (last script ${r.lastJs}, texture ${r.lastImage}, model ${r.lastModel}) · ${r.totalMB} MB in ${r.requests} requests · ${r.fps} fps (p95 frame ${r.frameP95} ms) · heap ${r.heapMB} MB · gpu ${r.gpu} · failed ${r.failed}`)
  console.log(Object.entries(r.by).sort((a, b) => b[1].kB - a[1].kB).map(([k, v]) => `   ${k.padEnd(7)} ${String(v.n).padStart(4)} requests ${String(v.kB).padStart(7)} kB`).join('\n'))
  console.log(`   from cache: ${r.fromCache}`)
  if (r.label === 'cold') console.log('   largest:\n' + r.top.map((t) => `     ${t}`).join('\n') + '\n   other: ' + r.other.join(' | ') + '\n   ' + r.headers.join('\n   '))
}
const out = flag('--json')
if (typeof out === 'string') writeFileSync(out, JSON.stringify(results, null, 2))
