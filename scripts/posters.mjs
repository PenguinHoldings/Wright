/**
 * Capture poster stills of every look × plan from the running app (the real 3D stage), for
 * poster-first loading, the home gallery and the look picker.
 *   app/public/posters/<plan>__<look>.jpg            dollhouse overview
 *   app/public/posters/<plan>__<look>__reception.jpg  reception, eye level
 * Usage: [GPU=1] node scripts/posters.mjs [baseUrl]   (app must be running; GPU=1 for release posters)
 */
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const base = process.argv[2] ?? 'http://localhost:3000'
const out = resolve(import.meta.dirname, '..', 'app', 'public', 'posters')
mkdirSync(out, { recursive: true })
const looks = ['sand-linen', 'quiet-luxury', 'neo-classic', 'boho']
const plans = ['compound-3br-165', 'compound-2br-126']
const browser = await chromium.launch({
  // CHROMIUM_PATH, else the sandbox's Chromium when present, else Playwright's own.
  executablePath: process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined),
  // GPU=1: capture on the real GPU, with the full render quality (ambient occlusion, reflections —
  // app/viewer/quality.tsx); the software renderer gets the plain path.
  args: process.env.GPU ? ['--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    // E2E_PROXY: behind an egress proxy (the Draco decoder for real models comes from gstatic).
    ...(process.env.E2E_PROXY ? [`--proxy-server=${process.env.E2E_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'] : [])],
})
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
for (const plan of plans) {
  for (const look of looks) {
    for (const room of [null, 'reception']) {
      const url = `${base}/bake?plan=${plan}&look=${look}&grade=super_lux${room ? `&room=${room}` : ''}`
      await page.goto(url)
      await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent?.startsWith('ready'), null, { timeout: 240000 })
      // Real product models stream in after the scene is ready; wait for them to land.
      await page.waitForLoadState('networkidle').catch(() => {})
      await page.waitForTimeout(4000)
      const png = await page.screenshot()
      const file = resolve(out, `${plan}__${look}${room ? `__${room}` : ''}.jpg`)
      await sharp(png).resize(1200).jpeg({ quality: 78, mozjpeg: true }).toFile(file)
      console.log('✓', file.split('/').pop())
    }
  }
}
await browser.close()
