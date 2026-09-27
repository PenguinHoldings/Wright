/**
 * M7 acceptance: save a design, change it, reopen the saved version from "Your designs".
 * Runs against a backend in dev auth (no Supabase) — sign-in is skipped there by design.
 * Usage: node e2e/save.mjs [baseUrl]
 */
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const base = process.argv[2] ?? 'http://localhost:3000'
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
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto(`${base}/start/budget?plan=compound-3br-165&look=boho`)
  await page.click('[data-testid=grade-lux]')
  await page.click('[data-testid=build]')
  await page.waitForURL(/\/design$/)
  await page.waitForSelector('[data-testid=status]:text("ready")', { state: 'attached', timeout: 120_000 })
  const design = () => page.evaluate(() => localStorage.getItem('wright.design.v1'))
  const saved = await design()

  await page.click('[data-testid=save]')
  await page.waitForSelector('[data-testid=save][data-state=saved]', { timeout: 15_000 })
  check(true, 'Save → Saved')

  // Change the design after saving: the button becomes Save again.
  await page.evaluate(() => { localStorage.setItem('wright.design.v1', '{}') })
  await page.goto(`${base}/start/budget?plan=compound-3br-165&look=quiet-luxury`)
  await page.click('[data-testid=grade-ultra_super_lux]')
  await page.click('[data-testid=build]')
  await page.waitForURL(/\/design$/)
  check((await design()) !== saved, 'a different design is now open')

  await page.goto(`${base}/designs`)
  await page.waitForSelector('[data-testid=design-open]', { timeout: 15_000 })
  const names = await page.locator('[data-testid=design-open]').allInnerTexts()
  check(names.some((n) => n.includes('Boho')), `saved design listed (${names.length} total)`)
  await page.locator('[data-testid=design-open]', { hasText: 'Boho' }).first().click()
  await page.waitForURL(/\/design$/)
  await page.waitForSelector('[data-testid=status]:text("ready")', { state: 'attached', timeout: 120_000 })
  const reopened = JSON.parse(await design())
  check(reopened.look === 'boho' && reopened.grade === 'lux', `reopened the saved design (${reopened.look}, ${reopened.grade})`)
  check(JSON.stringify(reopened) === saved, 'reopened design is identical to what was saved')

  // Save again updates the same project (revision check path), no conflict.
  const put = page.waitForResponse((r) => /\/api\/projects\/[^/]+$/.test(r.url()) && r.request().method() === 'PUT')
  await page.click('[data-testid=save]')
  check((await put).status() === 200, 'saving the reopened design updates the same project')
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
  await context.close()
}
await browser.close()
console.log(failures ? `\n${failures} failure(s)` : '\nall passed')
process.exit(failures ? 1 : 0)
