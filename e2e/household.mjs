/**
 * Households acceptance (docs/archive/taste-design.md §5 S7, T4): a couple designs one home.
 * Omar does the taste flow as a couple → sends Sara the link → Sara (a fresh browser) does her own
 * S2–S5 → "Where you agree" → by room (Wright's split, one room flipped) → build → the design
 * carries both tastes and says who leads what. Then the tie-break path on desktop.
 * Usage: node e2e/household.mjs [baseUrl]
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
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    ...(process.env.E2E_PROXY ? [`--proxy-server=${process.env.E2E_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'] : [])],
})
let failures = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures++ }

/** Answer rounds (after the intake there are at most four; the flow moves on by itself). */
async function rounds(page, n = 5) {
  await page.waitForSelector('[data-testid=pair-round]')
  for (let i = 0; i < n; i++) {
    if (!(await page.$('[data-testid=pair-round]'))) return
    const before = await page.textContent('[data-testid=pair-round]')
    await page.click(`[data-testid=pair-${['a', 'b', 'a', 'a', 'b'][i % 5]}]`)
    await page.waitForFunction((b) => document.querySelector('[data-testid=pair-round]')?.textContent !== b, before, { timeout: 15000 })
  }
}

/** Skip the interview; keep the deck's dark, moody rooms (Omar) or its light, calm ones (Sara). */
const DARK = /charcoal|black|dark|walnut|moody|red|gilded|slate|concrete|grey|lacquer|brown/
async function swipes(page, likesDark) {
  await page.click('[data-testid=talk-skip]')
  for (let i = 0; i < 8; i++) {
    const id = (await page.getAttribute('[data-testid=swipe-card]', 'data-card')) ?? ''
    await page.click(DARK.test(id) === likesDark ? '[data-testid=swipe-keep]' : '[data-testid=swipe-pass]')
    await page.waitForFunction((x) => document.querySelector('[data-testid=swipe-card]')?.getAttribute('data-card') !== x, id)
  }
  await page.click('[data-testid=swipe-enough]')
}

async function omar(size) {
  const page = await browser.newPage({ viewport: size })
  await page.goto(`${base}/start/taste?plan=compound-3br-165`)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.click('[data-testid=who-couple]')
  await page.fill('[data-testid=name-me]', 'Omar')
  await page.fill('[data-testid=name-partner]', 'Sara')
  await page.click('[data-testid=who-next]')
  await page.click('[data-testid=live-next]')
  await swipes(page, true)
  await rounds(page)
  if (await page.$('[data-testid=pair-stop]')) await page.click('[data-testid=pair-stop]')
  await page.click('[data-testid=never-next]')
  await page.waitForSelector('[data-testid=invite-link]')
  const link = await page.inputValue('[data-testid=invite-link]')
  check(/\/start\/taste\/partner\?i=/.test(link), 'Omar gets a partner link')
  check((await page.textContent('[data-testid=invite-send]'))?.includes('Sara') ?? false, 'the button names Sara')
  await page.close()
  return link
}

async function sara(link, size, mode) {
  const ctx = await browser.newContext({ viewport: size })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(link)
  await page.waitForSelector('[data-testid=partner-banner]')
  check((await page.textContent('[data-testid=partner-banner]'))?.includes('Omar') ?? false, 'Sara sees who invited her')
  check((await page.textContent('[data-testid=taste-title]')) === 'How you live', 'Sara starts at how you live')
  await page.click('[data-testid=live-next]')
  await swipes(page, false)
  await rounds(page)
  if (await page.$('[data-testid=pair-stop]')) await page.click('[data-testid=pair-stop]')
  await page.click('[data-testid=veto-gloss]')
  await page.click('[data-testid=never-next]')
  await page.waitForSelector('[data-testid=agree-summary]')
  const summary = await page.textContent('[data-testid=agree-summary]')
  check(/Omar/.test(summary ?? '') && /Sara/.test(summary ?? ''), `S7 compares both by name ("${summary?.slice(0, 90)}…")`)
  await page.screenshot({ path: `${out}household-${size.width}-agree.png` })

  await page.click(`[data-testid=mode-${mode}]`)
  if (mode === 'rooms') {
    await page.waitForSelector('[data-testid=room-split]')
    await page.click('[data-testid=lead-reception-1]')
    await page.screenshot({ path: `${out}household-${size.width}-rooms.png` })
  }
  if (mode === 'tiebreak') {
    check(await page.isDisabled('[data-testid=agree-build]'), 'build waits for the tie-break')
    await page.click('[data-testid=tiebreak-start]')
    await page.waitForSelector('[data-testid=pair-round]')
    check(/Tie-break 1 of 2/.test((await page.textContent('[data-testid=pair-round]')) ?? ''), 'a two-choice tie-break round')
    for (const c of ['a', 'b']) {
      const before = await page.textContent('[data-testid=pair-round]')
      await page.click(`[data-testid=pair-${c}]`)
      await page.waitForFunction((b) => document.querySelector('[data-testid=pair-round]')?.textContent !== b || !!document.querySelector('[data-testid=agree-summary]'), before, { timeout: 15000 })
    }
    await page.waitForSelector('[data-testid=tiebreak-done]')
    check(true, 'tie-break done, back at S7')
  }
  await page.click('[data-testid=agree-build]')
  await page.waitForURL(/\/start\/budget\?.*household=1/)
  await page.waitForSelector('[data-testid=build]')
  check(/Omar and Sara/.test((await page.textContent('main')) ?? ''), 'budget step names the couple')
  await page.click('[data-testid=build]')
  await page.waitForURL(/\/design$/)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  const d = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.design.v1') ?? '{}'))
  check(d.household?.mode === mode && d.household.members.map((m) => m.name).join('+') === 'Omar+Sara', `design records the household (${d.household?.mode})`)
  check(d.taste?.vetoes?.includes('gloss'), "Sara's veto holds in the blend")
  if (mode === 'rooms') check(d.household.rooms.reception === 1, 'the reception follows Sara (flipped from the proposal)')
  await page.click('[data-testid=look-bar]')
  await page.waitForSelector('[data-testid=household-summary]')
  const hs = await page.textContent('[data-testid=household-summary]')
  check(/Omar/.test(hs ?? '') && /Sara/.test(hs ?? ''), `the style sheet says who leads what ("${hs}")`)
  await page.screenshot({ path: `${out}household-${size.width}-${mode}-design.png` })
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 2).join(' | ')}` : ''}`)
  await ctx.close()
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  console.log(`\n— ${size.width}×${size.height}`)
  const link = await omar(size)
  await sara(link, size, 'rooms')
  if (size.width > 1000) {
    console.log('  (tie-break)')
    await sara(link, size, 'tiebreak')
  }
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
