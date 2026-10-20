/**
 * A gallery of the screens changed lately, photographed from the running app — for looking over
 * the work. Usage: node e2e/gallery.mjs <outDir>   (production build + API running; opens a window)
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const out = process.argv[2]
if (!out) throw new Error('usage: gallery.mjs <outDir>')
mkdirSync(out, { recursive: true })
const base = 'http://localhost:3000'
const LOOK = '/design?plan=compound-3br-165&look=quiet-luxury&grade=super_lux'
const browser = await chromium.launch({ headless: false, executablePath: process.env.CHROMIUM_PATH, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] })
const ready = (p) => p.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 240000 })
const shot = async (p, name, clip) => { await p.screenshot({ path: `${out}/${name}.png`, ...(clip ? { clip } : {}) }); console.log('✓', name) }
const slow = async (ctx, p, mbit) => (await ctx.newCDPSession(p)).send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (mbit * 1e6) / 8, uploadThroughput: 1e6 / 8 })
const step = async (name, fn) => { try { await fn() } catch (e) { console.log('✗', name, String(e.message).split('\n')[0]) } }

// 1–2. The wait on a phone: the plan drawing itself, then the furniture counter.
await step('loading', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await ctx.newPage()
  await slow(ctx, p, 3)
  await p.goto(base + LOOK, { waitUntil: 'domcontentloaded' })
  await p.waitForSelector('[data-testid=stage-loading] svg')
  await p.waitForTimeout(2500)
  await shot(p, '01-loading-plan-draws-itself')
  await p.waitForSelector('[data-testid=stage-arriving]', { timeout: 180000 })
  await p.waitForTimeout(700)
  await shot(p, '02-furniture-arriving-counter')
  await ctx.close()
})

// 3. The budget step's button once pressed, and the page skeleton (the package page before its script runs).
await step('budget', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await ctx.newPage()
  await p.goto(`${base}/start/budget?plan=compound-3br-165&look=sand-linen`)
  await p.waitForSelector('[data-testid=build]')
  await slow(ctx, p, 0.3)
  await p.click('[data-testid=build]', { noWaitAfter: true })
  await p.waitForTimeout(250)
  await shot(p, '03-build-button-pressed')
  await ctx.close()
  const noJs = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false })
  const q = await noJs.newPage()
  await q.goto(`${base}/package`)
  await shot(q, '04-page-skeleton')
  await noJs.close()
})

// 5–9. Kitchen shapes, the bathtub and the television (desktop, the 3D half of the screen).
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await ctx.newPage()
const stage = { x: 0, y: 0, width: 860, height: 800 }
await step('rooms', async () => {
  await page.goto(`${base}${LOOK}&e2e=1`)
  await ready(page)
  await page.click('[data-testid=room-chip-kitchen]')
  for (const id of ['l-shape', 'u-shape', 'one-wall']) {
    await page.click(`[data-testid=layout-${id}]`)
    await ready(page)
    await page.waitForTimeout(2500)
    await shot(page, `05-kitchen-${id}`, stage)
  }
  await page.click('[data-testid=room-chip-bath]')
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.__wright.lookAt([4.6, 7.5, 2.5], [4.6, 9.8, 0.3]))
  await page.waitForTimeout(2500)
  await shot(page, '06-bathroom-walk-in-shower', stage)
  await page.click('[data-testid=layout-vanity-west-tub]')
  await ready(page)
  await page.evaluate(() => window.__wright.lookAt([4.6, 7.5, 2.5], [4.6, 9.8, 0.3]))
  await page.waitForTimeout(2500)
  await shot(page, '07-bathroom-bathtub', stage)
  await page.click('[data-testid=room-chip-living]')
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.__wright.lookAt([13.5, 2.7, 1.4], [12.8, 0.1, 0.9]))
  await page.waitForTimeout(2500)
  await shot(page, '08-television-on-the-media-unit', stage)
})

// 10–13. The designer-led room: empty, designed, a change in words previewed.
await step('designer', async () => {
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('wright.design.v1')); d.designer = true; d.rooms = {}; localStorage.setItem('wright.design.v1', JSON.stringify(d)) })
  await page.goto(`${base}/design`)
  await ready(page)
  await page.click('[data-testid=room-chip-reception]')
  await page.waitForSelector('[data-testid=design-room]')
  await page.waitForTimeout(2500)
  await shot(page, '09-empty-room-design-this-room')
  await page.click('[data-testid=design-room]')
  await page.waitForSelector('[data-testid=room-designed]', { timeout: 240000 })
  await ready(page)
  await page.waitForTimeout(2500)
  await shot(page, '10-room-designed-composer-chips')
  await page.locator('[data-testid=composer-chip]:visible', { hasText: 'No rug' }).first().click()
  await page.waitForSelector('[data-testid=preview-bar]', { timeout: 60000 })
  await page.waitForTimeout(3000)
  await shot(page, '11-change-in-words-previewed')
  await page.click('[data-testid=preview-keep]')
})

// 14. The package as a sample, with the unlock.
await step('package', async () => {
  await page.evaluate(() => localStorage.removeItem('wright.unlocked'))
  await page.goto(`${base}/package`)
  await page.waitForSelector('[data-testid=pkg-locked]')
  await shot(page, '12-package-sample-and-unlock')
  await page.evaluate(() => document.querySelector('[data-testid=pkg-more]')?.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(400)
  await shot(page, '13-package-what-is-held-back')
})
await browser.close()
