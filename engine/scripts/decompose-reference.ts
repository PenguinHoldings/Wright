/**
 * Decompose a curated room photograph into a reference recipe (docs/archive/designer-agent.md §References):
 * a vision model reads the photo the way a designer reads a precedent — palette by share, the moves
 * that make it work, surfaces, each piece (catalogue words or a made-to-measure spec) placed in
 * spatial words, styling and soft goods. The recipe is validated, translated into every room it
 * claims to fit (no errors allowed, or the model is told what failed and tries again), then saved
 * to data/references/index.json. Dev model: DEV_LLM (claude = the owner's subscription).
 *   DEV_LLM=claude npx tsx engine/scripts/decompose-reference.ts app/public/taste/deck/salon-greige-tonal.jpg [more.jpg…]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { PLANS } from '../src/data'
import { draftFromReference, newSession, problems, Reference, REFERENCES, worldFor } from '../src/agent'
import { emptyProfile } from '../src/taste'
import { SLOTS } from '../src/types'
import { askCodex } from './codex'

const root = join(import.meta.dirname, '../..')
const file = join(root, 'data/references/index.json')
const photos = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const example = REFERENCES[0]!
const ROOMS = [...new Set(PLANS.flatMap((p) => p.rooms.filter((r) => ['reception', 'living', 'master', 'bedroom'].includes(r.type)).map((r) => `${r.type} ${Math.max(r.w, r.h)}×${Math.min(r.w, r.h)} m`)))].join(', ')

const PROMPT = (id: string, feedback: string) => `You are a senior interior designer reading a precedent photograph to recreate it in a client's apartment.
Decompose the photo into a recipe. Be faithful to what is IN the photo; don't invent pieces that aren't there.

HOW PIECES ARE PLACED (spatial words — the recipe must fit any room of its type, so never use coordinates):
- wall: "focal" (the wall the seating faces), "window", "entry", "opposite", or N/S/E/W; along: "seating" | "dining" | "centre" | a number of metres; gap (m); elevation (m, for hung pieces).
- in_front_of: <piece id> + distance (m, face to face); facing: <piece id> + distance + offset (sideways, m) — e.g. a pair of chairs facing the sofa at offset ±1.1.
- beside: <piece id> + side left|right + gap; over: <piece id> (on it, e.g. a table over the rug); corner: NE|NW|SE|SW; under_window: <wall>.
- alt: a list of fallback places tried in order if the first doesn't fit; optional: true if the piece can be left out in a small room.
Order matters: a piece can only refer to pieces placed before it. Lay the anchor first (usually the focal-wall piece, then the rug, table, sofa, chairs, side pieces).

CHOOSING EACH PIECE: either "query" (catalogue search words, e.g. "walnut sideboard low") or "custom" (made to measure: name, w, d, h in metres, colors [{part, hex}], curved, material).
Use custom for anything distinctive. The workshop has real models for: a curved bouclé sofa (slot sofa, name with "curved"/"boucle"), a bouclé tub chair (armchair, "tub"), a travertine plinth coffee table ("plinth"/"travertine"), a stone drum side table ("drum"), a floating oak sideboard ("floating oak"). Colour parts: upholstery, cushions, legs, top, base, body, fronts, frame, panel, field, border.
Slots: ${SLOTS.join(', ')}.
Styling kinds: floor_plant (with h; a tree is h ≥ 1.7), table_plant, vase, bowl, books, flowers — each with corner or over; table_lamp over a side table or sideboard (the lamps are the room's evening light); throw over the sofa.
Soft goods: the sofa's cushions left to right as hex colours, and the curtain fabric hex.
Surfaces: search words for floor, walls, ceiling (e.g. "honed travertine", "limewash plaster", "moulding scheme", "cove shadow gap"). paint: the walls' colour as hex when they are painted a colour (sage, clay, ivory).
palette: the 4–6 colours by share of the view (shares sum to ~1). moves: 4–6 sentences a designer would say about why it works.
when: the smallest room it translates into (minLong, minShort in metres) — a big salon needs ~6×4.5.

ROOMS IT MUST FIT (our apartments): ${ROOMS}. A salon, formal sitting room or large family room photo is a "reception". Set "when" to at most the size of the room type you choose.
The id must be "${id}", room one of reception|living|master|bedroom, image "/taste/deck/${id}.jpg", source "study — stands in for a licensed designer project".

A worked example of a complete recipe (for a different photo):
${JSON.stringify(example)}
${feedback ? `\nYOUR LAST ATTEMPT FAILED — fix exactly this:\n${feedback}` : ''}`

const schema = z.toJSONSchema(Reference, { io: 'input' })

function translateErrors(ref: Reference): string[] {
  const errs: string[] = []
  let tried = 0
  for (const plan of PLANS) for (const room of plan.rooms.filter((r) => r.type === ref.room)) {
    const long = Math.max(room.w, room.h), short = Math.min(room.w, room.h)
    if (long < ref.when.minLong || short < ref.when.minShort) continue
    tried++
    const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), undefined)
    const log = draftFromReference(s, ref)
    for (const p of problems(s).filter((x) => x.severity === 'error')) errs.push(`${plan.id}/${room.id}: ${p.message}`)
    if (!s.world.pieces.length) errs.push(`${plan.id}/${room.id}: nothing placed — ${log.slice(-3).join('; ')}`)
    for (const l of log.filter((x) => /nothing in the palette|no .* to seat|Say where|Unknown|not found/.test(x))) errs.push(`${plan.id}/${room.id}: ${l}`)
  }
  if (!tried) errs.push(`no ${ref.room} in the plans is at least ${ref.when.minLong}×${ref.when.minShort} m — lower "when" or pick the right room type`)
  return errs
}

const refs = JSON.parse(readFileSync(file, 'utf8')) as unknown[]
for (const photo of photos) {
  const id = basename(photo).replace(/\.[a-z]+$/, '')
  let feedback = ''
  let saved = false
  for (let attempt = 1; attempt <= 4 && !saved; attempt++) {
    const raw = await askCodex<unknown>({ prompt: PROMPT(id, feedback), schema, images: [join(root, photo)] })
    const parsed = Reference.safeParse(raw)
    if (!parsed.success) { feedback = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'); console.log(`${id} #${attempt}: invalid\n${feedback}`); continue }
    const errs = translateErrors(parsed.data)
    if (errs.length) { feedback = [...new Set(errs)].slice(0, 10).join('\n') + (errs.some((e) => /reached|squeeze/.test(e)) ? '\nA piece that cannot be reached is boxed in: give it an alt closer to the group, or leave a 0.8 m path between the group and the walls (smaller distances, pieces not pushed into corners).' : ''); console.log(`${id} #${attempt}: doesn't translate\n${feedback}`); continue }
    const i = refs.findIndex((r) => (r as { id: string }).id === id)
    if (i >= 0) refs[i] = raw; else refs.push(raw)
    writeFileSync(file, `${JSON.stringify(refs, null, 2)}\n`)
    console.log(`✓ ${id}: ${parsed.data.steps.length} pieces, ${parsed.data.moves.length} moves`)
    saved = true
  }
  if (!saved) console.log(`✗ ${id}: gave up`)
}
