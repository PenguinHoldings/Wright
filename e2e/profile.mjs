/**
 * Where the main thread's time goes while the configurator loads: a CPU profile from navigation
 * to "ready" (second visit, so downloads are out of the picture), summed by function.
 * Usage: node e2e/profile.mjs [baseUrl] [--url /design?...] [--top 30]
 */
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1] }
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:3000'
const path = flag('--url') ?? '/design?plan=compound-3br-165&look=sand-linen&grade=super_lux'
const top = Number(flag('--top')) || 30

const browser = await chromium.launch({ headless: false, executablePath: process.env.CHROMIUM_PATH, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const ready = (page) => page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 240000 })

const warm = await context.newPage()
await warm.goto(`${base}${path}`)
await ready(warm)
await warm.close()

const page = await context.newPage()
const cdp = await context.newCDPSession(page)
await cdp.send('Profiler.enable')
await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
await cdp.send('Profiler.start')
const t0 = Date.now()
await page.goto(`${base}${path}`)
await ready(page)
const total = Date.now() - t0
const { profile } = await cdp.send('Profiler.stop')
await browser.close()

const dt = profile.timeDeltas
const self = new Map()
const byId = new Map(profile.nodes.map((n) => [n.id, n]))
profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (dt[i] ?? 0)))
const rows = new Map()
let busy = 0
for (const [id, us] of self) {
  const f = byId.get(id).callFrame
  if (f.functionName === '(idle)') continue
  if (f.functionName !== '(program)' && f.functionName !== '(garbage collector)') busy += us
  const key = `${f.functionName || '(anonymous)'}  ${f.url.split('/').pop()?.slice(0, 28) ?? ''}:${f.lineNumber}`
  rows.set(key, (rows.get(key) ?? 0) + us)
}
console.log(`ready in ${total} ms; main thread in script ${Math.round(busy / 1000)} ms`)
for (const [k, us] of [...rows].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(String(Math.round(us / 1000)).padStart(6), 'ms ', k)
