/**
 * A stranger's walk on a phone, timed and photographed: landing → unit → taste → budget → the empty
 * reception → "Design this room" → the designed room → the Design Book → Share. Counts taps and
 * seconds per step, and the share link's length. For judging the app version (branch `app`), not a pass/fail suite.
 * Usage: node e2e/app-walk.mjs <outDir> [baseUrl] [chromium|webkit] [--phone]   (app on :3000, API on :8000)
 *   --phone  (Chromium) a mid-range phone: CPU slowed 4x, 4G network (9 Mbit/s down, 150 ms latency);
 *            each step also reports the bytes it downloaded.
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
  // --phone renders on this machine's GPU (a window opens), as a phone would on its own; else software.
  : process.argv.includes('--phone')
    ? await chromium.launch({ headless: false, executablePath: process.env.CHROMIUM_PATH, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] })
    : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: engine !== 'webkit', hasTouch: true, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const phone = process.argv.includes('--phone') && engine === 'chromium'
if (phone) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
}
let bytes = 0
page.on('response', async (res) => { try { bytes += (await res.request().sizes()).responseBodySize } catch { /* aborted */ } })
page.on('dialog', (d) => d.accept())

const steps = []
let taps = 0, t = Date.now(), n = 0
const tap = async (sel, opts) => { await page.click(sel, opts); taps++ }
const step = async (name) => {
  const s = { step: name, seconds: Math.round((Date.now() - t) / 100) / 10, taps, kB: Math.round(bytes / 1024) }
  steps.push(s)
  console.log(`${String(++n).padStart(2)} ${name.padEnd(28)} ${String(s.seconds).padStart(6)} s  ${String(taps).padStart(3)} taps so far  ${String(s.kB).padStart(6)} kB`)
  bytes = 0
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
  await page.waitForSelector('[data-testid=swipe-card] img', { timeout: 90000 })
  await step('swipe-deck')
  for (let i = 0; i < 12 && !(await page.$('[data-testid=swipe-enough]')); i++) {
    const id = await page.getAttribute('[data-testid=swipe-card]', 'data-card')
    await tap(i % 3 === 2 ? '[data-testid=swipe-pass]' : '[data-testid=swipe-keep]')
    await page.waitForFunction((prev) => document.querySelector('[data-testid=swipe-card]')?.getAttribute('data-card') !== prev, id, { timeout: 15000 }).catch(() => {})
  }
  await step('swipes-done')
  await tap('[data-testid=swipe-enough]')

  await page.waitForURL(/\/design/, { timeout: 60000 })
  await page.waitForSelector('[data-testid=room-designing], [data-testid=room-designed], [data-testid=gate-buy]', { timeout: 120000 })
  await step('designer-at-work')
  await page.waitForSelector('[data-testid=stage-loading][data-hidden="true"]', { timeout: 240000 }).catch(() => {})
  await step('apartment-shown-3d')
  if (await page.$('[data-testid=gate-buy]')) await finish('a gate appeared before the first room')
  await page.waitForSelector('[data-testid=room-designed]', { timeout: 420000 })
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 }).catch(() => {})
  await page.waitForTimeout(3000)
  await step('designed-room')

  // A callout opens the swap sheet for its piece.
  const callout = await page.$('[data-testid^=callout-]')
  if (callout) {
    await callout.click({ force: true }); taps++
    await page.waitForSelector('[data-testid=option-sheet]', { timeout: 15000 })
    await page.waitForTimeout(600)
    await step('swap-sheet')
    await page.click('[data-testid=option-sheet] button[aria-label=Close]')
  }

  // Share: the picture and a short link (the share sheet is replaced by the clipboard here).
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s) => { window.__shared = s } }, configurable: true })
  })
  await tap('[data-testid=share-room]')
  await page.waitForFunction(() => !!window.__shared || /didn’t work/.test(document.querySelector('[data-testid=share-room]')?.textContent ?? ''), null, { timeout: 60000 })
  const link = await page.evaluate(() => window.__shared ?? null)
  await step('shared')
  if (!link) await finish('sharing failed')
  console.log(`share link: ${link} (${link.length} characters)`)
  steps.push({ step: 'share-link', link, length: link.length })

  // What the person they send it to sees.
  const friend = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const res = await friend.goto(link, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await friend.waitForSelector('[data-testid=shared-image]', { timeout: 60000 })
  const loaded = await friend.$eval('[data-testid=shared-image]', (img) => img.complete && img.naturalWidth > 0)
  const og = await friend.$eval('meta[property="og:image"]', (m) => m.getAttribute('content')).catch(() => null)
  steps.push({ step: 'friend-opens', status: res?.status(), pictureLoaded: loaded, ogImage: og })
  console.log(`friend opens the link: ${res?.status()} · picture loaded: ${loaded} · preview image: ${og}`)
  await friend.waitForTimeout(1500)
  await friend.screenshot({ path: `${out}/${engine}-${String(++n).padStart(2, '0')}-friend-view.png`, fullPage: true }).catch(() => {})
  await friend.close()

  // Make it real: the lead form.
  await tap('[data-testid=make-real]')
  await page.waitForSelector('[data-testid=lead-sheet]')
  await page.fill('[data-testid=lead-name]', 'Nour Test'); taps++
  await page.fill('[data-testid=lead-phone]', '01001234567'); taps++
  await page.fill('[data-testid=lead-area]', 'New Cairo'); taps++
  await step('lead-form')
  await tap('[data-testid=lead-send]')
  await page.waitForSelector('[data-testid=lead-done]', { timeout: 30000 })
  await step('lead-sent')
  await finish()
} catch (e) {
  await finish(e.message.split('\n')[0])
}
