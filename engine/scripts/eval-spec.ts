/**
 * Spec-level evaluation of the designer (docs/archive/designer-agent.md §Evaluation): does the brief drive the
 * design, when no reference hands it the answer? Nothing is rendered, so the asset library can't
 * hide or flatter the result.
 *   DEV_LLM=claude npx tsx engine/scripts/eval-spec.ts [--test edits|who|all] [--model sonnet] [--judges claude:opus,claude:sonnet] [--parallel 3] [--out .eval/spec]
 * - edits ("change one line"): one brief, one added sentence at a time; code checks that the spec
 *   answered it (asked) and that the solved room has it (built), whether the unedited design already
 *   did (so a pass means something), and how much else changed against the noise of two unedited runs.
 * - who ("whose room is this"): six clients, each designed from the brief alone; a blind judge sees
 *   the pieces, materials and colours of one room and three briefs, and picks the client (chance 33%).
 *   Plus how alike the rooms are in words: between clients against the same client twice.
 * Writes <out>/<model>/{runs…, results.json, report.md}. Runs are kept, so a rerun only fills gaps.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { DesignSpec, Scorecard, SolveReport } from '../src/agent'
import { affirmed } from '../src/taste/tagger'
import { CLIENTS } from './agent-personas'
import { askCodex } from './codex'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const MODEL = flag('--model', 'sonnet')
const TEST = flag('--test', 'all')
const OUT = join(flag('--out', join(root, '.eval', 'spec')), MODEL)
const JUDGES = flag('--judges', 'claude:opus,claude:sonnet').split(',')
const PARALLEL = Number(flag('--parallel', '3'))
const RESOLVE = args.includes('--resolve')
mkdirSync(OUT, { recursive: true })

interface Run { id: string; spec: DesignSpec; report: SolveReport; card: Scorecard; pieces: { id: string; slot: string; name: string; w: number; d: number; h: number }[] }
interface Job { id: string; client: string; edit?: string; seats?: number }

function design(job: Job): Promise<void> {
  const dir = join(OUT, job.id)
  if (existsSync(join(dir, 'solve.json')) && !RESOLVE) return Promise.resolve()
  mkdirSync(dir, { recursive: true })
  // A saved spec is replayed through the solver (no model) — after an engine fix, with --resolve.
  const saved = existsSync(join(dir, 'spec-1.json')) ? join(dir, 'spec-saved.json') : ''
  if (saved) writeFileSync(saved, readFileSync(join(dir, 'spec-1.json')))
  const a = ['node_modules/tsx/dist/cli.mjs', 'engine/scripts/dsc.ts', '--client', job.client, '--reference', 'none', '--spec-only', '--out', dir,
    ...(job.edit ? ['--edit', job.edit] : []), ...(job.seats !== undefined ? ['--seats', String(job.seats)] : []), ...(saved ? ['--spec', saved] : [])]
  return new Promise((done) => {
    const p = spawn(process.execPath, a, { cwd: root, env: { ...process.env, CLAUDE_MODEL: MODEL }, stdio: ['ignore', 'pipe', 'pipe'] })
    let err = ''
    p.stderr.on('data', (d) => { err += d })
    p.on('close', (code) => { console.log(`  ${job.id}: ${existsSync(join(dir, 'solve.json')) ? 'designed' : `FAILED (${code}) ${err.split('\n').filter((l) => /Error/.test(l))[0] ?? ''}`}`); done() })
  })
}
async function pool(jobs: Job[]) {
  const queue = [...jobs]
  await Promise.all(Array.from({ length: PARALLEL }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await design(j) }))
}
const load = (id: string): Run | null => {
  const dir = join(OUT, id)
  if (!existsSync(join(dir, 'solve.json'))) return null
  return { id, spec: JSON.parse(readFileSync(join(dir, 'spec-1.json'), 'utf8')), ...JSON.parse(readFileSync(join(dir, 'solve.json'), 'utf8')) }
}

// ─── Reading a spec ────────────────────────────────────────────────────────

const pieces = (s: DesignSpec) => s.groups.flatMap((g) => g.pieces.map((p) => ({ ...p, group: g })))
// What a piece is said to be — not what it's said not to be ("no glass", "no curves").
const textOf = (p: DesignSpec['groups'][number]['pieces'][number]) => affirmed(`${p.custom?.name ?? ''} ${p.query ?? ''} ${p.custom?.material ?? ''}`.toLowerCase())
const anyText = (s: DesignSpec, re: RegExp) => pieces(s).some((p) => re.test(textOf(p)))
const built = (r: Run, re: RegExp) => r.pieces.some((p) => re.test(affirmed(p.name.toLowerCase())))
/** The words a room is made of: piece names, search words, materials, surfaces. */
const words = (s: DesignSpec) => new Set([...pieces(s).map(textOf), ...Object.values(s.surfaces).filter(Boolean)].join(' ').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3))
const jaccard = (a: Set<string>, b: Set<string>) => { const i = [...a].filter((x) => b.has(x)).length; return i / (a.size + b.size - i || 1) }
const CURVED = /curv|round|\btub\b|drum|oval|circular|arched|crescent/

// ─── Test: change one line ─────────────────────────────────────────────────

const BASE = 'nour'
interface Edit { id: string; line: string; seats?: number; asked: (r: Run) => boolean; built: (r: Run) => boolean }
const EDITS: Edit[] = [
  { id: 'piano', line: 'One more thing: Karim\'s upright piano (1.5 m wide) must live in this room.', asked: (r) => anyText(r.spec, /piano/), built: (r) => built(r, /piano/) },
  { id: 'seats-14', line: 'One more thing: we\'ve started hosting the whole office — the table must seat fourteen.', seats: 14, asked: (r) => r.spec.groups.some((g) => g.kind === 'dining' && (g.seats ?? 0) >= 14), built: (r) => r.card.metrics.seats >= 14 },
  { id: 'no-curves', line: 'One more thing: nothing curved or round anywhere — straight lines only.', asked: (r) => !pieces(r.spec).some((p) => p.custom?.curved || CURVED.test(textOf(p))), built: (r) => !built(r, CURVED) },
  { id: 'tea-corner', line: 'One more thing: Nour\'s mother visits every afternoon and needs her own armchair by the window with a lamp, for tea.', asked: (r) => r.spec.groups.some((g) => g.kind === 'reading_corner'), built: (r) => r.report.groups.some((g) => g.kind === 'reading_corner' && g.placed.length > 0) },
  { id: 'toddlers', line: 'One more thing: we now have twin toddlers — no glass anywhere, and nothing with a sharp corner at their height.', asked: (r) => !anyText(r.spec, /glass/) && /toddler|child|twin|kid/i.test(`${r.spec.concept} ${r.spec.rationale.join(' ')}`), built: (r) => !built(r, /glass/) },
  { id: 'no-dining', line: 'One more thing: we never eat in this room — no dining table; give us a second place to sit and read instead.', seats: 0, asked: (r) => !r.spec.groups.some((g) => g.kind === 'dining') && r.spec.groups.filter((g) => g.kind === 'conversation' || g.kind === 'reading_corner').length >= 2, built: (r) => !r.pieces.some((p) => p.slot === 'dining_table') },
  { id: 'no-rug', line: 'One more thing: no rugs at all — Karim is allergic.', asked: (r) => !pieces(r.spec).some((p) => p.role === 'rug'), built: (r) => !r.pieces.some((p) => p.slot === 'rug') },
  { id: 'own-painting', line: 'One more thing: we own a large painting, 2.0 m wide and 1.5 m high, that must hang on the main wall.', asked: (r) => pieces(r.spec).some((p) => p.role === 'wall_art' && p.custom && (p.custom.owned || Math.abs(p.custom.w - 2) < 0.15)), built: (r) => r.pieces.some((p) => p.slot === 'wall_art' && Math.abs(p.w - 2) < 0.15) },
]

async function edits() {
  await pool([{ id: 'base-a', client: BASE }, { id: 'base-b', client: BASE }, ...EDITS.map((e) => ({ id: `edit-${e.id}`, client: BASE, edit: e.line, seats: e.seats }))])
  const a = load('base-a'), b = load('base-b')
  if (!a || !b) throw new Error('the unedited runs failed')
  const floor = jaccard(words(a.spec), words(b.spec))
  const rows = EDITS.map((e) => {
    const r = load(`edit-${e.id}`)
    if (!r) return { id: e.id, line: e.line, failed: true as const }
    return { id: e.id, line: e.line, asked: e.asked(r), built: e.built(r), valid: r.card.pass, already: e.asked(a) && e.asked(b), kept: jaccard(words(a.spec), words(r.spec)), notes: [...r.report.decisions, ...r.card.notes].slice(0, 2) }
  })
  return { base: BASE, floor, rows }
}

// ─── Test: whose room is this ──────────────────────────────────────────────

/** A room as the judge sees it: what's in it and what it's made of — no concept, no reasons, no names of people. */
function card(r: Run): string {
  const names = CLIENTS.flatMap((c) => c.name.split(/\W+/)).concat(['Teta', 'Karim', 'Magda']).filter((w) => w.length > 2 && !/^(and|the|family)$/i.test(w))
  const clean = (t: string) => names.reduce((x, n) => x.replace(new RegExp(`\\b${n}('s)?\\b`, 'gi'), 'the client$1'), t)
  const lines = r.spec.groups.map((g) => `${g.kind}${g.arrangement ? ` (${g.arrangement})` : ''}: ${g.pieces.map((p) => `${p.role.replace('_', ' ')}${p.role === 'dining_chair' ? '' : p.count > 1 ? ` ×${p.count}` : ''} — ${p.custom ? `${p.custom.name}, ${p.custom.material ?? 'made to measure'}, ${p.custom.colors.map((c) => c.hex).join('/')}` : p.query}`).join('; ')}`)
  return clean([...lines, `surfaces: ${Object.entries(r.spec.surfaces).map(([k, v]) => `${k} ${v}`).join('; ')}${r.spec.paint ? `; wall paint ${r.spec.paint}` : ''}`,
    `soft: ${JSON.stringify(r.spec.soft)}`, `styling: ${r.spec.styling.map((s) => `${s.kind}${s.on ? ` on ${s.on}` : ''}`).join(', ')}`].join('\n'))
}
const Pick = z.object({ choice: z.number().int().min(1).max(3), reason: z.string() })

async function who() {
  await pool(CLIENTS.map((c) => ({ id: c.id === BASE ? 'base-a' : `who-${c.id}`, client: c.id })))
  const runs = CLIENTS.map((c) => ({ c, r: load(c.id === BASE ? 'base-a' : `who-${c.id}`) })).filter((x): x is { c: typeof CLIENTS[number]; r: Run } => !!x.r)
  const rows = []
  for (const [i, { c, r }] of runs.entries()) {
    // The true brief and two others, in an order fixed by the index (so the right answer moves).
    const others = [runs[(i + 1) % runs.length]!.c, runs[(i + 2) % runs.length]!.c]
    const options = [c, ...others]
    const order = [[0, 1, 2], [1, 0, 2], [1, 2, 0]][i % 3]!.map((k) => options[k]!)
    const answer = order.indexOf(c) + 1
    const prompt = `A designer furnished one room for one of three clients. From what is in the room — pieces, materials, colours, surfaces — decide which client it was designed for.\n\nTHE ROOM:\n${card(r)}\n\nTHE CLIENTS:\n${order.map((o, k) => `${k + 1}. ${o.brief}`).join('\n')}\n\nAnswer with the number of the client and one sentence of reason.`
    const picks: Record<string, { choice: number; right: boolean; reason: string }> = {}
    for (const j of JUDGES) {
      const [llm, model] = j.split(':')
      const was = { llm: process.env.DEV_LLM, model: process.env.CLAUDE_MODEL }
      process.env.DEV_LLM = llm; if (model) process.env.CLAUDE_MODEL = model
      try { const p = Pick.parse(await askCodex<unknown>({ prompt, schema: z.toJSONSchema(Pick), images: [], effort: 'low' }, 2)); picks[j] = { choice: p.choice, right: p.choice === answer, reason: p.reason } }
      catch (e) { picks[j] = { choice: 0, right: false, reason: `judge failed: ${(e as Error).message.slice(0, 80)}` } }
      process.env.DEV_LLM = was.llm; process.env.CLAUDE_MODEL = was.model
    }
    console.log(`  ${c.id}: ${Object.entries(picks).map(([j, p]) => `${j} ${p.right ? 'right' : 'WRONG'}`).join(', ')}`)
    rows.push({ client: c.id, valid: r.card.pass, answer, picks })
  }
  // How alike the rooms are in words: every pair of different clients, against the same client twice.
  const between: number[] = []
  for (let i = 0; i < runs.length; i++) for (let k = i + 1; k < runs.length; k++) between.push(jaccard(words(runs[i]!.r.spec), words(runs[k]!.r.spec)))
  const twice = load('base-b'), once = load('base-a')
  return { rows, between: between.reduce((s, x) => s + x, 0) / (between.length || 1), within: once && twice ? jaccard(words(once.spec), words(twice.spec)) : null }
}

// ─── Run and report ────────────────────────────────────────────────────────

const pct = (x: number) => `${Math.round(x * 100)}%`
const results: { model: string; edits?: Awaited<ReturnType<typeof edits>>; who?: Awaited<ReturnType<typeof who>> } = existsSync(join(OUT, 'results.json')) ? JSON.parse(readFileSync(join(OUT, 'results.json'), 'utf8')) : { model: MODEL }
if (TEST === 'edits' || TEST === 'all') { console.log(`change one line (${MODEL})`); results.edits = await edits() }
if (TEST === 'who' || TEST === 'all') { console.log(`whose room is this (${MODEL})`); results.who = await who() }
writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1))

const md: string[] = [`# Spec-level evaluation — designer: ${MODEL}`, '']
if (results.edits) {
  const e = results.edits, ok = e.rows.filter((r) => !('failed' in r))
  md.push(`## Change one line (base brief: ${e.base})`, '', `Asked for in the spec: **${ok.filter((r) => r.asked).length}/${e.rows.length}** · present in the solved room: **${ok.filter((r) => r.built).length}/${e.rows.length}** · solved room valid: ${ok.filter((r) => r.valid).length}/${e.rows.length}`,
    `Two runs of the unedited brief share ${pct(e.floor)} of their words (the noise floor for "kept").`, '', '| edit | asked | built | valid | unedited design already did | kept vs base | notes |', '|---|---|---|---|---|---|---|',
    ...e.rows.map((r) => ('failed' in r ? `| ${r.id} | run failed | | | | | |` : `| ${r.id} | ${r.asked ? 'yes' : '**no**'} | ${r.built ? 'yes' : '**no**'} | ${r.valid ? 'yes' : 'no'} | ${r.already ? 'yes (weak test)' : 'no'} | ${pct(r.kept)} | ${r.notes.join(' / ').slice(0, 160)} |`)), '')
}
if (results.who) {
  const w = results.who
  md.push('## Whose room is this', '', ...JUDGES.map((j) => `${j}: **${w.rows.filter((r) => r.picks[j]?.right).length}/${w.rows.length}** right (chance ${Math.round(w.rows.length / 3)})`),
    `Rooms of different clients share ${pct(w.between)} of their words${w.within !== null ? `; the same client designed twice shares ${pct(w.within)}` : ''}.`, '', `| client | valid | ${JUDGES.join(' | ')} |`, `|---|---|${JUDGES.map(() => '---').join('|')}|`,
    ...w.rows.map((r) => `| ${r.client} | ${r.valid ? 'yes' : 'no'} | ${JUDGES.map((j) => `${r.picks[j]?.right ? 'right' : '**wrong**'} — ${r.picks[j]?.reason.slice(0, 110) ?? ''}`).join(' | ')} |`), '')
}
writeFileSync(join(OUT, 'report.md'), md.join('\n'))
console.log(`\n${md.join('\n')}\n\n${join(OUT, 'report.md')}`)
