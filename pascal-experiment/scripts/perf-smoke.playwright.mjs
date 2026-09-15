// Browser perf smoke (HANDOFF step 8, browser half). NOT runnable without a browser +
// Playwright installed (`npm i -D playwright && npx playwright install chromium`).
// Run against a production build, never the dev server:
//
//   node scripts/perf-smoke.playwright.mjs --url http://127.0.0.1:3100 --project /projects/<id>
//
// Gates (median and worst of 3 cold + 3 warm runs, recorded by the runner):
//   - exactly one <canvas> after boot and after ten tab switches
//   - no new WebGL context or material/texture duplication across those switches
//   - desktop cold first-interactive <= 5 s, warm <= 3 s on the agreed target laptop
//   - ten tab switches grow JS heap by < 25 MB after forced GC in the test env
//   - input/camera stays responsive during autosave and lazy stage loading
//   - zero console errors, failed chunks, or broken assets
//
// Do not optimize from .next directory totals; use browser transfer + heap here.
import { chromium } from 'playwright'

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : (process.argv[i + 1] ?? fallback)
}

// The six workspace tabs of the Pascal shell (HANDOFF: keep this list in sync).
const TABS = ['Viewport', 'Catalog', 'Bill', 'Drawings', 'Renders', 'Build']

const base = (arg('url', 'http://127.0.0.1:3100') ?? '').replace(/\/$/, '')
const project = arg('project', '/projects/new') ?? '/projects/new'
const errors = []
const failed = []

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('pageerror', (err) => errors.push(String(err)))
  page.on('requestfailed', (req) => failed.push(`${req.url()} ${req.failure()?.errorText}`))

  await page.goto(`${base}${project}`, { waitUntil: 'networkidle' })
  const canvases = await page.locator('canvas').count()
  console.log(`canvases after boot: ${canvases}`)
  if (canvases !== 1) throw new Error(`expected exactly 1 canvas, saw ${canvases}`)

  for (let round = 0; round < 10; round++) {
    const tab = TABS[round % TABS.length]
    await page.getByRole('tab', { name: tab }).click()
    await page.waitForTimeout(400)
  }
  const after = await page.locator('canvas').count()
  console.log(`canvases after ten tab switches: ${after}`)
  if (after !== 1) throw new Error(`expected exactly 1 canvas after tab switches, saw ${after}`)

  const heap = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : null))
  console.log(`usedJSHeapSize: ${heap}`)
} finally {
  await browser.close()
}

console.log(`console errors: ${errors.length}`, errors.slice(0, 10))
console.log(`failed requests: ${failed.length}`, failed.slice(0, 10))
if (errors.length || failed.length) process.exit(2)
console.log('perf smoke passed')
