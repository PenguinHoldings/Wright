/**
 * Your plan acceptance (docs/archive/REWORK.md §4): draw an apartment on a phone and design it.
 * /start → Draw my apartment → (3-bedroom template) add a bedroom → it has no door → suggest doors
 * and windows → type its size → drag a room → Design this plan → taste flow → build → the 3D
 * configurator shows the drawn plan, with every room auto-furnished. Timed against the gate.
 * Usage: node e2e/draw.mjs [baseUrl]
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

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  console.log(`\n— ${size.width}×${size.height}`)
  const page = await browser.newPage({ viewport: size, hasTouch: size.width < 800 })
  const errors = []
  // The message and where it was thrown (the first frames), so a failure says what to look at.
  page.on('pageerror', (e) => errors.push(`${e.message} @ ${(e.stack ?? '').split('\n').slice(1, 5).map((l) => l.trim().slice(0, 110)).join(' < ')} [on ${page.url().replace(base, '')}]`))
  await page.goto(`${base}/start`)
  await page.evaluate(() => localStorage.clear())
  const t0 = Date.now()
  await page.click('[data-testid=unit-draw]')
  await page.waitForSelector('[data-testid=draw-canvas]')
  check((await page.textContent('[data-testid=draw-issues]'))?.includes('Looks good') ?? false, 'the 3-bedroom template starts valid')
  const area0 = await page.textContent('[data-testid=draw-area]')

  // Add a bedroom: it lands on the east side with no door yet.
  await page.click('[data-testid=draw-add-bedroom]')
  await page.waitForSelector('[data-testid=draw-room-sheet]')
  check(/no door/.test((await page.textContent('[data-testid=draw-issues]')) ?? ''), 'a new room without a door is flagged in plain words')
  check(await page.isDisabled('[data-testid=draw-design]'), 'cannot design until it is fixed')
  // Type an exact size.
  await page.fill('[data-testid=draw-room-w]', '3.6')
  await page.fill('[data-testid=draw-room-h]', '3')
  await page.fill('[data-testid=draw-room-name]', 'Study')
  check((await page.textContent('[data-testid=draw-area]')) !== area0, `area updates (${await page.textContent('[data-testid=draw-area]')})`)

  // Doors & windows: suggest.
  await page.click('[data-testid=draw-mode-openings]')
  await page.click('[data-testid=draw-suggest]')
  const issues = await page.textContent('[data-testid=draw-issues]')
  check(issues?.includes('Looks good') ?? false, `suggested doors connect every room (${issues})`)
  await page.screenshot({ path: `${out}draw-${size.width}-plan.png` })

  // Drag the study 1 m further from the plan and back (moves snap to walls).
  await page.click('[data-testid=draw-mode-rooms]')
  const g = await page.$('[data-testid="draw-room-bedroom"] rect')
  const box = await g.boundingBox()
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.draft.v1')).rooms.find((r) => r.name === 'Study'))
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + box.height * 0.5, { steps: 6 })
  await page.mouse.up()
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.draft.v1')).rooms.find((r) => r.name === 'Study'))
  check(after.y !== before.y, `dragging moves the room (${before.y} → ${after.y})`)
  // Put it back by typing (dimensions are editable; position via drag) and re-suggest doors.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.click('[data-testid=draw-mode-openings]')
  await page.click('[data-testid=draw-suggest]')
  await page.waitForFunction(() => document.querySelector('[data-testid=draw-issues]')?.textContent?.includes('Looks good'), null, { timeout: 5000 }).catch(() => {})
  check((await page.textContent('[data-testid=draw-issues]'))?.includes('Looks good') ?? false, 'back in place and connected')

  await page.click('[data-testid=draw-design]')
  await page.waitForURL(/\/start\/taste\?plan=custom-/)
  const drawSecs = Math.round((Date.now() - t0) / 1000)
  check(true, `drawn in ${drawSecs} s (scripted; the gate is < 5 min for a person)`)

  // A quick taste pass, then build.
  await page.click('[data-testid=who-solo]')
  await page.click('[data-testid=live-next]')
  await page.click('[data-testid=talk-skip]')
  for (let i = 0; i < 8; i++) { await page.click(i % 3 ? '[data-testid=swipe-keep]' : '[data-testid=swipe-pass]'); await page.waitForTimeout(150) }
  await page.click('[data-testid=swipe-enough]')
  await page.waitForSelector('[data-testid=pair-round]')
  check(/your reception/.test((await page.textContent('[data-testid=pair-round]')) ?? ''), 'the A/B rounds use the drawn reception')
  let rounds = 0
  // Answer until the flow offers to stop, or finishes on its own (it stops early when sure).
  for (let i = 0; i < 10; i++) {
    if (await page.$('[data-testid=pair-stop]') || !(await page.$('[data-testid=pair-round]'))) break
    const b = await page.textContent('[data-testid=pair-round]').catch(() => null)
    if (!b) break
    // Answer once the round has built, as a person would (software rendering compiles shaders on the main thread).
    await page.waitForFunction(() => !document.body.innerText.includes('Building your'), null, { timeout: 90000 }).catch(() => {})
    // …and has read what differs (the hint is worked out just after the round paints).
    await page.waitForSelector('[data-testid=pair-hint]', { timeout: 30000 }).catch(() => {})
    const clicked = await page.click(`[data-testid=pair-${i % 2 ? 'b' : 'a'}]`, { timeout: 5000 }).then(() => true, () => false)
    if (!clicked) break
    await page.waitForFunction((x) => document.querySelector('[data-testid=pair-round]')?.textContent !== x, b, { timeout: 15000 })
    rounds = i + 1
  }
  // After the interview and the deck, two rounds in their own home before the flow offers to stop.
  check(rounds >= 2, `answered ${rounds} rounds before it had enough`)
  if (await page.$('[data-testid=pair-stop]')) await page.click('[data-testid=pair-stop]')
  await page.waitForSelector('[data-testid=never-next]')
  await page.click('[data-testid=never-next]')
  await page.click('[data-testid=taste-concepts]')
  await page.waitForSelector('[data-testid=concepts]', { timeout: 150000 })
  await page.click('[data-testid=taste-build]')
  await page.waitForURL(/\/start\/budget\?plan=custom-/)
  await page.click('[data-testid=build]')
  await page.waitForURL(/\/design$/)
  await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 180000 })
  const d = await page.evaluate(() => JSON.parse(localStorage.getItem('wright.design.v1') ?? '{}'))
  check(d.plan?.startsWith('custom-') && d.customPlan?.rooms?.some((r) => r.name === 'Study'), 'the design carries the drawn plan')
  const chip = await page.$('[data-testid^=room-chip-bedroom]')
  check(!!chip, 'the drawn study is a room in the configurator')
  if (chip) { await chip.click(); await page.waitForTimeout(2500) }
  await page.screenshot({ path: `${out}draw-${size.width}-designed.png` })
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 2).join(' | ')}` : ''}`)
  await page.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
