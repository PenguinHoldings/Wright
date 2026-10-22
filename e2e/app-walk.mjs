/**
 * A stranger's walk through the unit pages on a phone, timed, in English and then Arabic
 * (docs/goal-unit-page.md §6, §8): landing → area → compound → unit → tier → room → swap → list →
 * share → the friend's view → "Get 3 quotes". Fails on any page error, a missing step, horizontal
 * scroll, or a tap target under 44 px; prints the timings and writes them to <outDir>/<engine>-walk.json.
 *
 * Usage: node e2e/app-walk.mjs <outDir> [baseUrl] [chromium|webkit] [--phone]
 *   --phone  (Chromium) a mid-range phone: CPU slowed 4x, 4G (9 Mbit/s down, 150 ms latency).
 * Timings mean something against a production build (`npm run build && npm run start`), not `next dev`.
 * The lead goes to the configured API (a local one in development).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, webkit } from 'playwright'

const out = process.argv[2]
const base = process.argv[3] ?? 'http://localhost:3000'
const engine = process.argv[4] ?? 'chromium'
const phone = process.argv.includes('--phone') && engine === 'chromium'
if (!out) throw new Error('usage: app-walk.mjs <outDir> [baseUrl] [chromium|webkit] [--phone]')
mkdirSync(out, { recursive: true })

const COMPOUND = 'mv-icity-new-cairo', UNIT = '3br-155', AREA = 'new-cairo'
const browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const report = { engine, phone, base, langs: {}, errors: [], problems: [], ignoredPrefetchAborts: 0 }

async function context(lang) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: engine !== 'webkit',
    locale: lang === 'ar' ? 'ar-EG' : 'en-GB',
  })
  // No share sheet in a test browser: the link goes to the clipboard, which we read back.
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s) => { window.__shared = s } }, configurable: true })
  })
  const page = await ctx.newPage()
  // WebKit reports a background link prefetch cut short by navigating away ("…?_rsc=… due to access
  // control checks") as a page error; nothing failed for the visitor. Counted, not hidden.
  page.on('pageerror', (e) => (/_rsc=.*access control checks/.test(e.message) ? report.ignoredPrefetchAborts++ : report.errors.push(`${lang}: ${e.message}`)))
  page.on('dialog', (d) => d.dismiss())
  if (phone) {
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  return { ctx, page }
}

/** Layout checks on whatever screen is showing: no sideways scroll, every control at least 44 px tall. */
async function checkScreen(page, lang, name) {
  const r = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth
    const small = [...document.querySelectorAll('a[href], button, select, input:not([type=hidden]), [role=button]')]
      .filter((el) => {
        const b = el.getBoundingClientRect()
        if (!b.width || !b.height || el.closest('p, li > span, figcaption, footer, [data-tap-exempt]')) return false // links inside a sentence
        return b.height < 43.5
      })
      .map((el) => `${el.tagName.toLowerCase()}${el.dataset.testid ? `[${el.dataset.testid}]` : ''} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`)
    return { overflow, small }
  })
  if (r.overflow > 1) report.problems.push(`${lang} ${name}: horizontal scroll ${r.overflow}px`)
  for (const s of r.small) report.problems.push(`${lang} ${name}: tap target under 44 px: ${s}`)
}

/** Click, then time until `ready` is visible (ms). */
async function timed(page, click, ready) {
  const t0 = Date.now()
  await click()
  await page.waitForSelector(ready, { state: 'visible', timeout: 60000 })
  return Date.now() - t0
}

const text = (page, sel) => page.$eval(sel, (el) => el.textContent)

async function walk(lang) {
  const m = {}
  const { ctx, page } = await context(lang)
  const cookiesBefore = await ctx.cookies()
  const shot = (name) => page.screenshot({ path: `${out}/${engine}-${lang}-${name}.jpg`, type: 'jpeg', quality: 80 }).catch(() => {})

  // Landing, in the language asked for (a link with ?lang= sets it and is remembered).
  await page.goto(`${base}/?lang=${lang}`, { waitUntil: 'load', timeout: 120000 })
  // Proof the visit starts fresh: no cookies beforehand, and the landing document came over the network.
  m.freshStart = { cookiesBefore: cookiesBefore.length, landingBytesOverNetwork: await page.evaluate(() => performance.getEntriesByType('navigation')[0]?.transferSize ?? null) }
  m.landingLcpMs = await page.evaluate(() => new Promise((res) => {
    new PerformanceObserver((l) => { const e = l.getEntries().at(-1); res(Math.round(e.renderTime || e.startTime)) }).observe({ type: 'largest-contentful-paint', buffered: true })
    setTimeout(() => res(null), 4000)
  }))
  if ((await page.getAttribute('html', 'lang')) !== lang) report.problems.push(`${lang}: <html lang> is not ${lang}`)
  if (lang === 'ar' && (await page.getAttribute('html', 'dir')) !== 'rtl') report.problems.push('ar: page is not right to left')
  await checkScreen(page, lang, 'landing'); await shot('01-landing')

  // Picker → area → compound → unit.
  m.pickerMs = await timed(page, () => page.click('[data-testid=find-unit]'), '[data-testid=compound-search]')
  await page.click(`[data-testid=area-${AREA}]`)
  await page.waitForSelector(`[data-testid=compound-${COMPOUND}]`)
  await checkScreen(page, lang, 'picker'); await shot('02-picker')
  m.compoundMs = await timed(page, () => page.click(`[data-testid=compound-${COMPOUND}]`), `[data-testid=unit-${UNIT}]`)
  await checkScreen(page, lang, 'compound'); await shot('03-compound')

  // The unit page is usable when its tier switch answers: tap the unit, then keep trying Premium.
  const t0 = Date.now()
  await page.click(`[data-testid=unit-${UNIT}]`)
  await page.waitForSelector('[data-testid=unit-total]', { timeout: 60000 })
  m.unitVisibleMs = Date.now() - t0
  const before = await text(page, '[data-testid=unit-total]')
  for (let i = 0; i < 100; i++) {
    await page.click('[data-testid=tier-premium]').catch(() => {})
    if ((await text(page, '[data-testid=unit-total]')) !== before) break
    await page.waitForTimeout(50)
  }
  m.unitUsableMs = Date.now() - t0
  if ((await text(page, '[data-testid=unit-total]')) === before) report.problems.push(`${lang}: the tier switch did not change the total`)
  await checkScreen(page, lang, 'unit'); await shot('04-unit-premium')

  // Room.
  const room = await page.getAttribute('[data-testid^=room-]', 'data-testid')
  // What the room tap waited on: the slowest requests that finished during it.
  const during = []
  const onDone = (r) => { const t = r.timing(); during.push({ ms: Math.round(t.responseEnd), type: r.resourceType(), url: r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 80), host: new URL(r.url()).host }) }
  page.on('requestfinished', onDone)
  m.roomMs = await timed(page, () => page.click(`[data-testid=${room}]`), '[data-testid=room-board]')
  page.off('requestfinished', onDone)
  m.roomSlowest = during.sort((x, y) => y.ms - x.ms).slice(0, 5)
  await page.waitForSelector('[data-testid=room-total]')
  await checkScreen(page, lang, 'room'); await shot('05-room')

  // Swap: open the sofa (or the first decision), pick another option, time until the totals change.
  await page.click('[data-testid=decision-sofa]').catch(() => page.click('[data-testid^=decision-]'))
  await page.waitForSelector('[data-testid=swap-sheet]')
  await checkScreen(page, lang, 'swap'); await shot('06-swap')
  m.swapMs = await page.evaluate(() => new Promise((res) => {
    const total = document.querySelector('[data-testid=room-total]'), bar = document.querySelector('[data-testid=bar-total]')
    const was = [total.textContent, bar.textContent]
    const pick = [...document.querySelectorAll('[data-testid=swap-choose]')].find((b) => !b.disabled)
    const t = performance.now()
    const mo = new MutationObserver(() => {
      if (total.textContent !== was[0] && bar.textContent !== was[1]) { mo.disconnect(); res(Math.round(performance.now() - t)) }
    })
    mo.observe(document.body, { subtree: true, childList: true, characterData: true })
    pick.click()
    setTimeout(() => { mo.disconnect(); res(null) }, 3000)
  }))
  if (m.swapMs === null) report.problems.push(`${lang}: a swap did not update the room and unit totals`)
  await shot('07-swapped')

  // Back to the unit (the swap rides along in the link), then the shopping list.
  await page.goBack()
  await page.waitForSelector('[data-testid=open-list]')
  m.listMs = await timed(page, () => page.click('[data-testid=open-list]'), '[data-testid=store-group]')
  if (!(await page.$('[data-testid=scope]'))) report.problems.push(`${lang}: the list has no contractor scope`)
  await checkScreen(page, lang, 'list'); await shot('08-list')
  await page.goBack()
  await page.waitForSelector('[data-testid=share]')

  // Share, then open the link as a friend would: no cookie, a fresh browser.
  await page.click('[data-testid=share]')
  const link = await page.waitForFunction(() => window.__shared, null, { timeout: 10000 }).then((h) => h.jsonValue())
  m.shareLinkLength = link.length
  const friend = await context(lang === 'ar' ? 'en' : 'ar') // a friend whose browser speaks the other language
  await friend.ctx.clearCookies()
  await friend.page.goto(link, { waitUntil: 'load', timeout: 120000 })
  await friend.page.waitForSelector('[data-testid=make-yours]')
  if ((await friend.page.getAttribute('html', 'lang')) !== lang) report.problems.push(`${lang}: the shared link did not open in the sender's language`)
  if ((await text(friend.page, '[data-testid=unit-total]')) !== (await text(page, '[data-testid=unit-total]'))) report.problems.push(`${lang}: the friend sees a different total`)
  await checkScreen(friend.page, lang, 'shared')
  await friend.page.screenshot({ path: `${out}/${engine}-${lang}-09-friend.jpg`, type: 'jpeg', quality: 80 }).catch(() => {})
  await friend.page.click('[data-testid=make-yours]')
  await friend.page.waitForSelector('[data-testid=make-yours]', { state: 'detached', timeout: 30000 })
    .catch(() => report.problems.push(`${lang}: "Make it yours" still shows the friend view`))
  if (new URL(friend.page.url()).searchParams.get('shared')) report.problems.push(`${lang}: "Make it yours" kept the shared flag`)
  await friend.ctx.close()

  // Lead.
  await page.click('[data-testid=get-quotes]')
  await page.waitForSelector('[data-testid=lead-sheet]')
  await checkScreen(page, lang, 'lead')
  await page.fill('[data-testid=lead-name]', 'Walk Test')
  await page.fill('[data-testid=lead-phone]', '01001234567')
  await page.selectOption('[data-testid=lead-handover]', { index: 2 })
  await shot('10-lead')
  m.leadMs = await timed(page, () => page.click('[data-testid=lead-send]'), '[data-testid=lead-done]')
  await shot('11-lead-done')

  await ctx.close()
  return m
}

let failed = null
for (const lang of ['en', 'ar']) {
  try {
    report.langs[lang] = await walk(lang)
    console.log(`${engine}${phone ? ' --phone' : ''} ${lang}:`, report.langs[lang])
  } catch (e) {
    failed = `${lang}: ${e.message.split('\n')[0]}`
    break
  }
}
await browser.close()
if (failed) report.problems.push(`stopped: ${failed}`)
writeFileSync(`${out}/${engine}${phone ? '-phone' : ''}-walk.json`, `${JSON.stringify(report, null, 2)}\n`)
const bad = [...new Set(report.errors.map((e) => `page error: ${e}`)), ...report.problems]
if (bad.length) { console.log(`problems:\n  ${bad.join('\n  ')}`); process.exit(1) }
console.log('walk passed: no page errors, every step reached')
