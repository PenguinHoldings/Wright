/**
 * The AI designer as the main surface (docs/archive/REWORK.md §2.5), with the no-key stand-in on :8000:
 * the composer opens with this home and three useful asks; bill questions are answered from the
 * real bill; in a taste design "a little warmer" moves the taste and previews the whole home.
 * Usage: node e2e/designer.mjs [baseUrl]   (app on :3000, backend on :8000)
 */
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const base = process.argv[2] ?? 'http://localhost:3000'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
let failures = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures++ }

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  console.log(`\n— ${size.width}×${size.height}`)
  const page = await browser.newPage({ viewport: size })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}/design?plan=compound-3br-165&look=sand-linen&grade=super_lux`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  if (size.width > 1000) {
    const opening = await page.textContent('[data-testid=composer-opening]')
    check(/Sand & Linen, EGP/.test(opening ?? ''), `opens with this home (${opening?.slice(0, 50)}…)`)
  }
  const chips = await page.$$eval('[data-testid=composer-chip]', (xs) => [...new Set(xs.map((x) => x.textContent))])
  check(chips.length >= 3 && chips.some((c) => /electrical/.test(c ?? '')), `suggests next asks (${chips.join(' · ')})`)
  await page.locator('[data-testid=composer-chip]:visible', { hasText: 'electrical' }).first().click()
  await page.waitForSelector('[data-testid=composer-reply]', { timeout: 30000 })
  const reply = await page.locator('[data-testid=composer-reply]').last().textContent()
  check(/Electrical: EGP [\d,]+ in materials/.test(reply ?? ''), `answers from the real bill (${reply?.slice(0, 70)})`)

  // A taste design: the designer moves the taste, previewing the whole home.
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('wright.design.v1'))
    d.taste = { scales: { lightness: [0.6, 0.3], temperature: [0, 0.4], saturation: [-0.3, 0.4] }, sets: {}, multi: {}, vetoes: [], heroes: [] }
    localStorage.setItem('wright.design.v1', JSON.stringify(d))
  })
  await page.goto(`${base}/design`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  const t0 = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.design.v1')).taste.scales.temperature[0])
  await page.locator('[data-testid=composer-input]:visible').fill('make it a little warmer')
  await page.locator('[data-testid=composer-send]:visible').click()
  await page.waitForSelector('[data-testid=preview-keep]', { timeout: 30000 }).catch(() => null)
  const keep = await page.$('[data-testid=preview-keep]')
  check(!!keep, 'the change is previewed (keep / undo)')
  if (keep) {
    await keep.click()
    await page.waitForTimeout(500)
    const t1 = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.design.v1')).taste.scales.temperature[0])
    check(t1 > t0, `kept: the taste moved warmer (${t0} → ${t1})`)
  }
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 2).join(' | ')}` : ''}`)
  await page.close()
}
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
