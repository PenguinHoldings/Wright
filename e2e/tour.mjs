/**
 * A tour of the app's pages: for each, what a first visit downloads and a screenshot at phone and
 * desktop size — for seeing where a page is heavy or a screen is rough.
 * Usage: node e2e/tour.mjs <outDir> [baseUrl]   (production build running; a look design is opened first
 * so the pages that need a design have one)
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const out = process.argv[2]
const base = process.argv[3] ?? 'http://localhost:3000'
if (!out) throw new Error('usage: tour.mjs <outDir> [baseUrl]')
mkdirSync(out, { recursive: true })
const ROUTES = [['home', '/'], ['start', '/start'], ['look', '/start/look?plan=compound-3br-165'], ['budget', '/start/budget?plan=compound-3br-165&look=sand-linen'], ['taste', '/start/taste?plan=compound-3br-165'], ['draw', '/start/draw'], ['book', '/book'], ['package', '/package'], ['buy', '/buy'], ['designs', '/designs']]

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
// A design for the pages that read one.
const seed = await browser.newPage()
await seed.goto(`${base}/design?plan=compound-3br-165&look=sand-linen&grade=super_lux`)
await seed.waitForFunction(() => !!localStorage.getItem('wright.design.v1'), null, { timeout: 60000 })
const design = await seed.evaluate(() => localStorage.getItem('wright.design.v1'))
await seed.close()

for (const [name, path] of ROUTES) {
  for (const [label, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]]) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    await page.addInitScript((d) => localStorage.setItem('wright.design.v1', d), design)
    let js = 0, all = 0, n = 0
    page.on('response', async (res) => { let b = 0; try { b = (await res.request().sizes()).responseBodySize } catch { /* aborted */ } all += b; n++; if (/\.js(\?|$)/.test(res.url())) js += b })
    const t0 = Date.now()
    await page.goto(`${base}${path}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {})
    const ms = Date.now() - t0
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${out}/${name}-${label}.png` })
    if (label === 'phone') console.log(`${name.padEnd(8)} ${path.padEnd(52)} script ${String(Math.round(js / 1024)).padStart(5)} kB · all ${String(Math.round(all / 1024)).padStart(6)} kB in ${String(n).padStart(3)} requests · idle after ${ms} ms`)
    await context.close()
  }
}
await browser.close()
