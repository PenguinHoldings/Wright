/**
 * Headless screenshot of an app URL: waits for [data-testid=status] to read "ready".
 * Usage: node scripts/shot.mjs <url> <out.png> [width] [height] [timeoutMs]
 */
import { chromium } from 'playwright'

const [url, out, width = '1280', height = '800', timeout = '90000'] = process.argv.slice(2)
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    // E2E_PROXY: reach a deployed site from a sandbox whose egress goes through a proxy.
    ...(process.env.E2E_PROXY ? [`--proxy-server=${process.env.E2E_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'] : [])],
})
const page = await browser.newPage({ viewport: { width: +width, height: +height }, deviceScaleFactor: 1 })
const logs = []
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`))
const t0 = Date.now()
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: +timeout })
try {
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent?.startsWith('ready'), null, { timeout: +timeout })
} catch { logs.push('[shot] timed out waiting for ready') }
await page.waitForTimeout(1500)
await page.screenshot({ path: out })
console.log(`ready in ${Date.now() - t0} ms`)
console.log(logs.filter((l) => !/maxLeafSize|transformedNormalView|Download the React DevTools|HMR/.test(l)).slice(0, 40).join('\n'))
await browser.close()
