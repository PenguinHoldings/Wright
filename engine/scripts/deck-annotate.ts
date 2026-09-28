/**
 * Reads each swipe-deck image (vision, via Codex — free, offline) onto the taste vocabulary:
 * the whole room's tags plus the 3–6 elements a person might love or hate in it ("the curved
 * bouclé chairs"). Writes data/taste/deck.json, which the engine loads. Skips cards already read.
 *
 *   npx tsx engine/scripts/deck-annotate.ts [--jobs 4] [--redo id,id]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MULTIS, SCALES, SETS } from '../src/taste/vocabulary'
import { DECK_TOKENS } from '../src/taste/deck'
import { askCodex, pool } from './codex'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
const jobs = Number(flag('--jobs') ?? 4)
const redo = flag('--redo')?.split(',') ?? []

const src = JSON.parse(readFileSync(join(root, 'data/taste/deck-src.json'), 'utf8')).cards as { id: string; room: string; idea: string; prompt: string }[]
const outPath = join(root, 'data/taste/deck.json')
const done: { cards: Record<string, unknown>[] } = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : { cards: [] }
const have = new Set(done.cards.map((c) => c.id as string).filter((id) => !redo.includes(id)))
done.cards = done.cards.filter((c) => have.has(c.id as string))

const nullable = (s: object) => ({ anyOf: [s, { type: 'null' }] })
const schema = {
  type: 'object', additionalProperties: false, required: ['genre', 'line', 'scales', 'sets', 'textiles', 'elements'],
  properties: {
    genre: { type: 'string' },
    line: { type: 'string' },
    scales: { type: 'object', additionalProperties: false, required: Object.keys(SCALES), properties: Object.fromEntries(Object.keys(SCALES).map((k) => [k, nullable({ type: 'number', minimum: -1, maximum: 1 })])) },
    sets: { type: 'object', additionalProperties: false, required: Object.keys(SETS), properties: Object.fromEntries(Object.entries(SETS).map(([k, vs]) => [k, nullable({ type: 'string', enum: vs })])) },
    textiles: { type: 'array', items: { type: 'string', enum: MULTIS.textiles } },
    elements: {
      type: 'array', minItems: 3, maxItems: 6,
      items: { type: 'object', additionalProperties: false, required: ['label', 'tokens'], properties: { label: { type: 'string' }, tokens: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'string', enum: DECK_TOKENS } } } },
    },
  },
}

const scaleGuide = Object.entries(SCALES).map(([k, [lo, hi]]) => `${k}: -1 = ${lo} … +1 = ${hi}`).join('; ')
const prompt = `You are tagging an interior photograph for a taste-learning app, as a senior interior designer would read it.
Return:
- genre: the style in 1-4 words as a designer would say it ("warm minimal", "contemporary Arabic", "Parisian modern classic").
- line: one sentence (max 14 words) a designer would say about the room's character.
- scales, each -1…+1 (null only if the photo truly says nothing about it). ${scaleGuide}. Use the full range: a pitch-dark room is -0.9 lightness, a room with no curves is -0.8 line.
- sets: the DOMINANT value visible for each (null if absent/invisible). neutral = the main neutral base colour; accent = the main accent colour ("none" if tonal); wood_tone ("none" if no wood); stone ("none" if no stone); metal = the main metal finish (null if none visible); floor; ceiling; walls; doors (null if no door visible).
- textiles: the upholstery/soft materials clearly visible.
- elements: 3-6 things in the photo a person might specifically love or hate, each a short human label (2-5 words, e.g. "curved boucle armchairs", "travertine coffee table", "brass wall sconces", "herringbone parquet", "dark green walls") with 1-4 tokens that describe it from the list.`

const todo = src.filter((c) => !have.has(c.id) && existsSync(join(root, `app/public/taste/deck/${c.id}.jpg`)))
console.log(`${todo.length} to read`)
await pool(todo, jobs, async (c) => {
  try {
    const a = await askCodex<Record<string, unknown>>({ prompt, schema, images: [join(root, `app/public/taste/deck/${c.id}.jpg`)] })
    done.cards.push({ id: c.id, room: c.room, ...a })
    done.cards.sort((x, y) => src.findIndex((s) => s.id === x.id) - src.findIndex((s) => s.id === y.id))
    writeFileSync(outPath, JSON.stringify(done, null, 1) + '\n')
    console.log(`✓ ${c.id} — ${a.genre}`)
  } catch (e) {
    console.log(`✗ ${c.id} ${(e as Error).message}`)
  }
})
