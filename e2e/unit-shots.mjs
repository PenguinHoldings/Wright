/**
 * Screenshots of every unit-page screen, in English and Arabic, at phone sizes
 * (docs/goal-unit-page.md §3, §5). Saves to docs/verification/unit-page/.
 * Usage: node e2e/unit-shots.mjs [baseUrl] [width] [only]   (app on :3000)
 */
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://localhost:3000'
const width = Number(process.argv[3] ?? 390)
const only = process.argv[4]
const out = 'docs/verification/unit-page'
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const errors = []
const screens = [
  ['landing', '/'],
  ['picker', '/c'],
  ['compound', '/c/mv-icity-new-cairo'],
  ['unit', '/c/mv-icity-new-cairo/3br-155?t=c'],
  ['room', '/c/mv-icity-new-cairo/3br-155/reception?t=c'],
  ['list', '/c/mv-icity-new-cairo/3br-155/list?t=c'],
  ['shared', '/c/mv-icity-new-cairo/3br-155?t=c&shared=1'],
]
for (const lang of ['en', 'ar']) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: lang === 'ar' ? 'ar-EG' : 'en-GB' })
  await ctx.addCookies([{ name: 'wright.lang', value: lang, url: base }])
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${lang}: ${e.message}`))
  for (const [name, path] of screens) {
    if (only && name !== only) continue
    await page.goto(`${base}${path}`, { waitUntil: 'networkidle', timeout: 120000 })
    await page.waitForTimeout(600)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (overflow > 1) errors.push(`${lang} ${name}: horizontal scroll ${overflow}px at ${width}`)
    await page.screenshot({ path: `${out}/${lang}-${width}-${name}.jpg`, fullPage: true, type: 'jpeg', quality: 80 })
    if (name === 'room') {
      await page.click('[data-testid=decision-sofa]').catch(() => page.click('[data-testid^=decision-]'))
      await page.waitForSelector('[data-testid=swap-sheet]')
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${out}/${lang}-${width}-swap.jpg`, type: 'jpeg', quality: 80 })
      await page.click('[data-testid=sheet-close]')
      await page.click('[data-testid=get-quotes]')
      await page.waitForSelector('[data-testid=lead-sheet]')
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${out}/${lang}-${width}-lead.jpg`, type: 'jpeg', quality: 80 })
    }
    console.log(`${lang} ${name}`)
  }
  await ctx.close()
}
await browser.close()
if (errors.length) { console.log(`problems:\n  ${errors.join('\n  ')}`); process.exit(1) }
// Which build these screenshots show: the server's build ID and the commit checked out.
const { execSync } = await import('node:child_process')
const { writeFileSync } = await import('node:fs')
const buildId = await fetch(`${base}/`).then((r) => r.text()).then((h) => /"b":"([^"]+)"|buildId":"([^"]+)"/.exec(h)?.slice(1).find(Boolean) ?? null).catch(() => null)
writeFileSync(`${out}/shots-${width}.json`, `${JSON.stringify({ width, base, commit: execSync('git rev-parse --short HEAD').toString().trim(), buildId, taken: new Date().toISOString() }, null, 1)}
`)
console.log('no page errors, no horizontal scroll')
