/**
 * A stranger's walk on a phone, timed and photographed: landing → unit → taste → budget → the empty
 * reception → "Design this room" → the designed room → the Design Book → Share. Counts taps and
 * seconds per step, and the share link's length. For judging the app version (branch `app`), not a pass/fail suite.
 * Usage: node e2e/app-walk.mjs <outDir> [baseUrl] [chromium|webkit]   (app on :3000, API on :8000)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, webkit } from 'playwright'

const out = process.argv[2]
const base = process.argv[3] ?? 'http://localhost:3000'
const engine = process.argv[4] ?? 'chromium'
if (!out) throw new Error('usage: app-walk.mjs <outDir> [baseUrl] [chromium|webkit]')
mkdirSync(out, { recursive: true })

const browser = engine === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: engine !== 'webkit', hasTouch: true, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('dialog', (d) => d.accept())

const steps = []
let taps = 0, t = Date.now(), n = 0
const tap = async (sel, opts) => { await page.click(sel, opts); taps++ }
const step = async (name) => {
  const s = { step: name, seconds: Math.round((Date.now() - t) / 100) / 10, taps }
  steps.push(s)
  console.log(`${String(++n).padStart(2)} ${name.padEnd(28)} ${String(s.seconds).padStart(6)} s  ${String(taps).padStart(3)} taps so far`)
  await page.screenshot({ path: `${out}/${engine}-${String(n).padStart(2, '0')}-${name}.png` }).catch(() => {})
  t = Date.now()
}
const finish = async (why) => {
  if (why) { console.log(`stopped: ${why}`); await page.screenshot({ path: `${out}/${engine}-stopped.png` }).catch(() => {}) }
  writeFileSync(`${out}/${engine}-walk.json`, JSON.stringify({ engine, steps, taps, errors, stopped: why ?? null }, null, 2))
  if (errors.length) console.log(`page errors:\n  ${[...new Set(errors)].join('\n  ')}`)
  await browser.close()
  process.exit(0)
}

try {
  await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 120000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'networkidle' })
  await step('landing')

  await tap('a[href="/start"]')
  await page.waitForSelector('[data-testid=unit-compound-3br-165]', { timeout: 60000 })
  await step('pick-unit')

  await tap('[data-testid=unit-compound-3br-165]')
  await page.waitForSelector('[data-testid=who-solo]', { timeout: 60000 })
  await step('who')
  await tap('[data-testid=who-solo]')
  await page.waitForSelector('[data-testid=live-next]', { timeout: 30000 })
  await step('how-you-live')
  await tap('[data-testid=live-next]')

  await page.waitForSelector('[data-testid=talk-designer]', { timeout: 60000 })
  await step('interview')
  await tap('[data-testid=talk-skip]')

  await page.waitForSelector('[data-testid=swipe-card] img', { timeout: 60000 })
  await step('swipe-deck')
  for (let i = 0; i < 12; i++) {
    if (await page.$('[data-testid=swipe-enough]') && i >= 8) break
    const id = await page.getAttribute('[data-testid=swipe-card]', 'data-card')
    await tap(i % 3 === 2 ? '[data-testid=swipe-pass]' : '[data-testid=swipe-keep]')
    await page.waitForFunction((prev) => document.querySelector('[data-testid=swipe-card]')?.getAttribute('data-card') !== prev, id, { timeout: 15000 }).catch(() => {})
  }
  await step('swipe-done')
  await tap('[data-testid=swipe-enough]')

  await page.waitForSelector('[data-testid=pair-round]', { timeout: 90000 })
  await page.waitForFunction(() => !!document.querySelector('[data-testid=pair-stage] canvas'), null, { timeout: 90000 })
  await page.waitForTimeout(5000)
  await step('this-or-that-3d')
  for (const c of ['a', 'b', 'a', 'a', 'b', 'a']) {
    if (!(await page.$('[data-testid=pair-round]'))) break
    const before = await page.textContent('[data-testid=pair-round]')
    await tap(`[data-testid=pair-${c}]`)
    await page.waitForFunction((b) => document.querySelector('[data-testid=pair-round]')?.textContent !== b, before, { timeout: 30000 }).catch(() => {})
  }
  if (await page.$('[data-testid=pair-stop]')) await tap('[data-testid=pair-stop]')

  await page.waitForSelector('[data-testid=never-next]', { timeout: 60000 })
  await step('never')
  await tap('[data-testid=never-next]')

  await page.waitForSelector('[data-testid=style-card]', { timeout: 90000 })
  await page.waitForSelector('[data-testid=brief]', { timeout: 120000 }).catch(() => {})
  await step('style-card-and-brief')

  await tap('[data-testid=taste-concepts]')
  await page.waitForSelector('[data-testid=concepts]', { timeout: 180000 })
  await page.waitForTimeout(4000)
  await step('three-concepts')
  await tap('[data-testid=taste-build]')

  await page.waitForSelector('[data-testid=build]', { timeout: 60000 })
  await step('budget')
  await tap('[data-testid=build]')
  await page.waitForURL(/\/design/, { timeout: 60000 })
  await page.waitForSelector('[data-testid=design-room]', { timeout: 180000 })
  await page.waitForTimeout(3000)
  await step('empty-reception')

  await tap('[data-testid=design-room]')
  await page.waitForSelector('[data-testid=room-designing], [data-testid=gate-buy], [data-testid=room-designed]', { timeout: 30000 })
  if (await page.$('[data-testid=gate-buy]')) { await step('gate'); await finish('a gate appeared before the first room') }
  await page.waitForSelector('[data-testid=room-designed]', { timeout: 420000 })
  await page.waitForTimeout(4000)
  await step('designed-room')

  await page.goto(`${base}/book`, { waitUntil: 'networkidle', timeout: 120000 })
  await step('design-book')
  await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); navigator.clipboard.writeText = async (s) => { window.__shared = s } })
  await tap('[data-testid=share]')
  await page.waitForFunction(() => !!window.__shared, null, { timeout: 10000 })
  const link = await page.evaluate(() => window.__shared)
  console.log(`share link length: ${link.length} characters`)
  steps.push({ step: 'share-link', length: link.length })

  // What the person they send it to sees.
  const friend = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const res = await friend.goto(link, { waitUntil: 'networkidle', timeout: 120000 }).catch((e) => ({ status: () => `failed: ${e.message.split('\n')[0]}` }))
  steps.push({ step: 'friend-opens', status: res?.status?.() })
  console.log(`friend opens the link: ${res?.status?.()}`)
  await friend.screenshot({ path: `${out}/${engine}-${String(++n).padStart(2, '0')}-friend-view.png` }).catch(() => {})
  await finish()
} catch (e) {
  await finish(e.message.split('\n')[0])
}
