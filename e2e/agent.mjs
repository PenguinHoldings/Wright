/**
 * M5 acceptance: the designer agent through the real UI, backend and engine (stand-in designer
 * when no OPENROUTER_API_KEY), at desktop and phone sizes.
 * Usage: node e2e/agent.mjs [baseUrl]   (app on :3000, backend on :8000)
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
  const total = () => page.getAttribute(size.name === 'desktop' ? '[data-testid=total-desktop]' : '[data-testid=total]', 'data-value').then(Number)
  const ask = async (q) => {
    await page.fill('[data-testid=composer-input] >> visible=true', q)
    await page.click('[data-testid=composer-send] >> visible=true')
  }
  await page.goto(`${base}/design?plan=compound-3br-165&look=sand-linen&grade=super_lux`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  const t0 = await total()

  await ask('make the reception floor warmer')
  const bar = await page.waitForSelector('[data-testid=preview-bar]', { timeout: 30000 }).catch(() => null)
  check(!!bar, 'agent change arrives as a preview')
  const tPreview = await total()
  check(tPreview !== t0, `preview shows the new total (${t0} → ${tPreview})`)
  await page.click('[data-testid=preview-before]')
  await page.waitForTimeout(400)
  check((await total()) === t0, 'Before shows the saved design')
  await page.click('[data-testid=preview-after]')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${out}${size.name}-agent-preview.png` })
  await page.click('[data-testid=preview-keep]')
  await page.waitForTimeout(400)
  check(!(await page.$('[data-testid=preview-bar]')) && (await total()) === tPreview, 'Keep commits the change')

  await ask('fit it into 2.5 million')
  await page.waitForSelector('[data-testid=preview-bar]', { timeout: 30000 })
  const tBudget = await total()
  check(tBudget <= 2_500_000, `budget respected (${tBudget})`)
  await page.click('[data-testid=preview-undo]')
  await page.waitForTimeout(400)
  check((await total()) === tPreview, 'Undo discards the proposal')

  await ask('which look suits me? I love rattan and plants')
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=composer-reply]')].some((e) => /Boho/.test(e.textContent ?? '')), null, { timeout: 30000 }).catch(() => null)
  const replies = await page.$$eval('[data-testid=composer-reply]', (els) => els.map((e) => e.textContent).join(' | '))
  check(/Boho/.test(replies), 'taste question → Boho recommended')
  await page.screenshot({ path: `${out}${size.name}-agent-recommend.png` })
  await page.goto(`${base}/start/look?plan=compound-3br-165`)
  await page.fill('[data-testid=taste-input]', 'warm wood, rattan, plants, nothing formal')
  await page.click('[data-testid=taste-ask]')
  const ranked = await page.waitForSelector('[data-testid=taste-results]', { timeout: 30000 }).catch(() => null)
  check(!!ranked && /Boho/.test(await ranked.textContent()), 'look step: taste helper ranks Boho first')
  check(errors.length === 0, `no page errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close()
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed')
process.exit(failures ? 1 : 0)
