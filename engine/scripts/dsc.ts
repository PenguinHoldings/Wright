/**
 * Designer → solver → critic (docs/designer-agent.md §DSC), end to end.
 *   DEV_LLM=claude npx tsx engine/scripts/dsc.ts --client laila [--plan compound-3br-165] [--room reception] [--reference auto] [--rounds 3] --out dir
 * Round 1: the DESIGNER (a model) reads the brief, the room and the matched reference, and writes a
 * DESIGN SPEC in a designer's words — concept, groups, pieces, surfaces, styling, reasons; never a
 * coordinate. The SOLVER (code, engine/src/agent/spec.ts) lays it out, repairs what it can and reports
 * what it couldn't as decisions. The room is photographed (photo preset) and scored for validity
 * (scorecard). The CRITIC (a model) looks at the photographs beside the reference and the brief and
 * returns notes against the rubric. The designer revises the spec from the notes. Up to --rounds.
 * Writes design.json and trace.jsonl (run-report.ts renders it).
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { z } from 'zod'
import { plan as getPlan, type Design } from '../src'
import { anchors, applyToDesign, describeRoom, DesignSpec, matchReferences, newSession, patternGuide, planSvg, realMatches, rankFinishes, reference as getReference, scorecard, solveSpec, worldFor, type Reference, type Scorecard, type SolveReport } from '../src/agent'
import { tasteDesign } from '../src/taste'
import { CLIENTS } from './agent-personas'
import { askCodex } from './codex'
import { RUBRIC } from './eval-judge'
import { profileOf } from './eval-common'
import { thumb } from './thumbs'

const root = join(import.meta.dirname, '../..')
const require = createRequire(join(root, 'package.json'))
const sharp = require('sharp')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const baseClient = CLIENTS.find((c) => c.id === flag('--client', 'laila'))!
// --edit appends one line to the brief; --seats overrides the dining seats (0 = no dining); --spec-only
// stops after the first design + solve (no photographs, no critic) — the spec-level evaluation.
const EDIT = flag('--edit', '')
const SPEC_ONLY = args.includes('--spec-only')
const client = { ...baseClient, brief: EDIT ? `${baseClient.brief} ${EDIT}` : baseClient.brief, seats: args.includes('--seats') ? Number(flag('--seats', '0')) || undefined : baseClient.seats }
const plan = getPlan(flag('--plan', 'compound-3br-165'))
const room = plan.rooms.find((r) => r.id === flag('--room', 'reception') || r.type === flag('--room', 'reception'))!
const ROUNDS = Number(flag('--rounds', '3'))
const OUT = flag('--out', join(root, '.eval', 'dsc-scratch', client.id))
mkdirSync(OUT, { recursive: true })
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const profile = profileOf(client)
const refArg = flag('--reference', 'auto')
const REF: Reference | undefined = refArg === 'none' ? undefined : refArg === 'auto' ? matchReferences(profile, room.type, room)[0]?.ref : getReference(refArg)
const refImage = REF ? join(root, 'app/public', REF.image) : undefined

const tracePath = join(OUT, 'trace.jsonl')
writeFileSync(tracePath, '')
const trace = (e: Record<string, unknown>) => appendFileSync(tracePath, `${JSON.stringify({ at: new Date().toISOString(), ...e })}\n`)
const t0 = Date.now()

// ─── What the designer and critic are told ────────────────────────────────

const world = worldFor(plan, room)
const a = anchors(world)
const requirements = [
  client.seats ? `Seats at the dining table: ${client.seats} (a dining group is required).` : '',
  client.owned?.length ? `They keep their own: ${client.owned.join(', ')} — specify it as a custom piece with owned: true (it costs nothing).` : '',
  `Never: ${client.vetoes.join(', ') || 'nothing'}. Every piece's colours are checked against the never list, made-to-measure pieces included (brass, bronze and gilt read as gold; charcoal and concrete as grey). Furniture budget for this room: about EGP ${(client.budget ?? 450000).toLocaleString('en-US')}.`,
].filter(Boolean).join('\n')

const DESIGNER = `You are a senior interior designer in Cairo designing ONE room for a client. You write the DESIGN SPEC — the room in a designer's words — and a solver lays it out exactly in a real 3D model of their apartment. You never give coordinates: the solver knows how designers arrange each kind of group, finds the right products, checks every clearance, and tells you anything it couldn't do.

Each group has a kind — an arrangement pattern the solver knows how to lay (so you can rely on it):
${patternGuide(room.type)}
A group takes any pieces: what its pattern has no place for stays with the group, by its natural spot. When you want a piece somewhere the pattern wouldn't put it, give it place: relations to try in order — against a wall ({"wall": "window", "along": "any"}), close by another piece of the group by its role ({"by": "sofa"}), beside, facing or flanking one ({"flank": "coffee_table", "side": "left"}), above one on the wall, under a window, in a corner. Give seats on a group with a table.

Pieces: give each a role (its slot) and EITHER query (catalogue search words: material, colour, form — "curved boucle cream sofa") OR custom (made to measure by a Cairo workshop: name, w/d/h in metres, colours by part, material). Choose each piece for this client and this room — its form, material and colour are yours to decide; search the catalogue first and go made-to-measure when nothing there is right. A bookcase, a shelving wall or a display cabinet is a sideboard: say so in its words ("tall oak bookcase", "open shelving for records"). Rugs and art are made to size at a fixed rate. Prefer pieces that can be bought: real catalogue items, or the workshop's.
Surfaces: search words for floor/walls/ceiling ("honed travertine", "limewash plaster", "moulding scheme", "oak herringbone"). paint: the walls' colour as hex when it matters. soft: cushion colours left to right, curtain colour.
Styling: floor_plant (h ≥ 1.7 is an olive tree), table_plant, vase, bowl, books, flowers, table_lamp (the room's evening light — on a side table or sideboard), throw (on the sofa). Say on: the role it sits on.
Keep the room breathing: one clear focal point, a group that holds together, a small family of colours, styling on some surfaces and not all.

THE ROOM: ${describeRoom(world)}
Its focal wall is ${a.focal}, the windows are on ${a.window}, the way in is on ${a.entry}.${a.long ? ' It is long enough for a seating zone and a separate dining zone.' : ''}

THE CLIENT'S BRIEF (${client.name}): ${client.brief}
${requirements}${REF ? `

THE REFERENCE they matched — recreate its look, adapted to this room and this client (image attached):
"${REF.title}". What makes it work: ${REF.moves.join('; ')}. Palette by share: ${REF.palette.map((p) => `${p.name} ${p.hex} ${Math.round(p.share * 100)}%`).join(', ')}.
Its pieces, as a starting point: ${REF.steps.map((s) => `${s.slot}${s.custom ? ` "${s.custom.name}" (${s.custom.material || 'custom'})` : s.query ? ` "${s.query}"` : ''}`).join('; ')}.` : ''}`

const specSchema = z.toJSONSchema(DesignSpec, { io: 'input' })
const CriticOut = z.object({
  verdict: z.enum(['ready', 'revise']),
  summary: z.string(),
  notes: z.array(z.object({ criterion: z.string(), issue: z.string(), change: z.string() })).max(6),
})

async function design(round: number, prev?: DesignSpec, solve?: SolveReport, card?: Scorecard, critique?: z.infer<typeof CriticOut>, broken?: { round: number; spec: DesignSpec; solve: SolveReport; card: Scorecard }): Promise<DesignSpec> {
  const prompt = !prev
    ? `${DESIGNER}\n\nWrite the design spec for this room.`
    : `${DESIGNER}\n\nYOUR SPEC SO FAR (${broken ? 'the last version that fitted' : 'latest version'}):\n${JSON.stringify(prev)}\n\nWHAT THE SOLVER REPORTED:\n${solveText(solve!)}\n\nVALIDITY CHECK: ${card!.pass ? 'all gates pass' : `failed — ${card!.notes.join('; ')}`}${critique ? `\n\nTHE CRITIC (a senior designer looking at the photographs) says: ${critique.summary}\n${critique.notes.map((n, i) => `${i + 1}. [${n.criterion}] ${n.issue} → ${n.change}`).join('\n')}` : ''}${broken ? `\n\nYOUR LAST REVISION (version ${broken.round}) BROKE THE LAYOUT, so it was set aside: ${broken.card.notes.slice(0, 3).join('; ')}\nThe solver says: ${[...broken.solve.decisions, ...broken.solve.repairs].slice(0, 4).join(' | ')}\nWhat you changed in it: compare ${JSON.stringify(broken.spec.groups.map((g) => ({ id: g.id, arrangement: g.arrangement, pieces: g.pieces.map((p) => `${p.role}×${p.count}${p.custom ? ` ${p.custom.w}×${p.custom.d}` : ''}`) })))}. Address the critic within the room's size — make things better, not bigger.` : ''}\n\nRevise the spec: address every note and every failed check; keep what works (don't redesign what nobody criticised). Write the whole revised spec.`
  return askSpec(prompt)
}

/** One designer call that must come back as a spec: one retry with the format errors, then fail loudly. */
async function askSpec(prompt: string, more: string[] = []): Promise<DesignSpec> {
  const images = [...(refImage ? [refImage, emptyPlan] : [emptyPlan]), ...more]
  const raw = await askCodex<unknown>({ prompt, schema: specSchema, images, effort: 'medium' }, 3)
  const parsed = DesignSpec.safeParse(raw)
  if (parsed.success) return parsed.data
  const retry = await askCodex<unknown>({ prompt: `${prompt}\n\nYour last answer didn't match the format: ${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}. Answer again.`, schema: specSchema, images, effort: 'medium' }, 2)
  return DesignSpec.parse(retry)
}

/**
 * Plan → search → choose. The designer planned the room in its own words, with no catalogue in sight
 * (nothing anchors the idea). Here code searches the real products for each piece, and the designer
 * chooses with the matches beside its own description: a real product where one is right, made to
 * measure where none is. One more call, whatever the size of the catalogue.
 */
/** The candidates as the designer would see them in a shop: a row per piece, each photograph under its code. */
async function contactSheets(rows: { label: string; cells: { code: string; id: string; url?: string }[] }[]): Promise<string[]> {
  const LABEL = 170, CELL = 170, ROW = 190, PER = 8, SHOWN = 8
  const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const files: string[] = []
  for (let i = 0; i < rows.length; i += PER) {
    const part = rows.slice(i, i + PER)
    const width = LABEL + CELL * SHOWN, height = ROW * part.length
    const layers: { input: Buffer; left: number; top: number }[] = []
    let text = ''
    for (const [r, row] of part.entries()) {
      text += `<text x="10" y="${r * ROW + 100}" font-size="18" font-family="sans-serif" fill="#222">${xml(row.label)}</text><line x1="0" y1="${(r + 1) * ROW - 1}" x2="${width}" y2="${(r + 1) * ROW - 1}" stroke="#ccc"/>`
      for (const [c, cell] of row.cells.slice(0, SHOWN).entries()) {
        const b = await thumb(cell.id, cell.url)
        if (b) layers.push({ input: await sharp(b).resize(CELL - 10, CELL - 10).toBuffer(), left: LABEL + c * CELL + 5, top: r * ROW + 25 })
        text += `<text x="${LABEL + c * CELL + 8}" y="${r * ROW + 20}" font-size="20" font-weight="bold" font-family="sans-serif" fill="#000">${cell.code}${b ? '' : ' (no photo)'}</text>`
      }
    }
    const file = join(OUT, `candidates-${files.length + 1}.jpg`)
    await sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
      .composite([...layers, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${text}</svg>`), left: 0, top: 0 }]).jpeg({ quality: 85 }).toFile(file)
    files.push(file)
  }
  return files
}

async function choose(spec: DesignSpec): Promise<DesignSpec> {
  writeFileSync(join(OUT, 'spec-plan.json'), JSON.stringify(spec, null, 1))
  const s = newSession(worldFor(plan, room), 'super_lux', profile, client.budget, undefined, { seats: client.seats })
  const found = spec.groups.flatMap((g) => g.pieces.filter((p) => !p.custom?.owned).map((p) => {
    const words = `${p.query ?? ''} ${p.custom ? `${p.custom.name} ${p.custom.material}` : ''}`.trim()
    return { group: g.id, role: p.role, words, wanted: p.custom ? `${p.custom.w} × ${p.custom.d} × ${p.custom.h} m` : '', matches: realMatches(s, p.role, words) }
  }))
  trace({ kind: 'search', pieces: found.map((f) => ({ group: f.group, role: f.role, words: f.words, matches: f.matches.map((m) => ({ id: m.entry.id, name: m.entry.name, hits: m.hits })) })), ms: Date.now() - t0 })
  // Each candidate's photograph, under a code the list repeats (--no-photos: words only).
  const offered = found.filter((f) => f.matches.length)
  const code = (f: (typeof found)[number], i: number) => `${String.fromCharCode(65 + offered.indexOf(f))}${i + 1}`
  const sheets = args.includes('--no-photos') ? [] : await contactSheets(offered.map((f) => ({ label: f.role.replace('_', ' '), cells: f.matches.map((m, i) => ({ code: code(f, i), id: m.entry.id, url: m.entry.image ?? undefined })) })))
  const list = found.map((f) => `${f.group} · ${f.role.replace('_', ' ')} — you wrote: "${f.words}"${f.wanted ? ` (${f.wanted})` : ''}\n${f.matches.length ? f.matches.map((m, i) => `   [${code(f, i)}] ${m.line}`).join('\n') : '   nothing real in the shops for this kind of piece'}`).join('\n')
  const prompt = `${DESIGNER}\n\nYOUR SPEC (written before seeing what the shops have):\n${JSON.stringify(spec)}\n\nWHAT THE SHOPS HAVE — real products, each shown in the room as itself (its own shape, colour and size), best match to your words first:\n${list}\n${sheets.length ? `\nTheir photographs are attached (the last ${sheets.length} image${sheets.length > 1 ? 's' : ''}): a row per piece, each photograph under its code in [brackets]. Look before you choose — the photograph is what will stand in the room; a product's name says little about its material or character.\n` : ''}\nNow choose, piece by piece:\n- Where a real product is right for this client and your concept — its colour, material, form and size — set "product" to its id (the text before the dash). The room is then built from things they can actually buy.\n- Where none is right, change nothing: keep your made-to-measure piece or your search words — the workshop makes it as you described, and no shop product is put in its place. A wrong colour, the wrong material or the wrong character is not right; don't bend the concept to fit a product.\n- A product must do the job the brief gives it: a dining table has to seat everyone the brief asks for (each table says how many it seats) — a shorter one is not right, however good it looks.
- Real products come in real sizes, often larger than you pictured. If what you choose makes the room fuller, take something out or choose smaller: the room must still breathe.
- You may adjust a group to suit a product you choose (a smaller rug under a smaller table).\nKeep everything else as it is. Write the whole spec.`
  const out = await askSpec(prompt, sheets)
  const pieces = out.groups.flatMap((g) => g.pieces)
  // Passed over is passed over: the solver must not put the best-ranked shop product there after all.
  for (const p of pieces) if (!p.product && !p.custom && offered.some((f) => f.role === p.role)) p.workshop = true
  console.log(`  chose a real product for ${pieces.filter((p) => p.product).length} of ${pieces.length} pieces`)
  return out
}

const solveText = (r: SolveReport) => [
  ...r.groups.map((g) => `${g.id} (${g.kind}): ${g.placed.length ? g.placed.join(', ') : 'nothing placed'}${g.missing.length ? ` — couldn't place: ${g.missing.join(', ')}` : ''}`),
  ...r.repairs.map((x) => `LEFT OUT BY THE SOLVER (change the piece or it stays out): ${x}`),
  ...r.decisions.map((x) => `NEEDS YOUR DECISION: ${x}`),
  ...r.advice.map((x) => `note: ${x}`),
].join('\n')

async function critique(spec: DesignSpec, solve: SolveReport, card: Scorecard, photos: string[]): Promise<z.infer<typeof CriticOut>> {
  const criteria = RUBRIC.filter((c) => (c.id === 'reference' ? !!REF : c.id !== 'overall'))
  const prompt = `You are a senior interior designer reviewing a junior's room before it goes to the client. Images: 1 = the room from the photographer's camera, 2 = from the corner by the door${REF ? ', 3 = the reference photograph it should recreate' : ''}. Both views come from the same 3D engine — judge the DESIGN, not the rendering.

THE BRIEF (${client.name}): ${client.brief}
${requirements}
THE DESIGNER'S CONCEPT: ${spec.concept}
THE GROUPS AND THEIR INTENT: ${spec.groups.map((g) => `${g.id} (${g.kind}): ${g.intent}`).join(' | ')}
WHAT THE SOLVER COULDN'T DO OR LEFT OUT (the designer is told; ask for these back only with a change that fixes the reason): ${[...solve.groups.flatMap((g) => g.missing.map((m) => `${g.id}: ${m}`)), ...solve.repairs, ...solve.decisions].join('; ') || 'nothing'}
VALIDITY: ${card.pass ? 'all gates pass' : card.notes.join('; ')}

Review against these criteria (what better and worse look like):
${criteria.map((c) => `- ${c.id}: ${c.question} Better: ${c.better} Worse: ${c.worse}`).join('\n')}

Give at most 6 notes, most important first. Each names the criterion, the issue as you SEE it in the images, and the change to the spec in design words (which group or piece, what instead) — never coordinates. Say "ready" only if you'd show it to the client as it is.`
  return CriticOut.parse(await askCodex<unknown>({ prompt, schema: z.toJSONSchema(CriticOut), images: [...photos, ...(refImage ? [refImage] : [])], effort: 'medium' }, 3))
}

/** The empty room as the designer sees it: the plan with walls, doors, windows and dimensions. */
const emptyPlan = join(OUT, 'plan-empty.png')
await sharp(Buffer.from(planSvg(world, 90, []))).png().toFile(emptyPlan)

trace({ kind: 'run', system: 'dsc', client: client.name, brief: client.brief, vetoes: client.vetoes, seats: client.seats ?? null, plan: plan.id, room: room.id, reference: REF?.id ?? null, model: `${process.env.DEV_LLM ?? 'opencode'}${process.env.CLAUDE_MODEL ? `:${process.env.CLAUDE_MODEL}` : ''}`, turns: ROUNDS, system: DESIGNER })

interface Round { round: number; spec: DesignSpec; solve: SolveReport; card: Scorecard; design: Design; notes?: z.infer<typeof CriticOut> }
let last: Round | undefined, best: Round | undefined
for (let round = 1; round <= ROUNDS; round++) {
  console.log(`round ${round}: designing…`)
  // Revise from the last valid version when a revision broke the layout; the broken one is shown as a warning.
  const from = last && !last.card.pass && best ? best : last
  // --spec <file>: replay a saved spec through the solver instead of asking the designer (round 1 only).
  // --spec: a finished spec, solved as it is. --plan-spec: a saved plan (spec-plan.json), searched and chosen afresh.
  const spec = round === 1 && flag('--spec', '') ? DesignSpec.parse(JSON.parse(readFileSync(flag('--spec', ''), 'utf8')))
    : round === 1 && flag('--plan-spec', '') ? await choose(DesignSpec.parse(JSON.parse(readFileSync(flag('--plan-spec', ''), 'utf8'))))
    : await design(round, from?.spec, from?.solve, from?.card, from?.notes, from !== last ? last : undefined).then((sp) => (round === 1 && !args.includes('--no-search') ? choose(sp) : sp))
  writeFileSync(join(OUT, `spec-${round}.json`), JSON.stringify(spec, null, 1))
  trace({ kind: 'spec', round, spec, ms: Date.now() - t0 })

  // Solve from an empty room every round: the spec is the whole truth.
  const s = newSession(worldFor(plan, room), 'super_lux', profile, client.budget, undefined, { seats: client.seats })
  const solve = solveSpec(s, spec, (surface, q) => rankFinishes(s, surface as never, q)[0]?.id)
  const final = applyToDesign(s, tasteDesign(plan.id, profile, 'super_lux'))
  writeFileSync(join(OUT, `design-r${round}.json`), JSON.stringify(final, null, 1))
  const card = scorecard(final, room.id, { seats: client.seats, owned: client.owned, budget: client.budget, palette: REF?.palette.map((p) => p.hex) }, profile)
  if (SPEC_ONLY) {
    writeFileSync(join(OUT, 'design.json'), JSON.stringify(final, null, 1))
    writeFileSync(join(OUT, 'solve.json'), JSON.stringify({ report: solve, card, pieces: s.world.pieces.map((p) => ({ id: p.id, slot: p.slot, name: p.name, entry: (p as { entry?: string }).entry, w: p.w, d: p.d, h: p.h })) }, null, 1))
    trace({ kind: 'solve', round, report: solve, scorecard: card, images: {}, ms: Date.now() - t0 })
    console.log(`spec only: ${card.pass ? 'valid' : card.notes.slice(0, 2).join('; ')} → ${OUT}`)
    process.exit(0)
  }
  execFileSync(npx, ['tsx', 'engine/scripts/photo-shots.ts', '--room', room.id, '--cams', 'photo,fixed', '--photo', '--out', OUT, `r${round}=${join(OUT, `design-r${round}.json`)}`], { cwd: root, stdio: 'pipe', shell: process.platform === 'win32' })
  const photos = [join(OUT, `r${round}-photo.jpg`), join(OUT, `r${round}-fixed.jpg`)]
  await sharp(Buffer.from(planSvg(s.world, 90, s.styling))).png().toFile(join(OUT, `plan-r${round}.png`))
  trace({ kind: 'solve', round, report: solve, scorecard: card, images: { plan: `plan-r${round}.png`, view: `r${round}-photo.jpg`, fixed: `r${round}-fixed.jpg` }, ms: Date.now() - t0 })
  console.log(`  solved: ${card.pass ? 'valid' : `not valid — ${card.notes.slice(0, 2).join('; ')}`}${solve.decisions.length ? ` · ${solve.decisions.length} decision(s)` : ''}`)
  last = { round, spec, solve, card, design: final }
  if (!card.pass) continue // no critique of a room that can't be built: the designer fixes validity first
  best = last

  console.log('  critiquing…')
  last.notes = await critique(spec, solve, card, photos)
  trace({ kind: 'critique', round, ...last.notes, ms: Date.now() - t0 })
  console.log(`  critic: ${last.notes.verdict} — ${last.notes.summary.slice(0, 140)}`)
  if (last.notes.verdict === 'ready') break
}
// The result is the latest valid round (else the last one), not simply the last.
const pick = best ?? last!
writeFileSync(join(OUT, 'design.json'), JSON.stringify(pick.design, null, 1))
const ready = pick.notes?.verdict === 'ready' && pick.card.pass
trace({ kind: 'final', done: ready, round: pick.round, note: pick.spec.concept, images: { view: `r${pick.round}-photo.jpg` }, scorecard: pick.card, ms: Date.now() - t0 })
console.log(`${ready ? 'ready' : 'stopped'} (round ${pick.round} kept) in ${Math.round((Date.now() - t0) / 1000)} s → ${OUT}`)