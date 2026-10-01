/**
 * "Design and buy your home inside Wright": start from a room you love (a reference laid into the
 * apartment instantly), land in the 3D on that room, swap a piece with its buy status shown, then
 * Buy this home — orders per seller with retailer links, the workshop's made-to-measure order
 * (deposit, ready date) requested through the API, and what still needs a quote.
 * Usage: node e2e/buy.mjs [baseUrl]   (API on :8000 for the workshop request)
 */
import { existsSync, mkdirSync } from 'node:fs'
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
  page.on('pageerror', (e) => errors.push(e.message))

  // 1. Start from a room you love.
  await page.goto(`${base}/start/reference?plan=compound-3br-165`)
  await page.waitForSelector('[data-testid=reference]')
  const refs = await page.$$eval('[data-testid=reference]', (xs) => xs.map((x) => x.getAttribute('data-reference-id')))
  check(refs.length >= 5, `references to start from: ${refs.length}`)
  await page.screenshot({ path: `${out}buy-${size.width}-1-references.png` })
  await page.click('[data-testid=reference][data-reference-id=salon-cream-travertine]')
  await page.waitForURL(/\/design$/, { timeout: 20000 })
  check(true, 'one tap lays the reference into the apartment and opens the 3D')
  const placed = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.design.v1') ?? '{}'))
  const arr = placed.rooms?.reception?.arrangement
  check(!!arr && arr.placements.length >= 6 && (placed.custom ?? []).length >= 4, `the reception carries the reference: ${arr?.placements.length ?? 0} pieces, ${(placed.custom ?? []).length} made to measure`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 120000 }).catch(() => {})
  await page.screenshot({ path: `${out}buy-${size.width}-2-design.png` })

  // 2. Buy this home.
  await page.goto(`${base}/buy`)
  await page.waitForSelector('[data-testid=buy-summary]')
  const sellers = await page.$$eval('[data-testid=order]', (xs) => xs.map((x) => x.getAttribute('data-seller')))
  check(sellers.includes('Wright Workshop') && sellers.includes('IKEA'), `orders by seller: ${sellers.join(', ')}`)
  const links = await page.$$eval('[data-testid=order] a[href^="https://"]', (xs) => xs.length)
  check(links >= 5, `retail pieces link straight to the retailer: ${links} links`)
  const summary = await page.textContent('[data-testid=buy-summary]')
  check(/Orderable now/.test(summary) && /Due today/.test(summary) && /All in by/.test(summary), 'summary: orderable now, due today, ready date')
  await page.screenshot({ path: `${out}buy-${size.width}-3-buy.png`, fullPage: true })

  // 3. Request the workshop order (desktop only — one request per run).
  if (size.width > 1000) {
    await page.fill('[data-testid=order-name]', 'Test Buyer')
    await page.fill('[data-testid=order-phone]', '+20 100 000 0000')
    await page.click('[data-testid=order-send]')
    const sent = await page.waitForSelector('[data-testid=order-sent]', { timeout: 15000 }).then(() => true).catch(() => false)
    check(sent, 'workshop order requested (no charge until the workshop confirms)')
  }
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 2).join(' | ')}` : ''}`)
  await page.close()
}
await browser.close()
if (failures) { console.log(`\n${failures} check(s) failed`); process.exit(1) }
console.log('\nall checks passed')
