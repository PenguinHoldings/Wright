/**
 * The main colour of every real product in the designer's pool, measured from its own photograph
 * (a product's name rarely says it: "Seglora natural" is cognac leather). Used only to rank what the
 * designer's search offers — never for taste tags.
 *   npx tsx engine/scripts/photo-colours.ts        → data/photo-colours.json
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CATALOG, OPEN } from '../src/data'
import { photoColour, thumb } from './thumbs'

const out: Record<string, string> = {}
let missing = 0
const todo = [...new Map([...OPEN, ...CATALOG.filter((e) => e.asset)].filter((e) => e.image).map((e) => [e.id, e])).values()]
for (let i = 0; i < todo.length; i += 8) {
  await Promise.all(todo.slice(i, i + 8).map(async (e) => {
    const b = await thumb(e.id, e.image)
    if (b) out[e.id] = await photoColour(b)
    else missing++
  }))
  if (i % 80 === 0) console.log(`${i}/${todo.length}`)
}
writeFileSync(join(import.meta.dirname, '../../data/photo-colours.json'), `${JSON.stringify(Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b))), null, 0)}\n`)
console.log(`${Object.keys(out).length} measured, ${missing} without a photograph`)
