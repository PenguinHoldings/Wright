/**
 * The Wright package acceptance (docs/archive/REWORK.md §5): bill of quantities, trade drawings, buying plan
 * and checklists for a design, printable to PDF; and the Design Book of a taste design speaks of
 * its own style (not the nearest look).
 * Usage: node e2e/package.mjs [baseUrl]
 */
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const base = process.argv[2] ?? 'http://localhost:3000'
const out = process.env.E2E_OUT ?? fileURLToPath(new URL('../docs/verification/', import.meta.url))
mkdirSync(out, { recursive: true })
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
  // The message and where it was thrown (the first frames), so a failure says what to look at.
  page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim().slice(0, 90)).join(' < ')}`))
  // A look design, by deep link, then the package.
  await page.goto(`${base}/design?plan=compound-3br-165&look=quiet-luxury&grade=super_lux`)
  await page.waitForFunction(() => !!localStorage.getItem('wright.design.v1'), null, { timeout: 30000 })
  // The whole package: a visitor sees a sample of it until they unlock.
  await page.evaluate(() => localStorage.setItem('wright.unlocked', '1'))
  await page.goto(`${base}/package`)
  await page.waitForSelector('[data-testid=pkg-boq]')
  const lines = await page.$$eval('[data-testid=boq-line]', (xs) => xs.length)
  check(lines >= 40, `bill of quantities: ${lines} lines`)
  const trades = await page.$$eval('[data-testid=pkg-boq] h3', (xs) => xs.map((x) => x.textContent))
  check(['Electrical', 'Plumbing', 'Gypsum', 'Aluminium', 'AC'].every((t) => trades.includes(t)), `trades in contractor order (${trades.join(', ')})`)
  await page.screenshot({ path: `${out}package-${size.width}-boq.png`, fullPage: false })

  await page.click('[data-testid=pkg-tab-drawings]')
  await page.waitForSelector('[data-testid=pkg-drawings]')
  const sheets = await page.$$eval('svg.sheet', (xs) => xs.map((x) => x.getAttribute('data-testid')))
  check(['sheet-plan', 'sheet-electrical', 'sheet-plumbing', 'sheet-ceiling', 'sheet-kitchen'].every((k) => sheets.includes(k)) && sheets.filter((k) => k === 'sheet-tiling').length >= 3, `drawings: ${sheets.length} sheets`)
  await page.locator('[data-testid=sheet-electrical]').screenshot({ path: `${out}package-${size.width}-electrical.png` })

  await page.click('[data-testid=pkg-tab-buying]')
  const buys = await page.$$eval('[data-testid=buy-line]', (xs) => xs.length)
  check(buys >= 20, `buying plan: ${buys} items`)
  await page.click('[data-testid=pkg-tab-checklists]')
  const checks = await page.$$eval('[data-testid=check-item]', (xs) => xs.length)
  check(checks >= 40, `checklists: ${checks} items across the stages`)

  if (size.width > 1000) {
    await page.emulateMedia({ media: 'print' })
    // Print the whole package (every section), as the Save-as-PDF button does.
    await page.evaluate(() => document.querySelector('[data-testid=pkg-tab-boq]')?.click())
    const pdf = `${out}package.pdf`
    await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true })
    check(statSync(pdf).size > 50_000, `package prints to PDF (${Math.round(statSync(pdf).size / 1024)} KB)`)
    await page.emulateMedia({ media: 'screen' })
  }

  // A taste design's book speaks of its style.
  await page.goto(`${base}/start/taste?plan=compound-2br-126`)
  await page.evaluate(() => localStorage.removeItem('wright.taste.v1'))
  await page.reload()
  await page.click('[data-testid=who-solo]')
  await page.click('[data-testid=live-next]')
  await page.click('[data-testid=talk-skip]')
  for (let i = 0; i < 8; i++) { await page.click(i % 3 ? '[data-testid=swipe-keep]' : '[data-testid=swipe-pass]'); await page.waitForTimeout(150) }
  await page.click('[data-testid=swipe-enough]')
  await page.waitForSelector('[data-testid=pair-round]')
  check(/2-bedroom|reception/.test((await page.textContent('[data-testid=pair-round]')) ?? ''), 'the 2-bedroom card starts the 2-bedroom flow')
  for (let i = 0; i < 10; i++) {
    if (await page.$('[data-testid=pair-stop]') || !(await page.$('[data-testid=pair-round]'))) break
    const b = await page.textContent('[data-testid=pair-round]').catch(() => null)
    if (!b) break
    // Answer once the round has built, as a person would (software rendering compiles shaders on the main thread).
    await page.waitForFunction(() => !document.body.innerText.includes('Building your'), null, { timeout: 90000 }).catch(() => {})
    // …and has read what differs (the hint is worked out just after the round paints).
    await page.waitForSelector('[data-testid=pair-hint]', { timeout: 30000 }).catch(() => {})
    if (!(await page.click('[data-testid=pair-a]', { timeout: 5000 }).then(() => true, () => false))) break
    await page.waitForFunction((x) => document.querySelector('[data-testid=pair-round]')?.textContent !== x, b, { timeout: 15000 })
  }
  if (await page.$('[data-testid=pair-stop]')) await page.click('[data-testid=pair-stop]')
  await page.click('[data-testid=never-next]')
  const style = await page.textContent('[data-testid=style-name]')
  await page.click('[data-testid=taste-concepts]')
  await page.waitForSelector('[data-testid=concepts]', { timeout: 150000 })
  await page.click('[data-testid=taste-build]')
  await page.waitForURL(/\/start\/budget\?plan=compound-2br-126/)
  await page.click('[data-testid=build]')
  await page.waitForURL(/\/design$/)
  await page.goto(`${base}/book`)
  await page.waitForSelector('[data-testid=design-book]')
  const h1 = await page.textContent('[data-testid=design-book] h1')
  check(h1?.startsWith(style ?? '~') && /2-bedroom/.test(h1 ?? ''), `the Design Book is titled with the style (${h1})`)
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 2).join(' | ')}` : ''}`)
  await page.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
