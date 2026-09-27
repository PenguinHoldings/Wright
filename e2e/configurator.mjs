/**
 * M3 acceptance: drive the configurator like a person, at phone and desktop sizes.
 *   open design → room → tap the sofa on the canvas → pick an option → total changes →
 *   switch look → switch grade. Screenshots land in docs/verification/.
 * Usage: node e2e/configurator.mjs [baseUrl]
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const base = process.argv[2] ?? 'http://localhost:3000'
const out = process.env.E2E_OUT ?? fileURLToPath(new URL('../docs/verification/', import.meta.url))
const sizes = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]
const browser = await chromium.launch({
  // CHROMIUM_PATH, else the sandbox's Chromium when present, else Playwright's own.
  executablePath: process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    // E2E_PROXY: reach a deployed site from a sandbox whose egress goes through a proxy.
    ...(process.env.E2E_PROXY ? [`--proxy-server=${process.env.E2E_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'] : [])],
})
let failures = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures++ }

for (const size of sizes) {
  console.log(`\n— ${size.name} ${size.width}×${size.height}`)
  const page = await browser.newPage({ viewport: { width: size.width, height: size.height } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const totalSel = size.name === 'desktop' ? '[data-testid=total-desktop]' : '[data-testid=total]'
  const ready = () => page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })

  await page.goto(`${base}/design?plan=compound-3br-165&look=sand-linen&grade=super_lux&e2e=1`)
  await ready()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${out}${size.name}-1-overview.png` })
  const total0 = await page.textContent(totalSel)
  const value0 = await page.getAttribute(totalSel, 'data-value')
  check(/EGP/.test(total0 ?? ''), `total shown (${total0})`)

  await page.click('[data-testid=room-chip-reception]')
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${out}${size.name}-2-reception.png` })

  const at = await page.evaluate(() => window.__wright?.project('reception.sofa.0'))
  check(!!at?.visible, `sofa projects on screen (${at ? Math.round(at.x) + ',' + Math.round(at.y) : 'none'})`)
  if (at) await page.mouse.click(at.x, at.y)
  const sheet = await page.waitForSelector('[data-testid=option-sheet]', { timeout: 10000 }).catch(() => null)
  check(!!sheet, 'tapping the sofa opens its options')
  if (sheet) {
    check((await sheet.textContent())?.includes('Sofa') ?? false, 'sheet is for the sofa')
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${out}${size.name}-3-sofa-options.png` })
    const other = await page.$('[data-testid=option]:not(:has(svg))')
    const optionId = await other?.getAttribute('data-option-id')
    await other?.click()
    await page.waitForTimeout(1500)
    const value1 = await page.getAttribute(totalSel, 'data-value')
    check(value1 !== value0, `swap changed the total (EGP ${value0} → ${value1}, ${optionId})`)
  }

  await page.click('[data-testid=look-bar]')
  await page.click('[data-testid=look-option][data-look-id=neo-classic]')
  await page.waitForTimeout(2500)
  const lookText = await page.textContent('[data-testid=look-bar]')
  check(lookText?.includes('Neo-Classic') ?? false, 'look switched to Neo-Classic')
  await page.click('[data-testid=grade-option][data-grade=ultra_super_lux]')
  await page.waitForTimeout(2500)
  await page.keyboard.press('Escape')
  const total2 = await page.textContent(totalSel)
  check(/Ultra/.test(await page.textContent('[data-testid=look-bar]') ?? ''), `grade switched (${total2})`)
  await page.screenshot({ path: `${out}${size.name}-4-neoclassic-ultra.png` })
  check(errors.length === 0, `no page errors ${errors.length ? errors.slice(0, 2).join(' | ') : ''}`)
  await page.close()
}
await browser.close()
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed')
process.exit(failures ? 1 : 0)
