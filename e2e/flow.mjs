/**
 * M4 acceptance: the whole product flow at desktop and phone sizes.
 * home → unit → look → budget → build → 3D → Design Book → share link (SSR + OG tags) → PDF.
 * Usage: node e2e/flow.mjs [baseUrl]
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const base = process.argv[2] ?? 'http://localhost:3000'
const out = process.env.E2E_OUT ?? fileURLToPath(new URL('../docs/verification/', import.meta.url))
const browser = await chromium.launch({
  // CHROMIUM_PATH, else the sandbox's Chromium when present, else Playwright's own.
  executablePath: process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    // E2E_PROXY: reach a deployed site from a sandbox whose egress goes through a proxy.
    ...(process.env.E2E_PROXY ? [`--proxy-server=${process.env.E2E_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'] : [])],
})
let failures = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures++ }

for (const size of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  console.log(`\n— ${size.name}`)
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height } })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  const page = await context.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(navigator, 'share', { value: undefined }) } catch { /* noop */ } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = (n) => page.screenshot({ path: `${out}${size.name}-flow-${n}.png`, fullPage: false })
  const t0 = Date.now()

  await page.goto(`${base}/`)
  await shot('1-home')
  await page.click('[data-testid=cta-start]')
  await page.waitForURL(/\/start$/)
  await shot('2-unit')
  // The ready-made looks are no longer offered from the unit step (the product is designer-led: the unit
  // cards lead to the taste flow, e2e/taste.mjs). The route still answers, and this suite still walks it.
  await page.goto(`${base}/start/look?plan=compound-3br-165`)
  await page.waitForURL(/\/start\/look/)
  await page.waitForTimeout(500)
  await shot('3-look')
  await page.click('[data-testid=look-quiet-luxury]')
  await page.waitForURL(/\/start\/budget/)
  await page.click('[data-testid=mode-budget]')
  const slider = page.locator('[data-testid=budget-slider]')
  const [min, max] = await slider.evaluate((el) => [+el.min, +el.max])
  await slider.evaluate((el, v) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, String(Math.round((min + (max - min) * 0.3) / 50000) * 50000))  // 30%: lands between two grades → a mixed fit (35% happens to be all Super Lux)
  await page.waitForFunction(() => /Lux:/.test(document.querySelector('[data-testid=budget-mix]')?.textContent ?? ''), null, { timeout: 30000 })
  const mix = await page.textContent('[data-testid=budget-mix]')
  check(/Super Lux|Ultra/.test(mix ?? ''), `budget fitter upgraded some rooms (${mix?.slice(0, 80)}…)`)
  await shot('4-budget')
  await page.click('[data-testid=build]')
  await page.waitForURL(/\/design$/)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  check(true, `design ready in ${Math.round((Date.now() - t0) / 1000)} s from home`)
  await page.waitForTimeout(1500)
  await shot('5-design')

  await page.goto(`${base}/book`)
  await page.waitForSelector('[data-testid=design-book]')
  const bookTotal = await page.textContent('[data-testid=book-total]')
  check((await page.textContent('[data-testid=book-grade]')) === 'Mixed', 'book carries the budget-fitted mix of grades')
  check(/EGP/.test(bookTotal ?? ''), `Design Book renders (${bookTotal})`)
  check((await page.textContent('[data-testid=design-book]'))?.includes('Quiet Luxury') ?? false, 'book is for the chosen look')
  await shot('6-book')
  await page.click('[data-testid=share]')
  await page.waitForTimeout(500)
  const url = await page.evaluate(() => navigator.clipboard.readText())
  check(/\/s\//.test(url), `share link created (${url.length} chars)`)

  // Fetch the raw server HTML through the browser's network stack (same proxy/TLS as the page).
  const html = await (await page.request.get(url)).text()
  if (!/og:title/.test(html)) console.log('  share page HTML head:', html.slice(0, 300).replace(/\s+/g, ' '))
  check(/<meta property="og:title" content="Quiet Luxury/.test(html), 'share page has og:title')
  check(/<meta property="og:image" content="http[^"]+posters\//.test(html), 'share page has absolute og:image')
  check(/data-testid="design-book"/.test(html), 'share page is server-rendered')
  await page.goto(url)
  await page.waitForSelector('[data-testid=design-book]')
  check((await page.textContent('[data-testid=book-total]')) === bookTotal, 'shared book matches the original total')
  if (size.name === 'desktop') {
    const pdf = await page.pdf({ format: 'A4', printBackground: true })
    check(pdf.length > 50_000, `PDF export (${Math.round(pdf.length / 1024)} KB)`)
    const { writeFileSync } = await import('node:fs')
    writeFileSync(`${out}design-book.pdf`, pdf)
  }
  check(errors.length === 0, `no page errors ${errors.slice(0, 2).join(' | ')}`)
  await context.close()
}
await browser.close()
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed')
process.exit(failures ? 1 : 0)
