/**
 * Stand anywhere in a design and photograph it — for looking at a change with your own eyes.
 * Usage: node e2e/look.mjs <out.png> <room> <eyeX,eyeY,eyeZ> <targetX,targetY,targetZ> [--url /design?...] [--layout id]
 *   Coordinates are plan metres (x, y, height). Needs the app running; opens a window (real GPU).
 */
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1] }
const [out, room, eye, target] = args
const base = 'http://localhost:3000'
const url = flag('--url') ?? '/design?plan=compound-3br-165&look=quiet-luxury&grade=super_lux'
const nums = (s) => s.split(',').map(Number)

const browser = await chromium.launch({ headless: false, executablePath: process.env.CHROMIUM_PATH, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const ready = () => page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 240000 })
await page.goto(`${base}${url}${url.includes('?') ? '&' : '?'}e2e=1`)
await ready()
await page.click(`[data-testid=room-chip-${room}]`)
if (flag('--layout')) { await page.click(`[data-testid=layout-${flag('--layout')}]`); await ready() }
await page.waitForTimeout(1500)
await page.evaluate(([e, t]) => window.__wright.lookAt(e, t), [nums(eye), nums(target)])
await page.waitForTimeout(2500)
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 860, height: 800 } })
if (errors.length) console.log('page errors:', errors)
await browser.close()
