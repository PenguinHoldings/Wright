import { chromium } from 'playwright'
const [S, look, grade, rooms, tag] = process.argv.slice(2)
const base = 'http://localhost:3000'
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist', `--proxy-server=${process.env.HTTPS_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 300)))
await p.goto(`${base}/start/budget?plan=compound-3br-165&look=${look}`, { timeout: 180000 })
await p.click(`[data-testid=grade-${grade}]`); await p.click('[data-testid=build]')
await p.waitForSelector('[data-testid=status]:text("ready")', { state: 'attached', timeout: 180000 })
for (const id of rooms.split(',')) {
  if (id !== 'overview') { await p.click(`[data-testid=room-chip-${id}]`) }
  await p.waitForTimeout(9000)
  await p.screenshot({ path: `${S}/${tag}-${id}.png` })
}
if (errs.length) console.log('errors:', errs.slice(0, 5).join('\n'))
await b.close()
