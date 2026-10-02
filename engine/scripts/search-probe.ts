/**
 * What the designer's search offers for a piece, with no model call: the shortlist as text and as a
 * sheet of the products' photographs — to look at when tuning `realMatches`.
 *   npx tsx engine/scripts/search-probe.ts --client nour --out dir "sofa: low oatmeal linen sofa, black steel legs" ["rug: …"]
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { plan as getPlan } from '../src'
import { newSession, realMatches, worldFor } from '../src/agent'
import type { Slot } from '../src/types'
import { CLIENTS } from './agent-personas'
import { profileOf } from './eval-common'
import { thumb } from './thumbs'

const root = join(import.meta.dirname, '../..')
const sharp = createRequire(join(root, 'package.json'))('sharp')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const client = CLIENTS.find((c) => c.id === flag('--client', 'nour'))!
const out = flag('--out', join(root, '.eval', 'search-probe'))
mkdirSync(out, { recursive: true })
const plan = getPlan('compound-3br-165')
const s = newSession(worldFor(plan, plan.rooms.find((r) => r.type === 'reception')!), 'super_lux', profileOf(client), client.budget, undefined, { seats: client.seats })
const queries = args.filter((a) => /^[a-z_]+: /.test(a)).map((a) => [a.slice(0, a.indexOf(':')) as Slot, a.slice(a.indexOf(':') + 2)] as const)

const CELL = 170, ROW = 190
const layers: { input: Buffer; left: number; top: number }[] = []
let text = ''
for (const [r, [slot, words]] of queries.entries()) {
  const found = realMatches(s, slot, words)
  console.log(`\n${slot}: "${words}"`)
  text += `<text x="6" y="${r * ROW + 14}" font-size="13" font-family="sans-serif">${slot}: ${words.replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 150)}</text>`
  for (const [c, m] of found.entries()) {
    console.log(`   ${m.entry.id} ${m.entry.name} [${m.hits.join(',')}]`)
    const b = await thumb(m.entry.id, m.entry.image)
    if (b) layers.push({ input: await sharp(b).resize(CELL - 10, CELL - 10).toBuffer(), left: c * CELL + 5, top: r * ROW + 20 })
  }
}
const width = CELL * 8, height = ROW * queries.length
await sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
  .composite([...layers, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${text}</svg>`), left: 0, top: 0 }]).jpeg({ quality: 85 }).toFile(join(out, `${client.id}.jpg`))
console.log(`\n→ ${join(out, `${client.id}.jpg`)}`)
