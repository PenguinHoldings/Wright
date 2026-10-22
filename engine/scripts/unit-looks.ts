/**
 * The colour of every finish the room's 3D draws (floor tiles, doors, curtains), measured from the
 * store's own photograph (docs/goal-unit-3d.md §2). Check the result by eye against the photos, and
 * put a hand-read colour in `HAND` when a photo is a room scene rather than the product.
 *   npx tsx engine/scripts/unit-looks.ts        → data/unit-looks.json
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { FINISHES } from '../src/unit/book'
import { photoColour, thumb } from './thumbs'

const DRAWN = new Set(['floor', 'doors', 'curtains'])
/** Read by eye where the measured colour is the photo's setting, not the product. */
const HAND: Record<string, string> = {}

const todo = [...new Map(FINISHES.products.filter((f) => DRAWN.has(f.decision) && f.image).map((f) => [f.product, f])).values()]
const out: Record<string, string> = {}
for (const f of todo) {
  if (HAND[f.product]) { out[f.product] = HAND[f.product]!; continue }
  const b = await thumb(`finish.${f.product}`, f.image)
  if (!b) { console.warn(`no photo: ${f.product}`); continue }
  out[f.product] = f.decision === 'floor' ? await floorColour(b) : await photoColour(b)
}

/**
 * Cleopatra shows its tiles laid in a room: the median of the floor (the photo's bottom band, centre),
 * lifted 20% out of the room's shade, since the 3D lights the floor itself.
 */
async function floorColour(jpeg: Buffer): Promise<string> {
  const img = sharp(await sharp(jpeg).trim({ background: '#ffffff', threshold: 8 }).toBuffer())
  const { width = 0, height = 0 } = await img.metadata()
  const { data, info } = await img.extract({ left: Math.round(width * 0.2), top: Math.round(height * 0.8), width: Math.round(width * 0.6), height: Math.round(height * 0.18) }).raw().toBuffer({ resolveWithObject: true })
  const ch = info.channels, n = info.width * info.height
  const med = (k: number) => Array.from({ length: n }, (_, i) => data[i * ch + k]!).sort((a, b) => a - b)[n >> 1]!
  return `#${[med(0), med(1), med(2)].map((v) => Math.min(255, Math.round(v * 1.2)).toString(16).padStart(2, '0')).join('')}`
}
writeFileSync(join(import.meta.dirname, '../../data/unit-looks.json'), `${JSON.stringify(Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`)
for (const f of todo) console.log(out[f.product], f.decision.padEnd(9), f.name)
