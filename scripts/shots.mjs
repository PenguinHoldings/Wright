/**
 * Quick visual check: capture rooms of a design from the running app (production build on :3000).
 *   node scripts/shots.mjs <plan> <look> <room,room,…> [outPrefix]
 * Screenshots land in docs/verification/<outPrefix>-<room>.png. Used to judge realism changes.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const [plan = 'compound-3br-165', look = 'boho', rooms = 'reception', prefix = 'shot'] = process.argv.slice(2)
const base = process.env.BASE ?? 'http://localhost:3000'
const out = fileURLToPath(new URL('../docs/verification/', import.meta.url))
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
for (const room of rooms.split(',')) {
  await page.goto(`${base}/bake?plan=${plan}&look=${look}&grade=super_lux&room=${room}`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 240000 })
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(3500)
  await page.screenshot({ path: `${out}${prefix}-${room}.png` })
  console.log('✓', `${prefix}-${room}.png`)
}
await browser.close()
