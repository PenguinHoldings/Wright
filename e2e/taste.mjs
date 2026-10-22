/**
 * Taste acceptance (docs/archive/taste-design.md §5, T3): the whole taste flow at desktop and phone sizes.
 * unit → who → how you live → designer interview → swipe deck → A/B rounds on the live 3D → never → brief + style card
 * (sliders move the style) → budget → configurator (style bar, style sheet, "Why this?").
 * Usage: node e2e/taste.mjs [baseUrl]   (app on :3000; backend on :8000 for real models)
 */
import { existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const SANDBOX_CHROMIUM = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'

const base = process.argv[2] ?? 'http://localhost:3000'
const out = process.env.E2E_OUT ?? fileURLToPath(new URL('../docs/verification/', import.meta.url))
mkdirSync(out, { recursive: true })
const sizes = [{ name: 'desktop', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]
const browser = await chromium.launch({
  // CHROMIUM_PATH, else the sandbox's Chromium when present, else Playwright's own.
  executablePath: process.env.CHROMIUM_PATH ?? (existsSync(SANDBOX_CHROMIUM) ? SANDBOX_CHROMIUM : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    ...(process.env.E2E_PROXY ? [`--proxy-server=${process.env.E2E_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'] : [])],
})
let failures = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures++ }

for (const size of sizes) {
  console.log(`\n— ${size.name} ${size.width}×${size.height}`)
  const page = await browser.newPage({ viewport: { width: size.width, height: size.height } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = (n) => page.screenshot({ path: `${out}taste-${size.name}-${n}.png` })
  const title = () => page.textContent('[data-testid=taste-title]')

  await page.goto(`${base}/start`)
  await page.evaluate(() => localStorage.clear())
  await page.click('[data-testid=unit-compound-3br-165]')
  await page.waitForURL(/\/start\/taste/)
  await page.waitForSelector('[data-testid=who-solo]')
  check((await title()) === "Who's designing?", 'S1 who is designing')
  await page.click('[data-testid=who-couple]')
  await page.fill('[data-testid=name-me]', 'Omar')
  await page.fill('[data-testid=name-partner]', 'Sara')
  await page.click('[data-testid=who-next]')

  check((await title()) === 'How you live', 'S2 how you live')
  await page.click('[data-testid=life-kids]')
  await page.click('[data-testid=live-next]')

  // The designer interview: two real answers (scripted replies without a model), then pictures.
  await page.waitForSelector('[data-testid=talk-designer]')
  check((await title()) === 'Tell me how you live.', 'the interview opens with the designer')
  check(/place where you felt completely at home/.test((await page.textContent('[data-testid=talk-designer]')) ?? ''), 'the designer opens with a question about life, not style')
  await page.fill('[data-testid=talk-input]', "My grandmother's flat in Zamalek: sun, high ceilings, warm wood")
  await page.click('[data-testid=talk-send]')
  await page.waitForSelector('[data-testid=talk-heard]', { timeout: 90000 })
  const heard = await page.textContent('[data-testid=talk-heard]')
  check(/light|warm|wood/.test(heard ?? ''), `the designer shows what it heard (${heard})`)
  check((await page.$$('[data-testid=talk-designer]')).length === 2, 'the designer asks a follow-up')
  await page.click('[data-testid=talk-quick]')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=talk-designer]').length === 3, null, { timeout: 90000 })
  await shot('1-talk')
  await page.click('[data-testid=talk-skip]')

  // The deck: keep light rooms, pass dark ones, love a detail; the model learns live.
  await page.waitForSelector('[data-testid=swipe-card] img')
  check((await title()) === 'Could you live here?', 'the swipe deck')
  const cards = []
  for (let i = 0; i < 10; i++) {
    const id = await page.getAttribute('[data-testid=swipe-card]', 'data-card')
    cards.push(id)
    if (i === 1) await page.click('[data-testid=element-0]')
    await page.click(i % 4 === 3 ? '[data-testid=swipe-pass]' : i === 1 ? '[data-testid=swipe-love]' : '[data-testid=swipe-keep]')
    await page.waitForFunction((prev) => document.querySelector('[data-testid=swipe-card]')?.getAttribute('data-card') !== prev, id, { timeout: 10000 })
    if (i === 2) await shot('2-swipe')
  }
  check(new Set(cards).size === cards.length, `ten different rooms, chosen adaptively (${cards.slice(0, 4).join(', ')}…)`)
  check((await page.$$('[data-testid=swipe-learned]')).length > 0, 'what Wright is learning shows while swiping')
  const before = await page.getAttribute('[data-testid=swipe-card]', 'data-card')
  await page.click('[data-testid=swipe-undo]')
  check((await page.getAttribute('[data-testid=swipe-card]', 'data-card')) !== before, 'undo brings the last room back')
  await page.click('[data-testid=swipe-keep]')
  await page.click('[data-testid=swipe-enough]')

  await page.waitForSelector('[data-testid=pair-round]')
  await page.waitForFunction(() => !!document.querySelector('[data-testid=pair-stage] canvas'), null, { timeout: 60000 })
  await page.waitForTimeout(size.name === 'phone' ? 6000 : 4000)
  await shot('2-pair-a')
  await page.click('[data-testid=pair-show-b]')
  check((await page.getAttribute('[data-testid=pair-stage]', 'data-shown')) === 'b', 'S4 flips to version B')
  await page.waitForTimeout(3000)
  await shot('3-pair-b')
  const t0 = Date.now()
  let rounds = 0
  // After the interview and the deck only a few rounds are needed; the flow moves on by itself.
  for (const c of ['a', 'b', 'a', 'both', 'a', 'b']) {
    const before = await page.textContent('[data-testid=pair-round]')
    await page.click(`[data-testid=pair-${c}]`)
    await page.waitForFunction((b) => document.querySelector('[data-testid=pair-round]')?.textContent !== b, before, { timeout: 15000 })
    rounds++
    if (!(await page.$('[data-testid=pair-round]'))) break
  }
  const perRound = (Date.now() - t0) / rounds
  check(perRound < 10000, `S4 each round under 10 s (${Math.round(perRound)} ms)`)
  check(rounds <= 4, `after the intake, at most four rounds in their own home (${rounds})`)
  if (await page.$('[data-testid=pair-stop]')) await page.click('[data-testid=pair-stop]')

  await page.waitForSelector('[data-testid=veto-grey]')
  check((await title()) === 'Anything you never want?', 'S5 vetoes')
  await page.click('[data-testid=veto-grey]')
  await page.click('[data-testid=never-next]')

  await page.waitForSelector('[data-testid=style-card]')
  const name0 = await page.textContent('[data-testid=style-name]')
  check(!!name0 && name0.length > 3, `S6 style card names the taste (${name0})`)
  const card = await page.textContent('[data-testid=style-card]')
  check(/You like/.test(card ?? ''), 'S6 says what was learned')
  check(/grey/.test(card ?? ''), 'S6 lists the veto')
  await page.waitForTimeout(4000)
  await page.waitForSelector('[data-testid=brief]', { timeout: 90000 })
  const brief = await page.textContent('[data-testid=brief]')
  check(((await page.textContent('[data-testid=brief-headline]')) ?? '').length > 3 && /What I heard/.test(brief ?? ''), `the designer's brief (${await page.getAttribute('[data-testid=brief]', 'data-by')})`)
  check(/You said|You loved|You kept/.test(brief ?? ''), 'the brief traces what it heard to what they said and did')
  await shot('4-card')
  for (let i = 0; i < 3; i++) { await page.click('[data-testid=slider-light-down]'); await page.waitForTimeout(300) }
  const name1 = await page.textContent('[data-testid=style-name]')
  check(name1 !== name0 || (await page.textContent('[data-testid=style-card]')) !== card, `a slider changes the style (${name1})`)

  // Three directions, each built into the apartment: the rooms themselves differ.
  await page.click('[data-testid=taste-concepts]')
  await page.waitForSelector('[data-testid=concepts]', { timeout: 150000 })
  check((await page.$$('[data-testid^=concept-]:not([data-testid^=concept-room]):not([data-testid=concept-stage]):not([data-testid=concept-program])')).length === 3, 'three concepts presented')
  await page.waitForFunction(() => !!document.querySelector('[data-testid=concept-stage] canvas'), null, { timeout: 60000 })
  const progA = await page.textContent('[data-testid=concept-program]')
  await page.click('[data-testid=concept-signature]')
  const progB = await page.textContent('[data-testid=concept-program]')
  check(progA !== progB, `concepts change the rooms' programme ("${progB?.slice(0, 60)}")`)
  await page.waitForTimeout(3000)
  await shot('4b-concepts')
  await page.click('[data-testid=taste-build]')
  await page.waitForURL(/\/start\/budget\?.*taste=1/)
  await page.waitForSelector('[data-testid=build]')
  await page.click('[data-testid=build]')
  await page.waitForURL(/\/design$/)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  await page.waitForTimeout(2000)
  await shot('5-configurator')
  const bar = await page.textContent('[data-testid=style-bar-name]')
  check(bar?.startsWith(name1?.split(',')[0] ?? '~') ?? false, `configurator shows the style (${bar})`)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.design.v1') ?? '{}'))
  check(!!saved.taste && saved.taste.vetoes.includes('grey') && saved.taste.lifestyle?.includes('kids'), 'design carries the profile, veto and lifestyle')

  await page.click('[data-testid=look-bar]')
  await page.waitForSelector('[data-testid=taste-sheet]')
  const total0 = await page.getAttribute(size.name === 'desktop' ? '[data-testid=total-desktop]' : '[data-testid=total]', 'data-value')
  await page.click('[data-testid=taste-sheet] [data-testid=slider-warm-up]')
  await page.waitForTimeout(1500)
  await shot('6-style-sheet')
  const total1 = await page.getAttribute(size.name === 'desktop' ? '[data-testid=total-desktop]' : '[data-testid=total]', 'data-value')
  check(total0 !== total1, `a slider in the configurator changes the home (EGP ${total0} → ${total1})`)
  await page.keyboard.press('Escape')

  // Reload with the test probe (the design reloads from storage).
  await page.goto(`${base}/design?e2e=1`)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  await page.click('[data-testid=room-chip-reception]')
  await page.waitForTimeout(2500)
  const at = await page.evaluate(() => window.__wright?.project('reception.sofa.0'))
  if (at?.visible) await page.mouse.click(at.x, at.y)
  const sheet = await page.waitForSelector('[data-testid=option-sheet]', { timeout: 10000 }).catch(() => null)
  check(!!sheet, 'tapping the sofa opens options ranked for the taste')
  if (sheet) {
    const whys = await page.$$eval('[data-testid=why]', (xs) => xs.map((x) => x.textContent))
    check(whys.length > 0, `options say why ("${whys[0]}")`)
    await shot('7-why-this')
  }

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 2).join(' | ')}` : ''}`)
  await page.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
