/**
 * Screenshots of saved designs from a room's photographer's cameras (`photo`, `photo-dining`), via
 * the app's /bake page — to compare versions the way a client would see them.
 *   npx tsx engine/scripts/photo-shots.ts --room reception --out dir name=design.json [name=design.json…] [--baseline]
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { resolveDesign, type Design } from '../src'
import { profileFromEvidence, tasteDesign } from '../src/taste'
import { CLIENTS } from './agent-personas'

const root = join(import.meta.dirname, '../..')
const require = createRequire(join(root, 'package.json'))
const { chromium } = require('playwright')
const sharp = require('sharp')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const roomId = flag('--room', 'reception')
const out = flag('--out', '.')
const designs: [string, Design][] = args.filter((a) => a.includes('=')).map((a) => { const [n, f] = a.split('='); return [n!, JSON.parse(readFileSync(f!, 'utf8')) as Design] })
if (args.includes('--baseline')) {
  const c = CLIENTS.find((x) => x.id === flag('--client', 'laila'))!
  const base = tasteDesign(flag('--plan', 'compound-3br-165'), { ...profileFromEvidence(c.evidence, { vetoes: c.vetoes }), lifestyle: c.lifestyle as never, evidence: undefined }, 'super_lux')
  const r = resolveDesign(base).rooms.find((x) => x.room.id === roomId)!
  designs.unshift(['baseline', { ...base, rooms: { ...base.rooms, [roomId]: { finishes: {}, furniture: {}, arrangement: { placements: r.layout.placements.map((p) => ({ ...p, entry: r.furniture[p.slot]?.id })) } } } }])
}
const toB64 = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const token = (d: Design) => {
  const rooms = Object.fromEntries(Object.entries(d.rooms).map(([id, r]) => [id, Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && !(typeof v === 'object' && v && !Object.keys(v).length)))]).filter(([, r]) => Object.keys(r as object).length))
  return toB64(JSON.stringify({ p: d.plan, l: d.look, g: d.grade, f: Object.keys(d.finishes).length ? d.finishes : undefined, r: rooms, t: d.taste ? { ...d.taste, answers: undefined, evidence: undefined } : undefined, x: d.custom?.length ? d.custom : undefined }))
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] })
// --photo renders a frame twice the size and downsamples it: supersampled edges, finer texture.
const page = await browser.newPage({ viewport: args.includes('--photo') ? { width: 2400, height: 1600 } : { width: 1200, height: 800 } })
for (const [name, d] of designs) {
  for (const cam of flag('--cams', 'photo,photo-dining').split(',')) {
    // --photo: the still preset (supersampled, soft high-resolution shadows, stronger GI).
    const photo = args.includes('--photo')
    const evening = args.includes('--evening')
    await page.goto(`${flag('--app', 'http://localhost:3000')}/bake?d=${token(d)}&room=${roomId}&cam=${cam}${evening ? '&photo=evening' : photo ? '&photo=1' : ''}`)
    await page.waitForFunction(() => document.querySelector('[data-testid=status]')?.textContent === 'ready', null, { timeout: 120000 }).catch(() => console.log(`${name}-${cam}: timed out`))
    await page.waitForTimeout(photo ? 6000 : 2000)
    const file = join(out, `${name}-${cam}.jpg`)
    if (args.includes('--photo')) await sharp(await page.screenshot({ type: 'png' })).resize(1800, 1200, { kernel: 'lanczos3' }).jpeg({ quality: 92 }).toFile(file)
    else await page.screenshot({ path: file, type: 'jpeg', quality: 85 })
    console.log(`${name}-${cam}`)
  }
}
await browser.close()
