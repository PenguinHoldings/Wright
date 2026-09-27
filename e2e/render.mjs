/**
 * M6 acceptance: capture the exact 3D frame → upload → render job → image in the room's renders
 * and the Design Book. Without FAL_KEY the job returns the capture (labelled), same path.
 * Usage: node e2e/render.mjs [baseUrl]   (app :3000 + backend :8000)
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
  const page = await browser.newPage({ viewport: { width: size.width, height: size.height } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}/design?plan=compound-3br-165&look=boho&grade=super_lux`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  await page.click('[data-testid=room-chip-reception]')
  await page.waitForTimeout(2500)
  const cap = await page.waitForSelector('[data-testid=capture]', { timeout: 10000 }).catch(() => null)
  check(!!cap, 'capture button in Room view')
  await cap?.click()
  const opener = await page.waitForSelector('[data-testid=renders-open]', { timeout: 120000 }).catch(() => null)
  const alert = await page.$('[role=alert]')
  check(!!opener, `render finished${alert ? ` (alert: ${await alert.textContent()})` : ''}`)
  if (opener) {
    await opener.click()
    await page.waitForSelector('[data-testid=renders-sheet] figure img')
    await page.waitForTimeout(800)
    const dims = await page.$eval('[data-testid=renders-sheet] figure img', (img) => [img.naturalWidth, img.naturalHeight])
    check(dims[0] > 300 && dims[1] > 200, `render image loads (${dims.join('×')})`)
    await page.screenshot({ path: `${out}${size.name}-render.png` })
    await page.keyboard.press('Escape')
    await page.goto(`${base}/book`)
    const inBook = await page.waitForSelector('[data-testid=book-renders] img', { timeout: 15000 }).catch(() => null)
    check(!!inBook, 'render appears in the Design Book')
  }
  check(errors.length === 0, `no page errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close()
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed')
process.exit(failures ? 1 : 0)
