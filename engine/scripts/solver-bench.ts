/**
 * The solver's benchmark: every saved design spec (data/eval/specs — written by the designer model in
 * past runs) is replayed through the solver, no model involved, and scored on what the designer asked
 * for against what stands in the room.
 *   npx tsx engine/scripts/solver-bench.ts [--only substring] [--verbose] [--why] [--warnings] [--shapes] [--plans dir] [--json out.json]
 *
 * What it reports, and what each number can and can't tell you:
 * - placed: share of the asked pieces that are in the room (per slot; chairs by seats). Says nothing
 *   about WHERE — so:
 * - first choice: share of placed pieces standing where their pattern's first relation puts them
 *   (the rest fell back to a later one, or were moved to clear the way). The quality signal.
 * - tight: rooms where two groups stand under 40 cm apart (valid, but full).
 * - valid: no checker error. seats: the brief's dining seats met.
 * - shown as: each DISTINCT product in a room once (twelve chairs are one product): IKEA's own model,
 *   a model generated from the retailer's photo, a hero model, a plain shape, or flat (a rug, art: an
 *   image, not a mesh).
 * Two blocks: the room the solver was tuned on, and the same specs in a room it never saw
 * (HELD_OUT: smaller, different openings) — the second is the honest number.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { plan as getPlan } from '../src'
import { heroFor } from '../src/custom'
import { maybeEntry } from '../src/data'
import { DesignSpec, newSession, planSvg, problems, rankFinishes, solveSpec, worldFor } from '../src/agent'
import { CLIENTS } from './agent-personas'
import { profileOf } from './eval-common'

const root = join(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const flag = (n: string, d: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1]! : d }
const dir = join(root, 'data/eval/specs')
const only = flag('--only', '')
/** A room no spec was written for and the solver was never tuned on. */
export const HELD_OUT = 'compound-2br-126'
const FLAT = ['rug', 'wall_art', 'bath_mirror']

export interface BenchRow {
  name: string; asked: number; placed: number; errors: number; warnings: number; seats: string; ms: number
  dropped: string[]; firstError: string; why: string[]; svg: string; warned: string[]
  quality: { first: number; fallback: number; tight: number }
  shown: { ikea: number; generated: number; hero: number; shape: number; flat: number; shapes: string[] }
}

export function bench(name: string, planId?: string): BenchRow {
  const c = JSON.parse(readFileSync(join(dir, name), 'utf8')) as { client: string; plan: string; room: string; seats?: number | null; spec: unknown }
  const client = CLIENTS.find((x) => x.id === c.client)!
  const plan = getPlan(planId ?? c.plan), room = plan.rooms.find((r) => r.id === c.room || r.type === c.room)!
  const seats = c.seats === null ? undefined : c.seats ?? client.seats
  const spec = DesignSpec.parse(c.spec)
  const s = newSession(worldFor(plan, room), 'super_lux', profileOf(client), client.budget, undefined, { seats })
  const t0 = performance.now()
  const report = solveSpec(s, spec, (surface, q) => rankFinishes(s, surface as never, q)[0]?.id)
  const ms = performance.now() - t0
  // Asked, per slot: every piece by its count; dining chairs by the seats the group (or the brief) wants.
  const asked = new Map<string, number>()
  for (const g of spec.groups) for (const p of g.pieces) asked.set(p.role, (asked.get(p.role) ?? 0) + (p.role === 'dining_chair' ? Math.max(g.seats ?? p.count, seats ?? 0) : p.count))
  const have = new Map<string, number>()
  for (const p of s.world.pieces) have.set(p.slot, (have.get(p.slot) ?? 0) + 1)
  let total = 0, got = 0
  const dropped: string[] = []
  for (const [slot, n] of asked) { const h = Math.min(n, have.get(slot) ?? 0); total += n; got += h; if (h < n) dropped.push(`${slot}${n - h > 1 ? ` ×${n - h}` : ''}`) }
  // How each distinct product is shown.
  const shown = { ikea: 0, generated: 0, hero: 0, shape: 0, flat: 0, shapes: [] as string[] }
  for (const id of new Set(s.world.pieces.map((p) => p.entry))) {
    const p = s.world.pieces.find((x) => x.entry === id)!
    const e = maybeEntry(id), c = s.custom.find((x) => x.id === id)
    if (FLAT.includes(p.slot)) shown.flat++
    else if (e?.asset?.kind === 'ikea') shown.ikea++
    else if (e?.asset?.kind === 'library' && e.asset.id.startsWith('gen_')) shown.generated++
    else if (c && heroFor(c)) shown.hero++
    else { shown.shape++; shown.shapes.push(`${p.slot}: ${c?.name ?? p.name}`) }
  }
  const found = problems(s)
  const errors = found.filter((p) => p.severity === 'error')
  const chairs = have.get('dining_chair') ?? 0
  return {
    name: name.replace('.json', ''), asked: total, placed: got, errors: errors.length, warnings: found.length - errors.length, seats: seats ? `${chairs}/${seats}` : '—', ms: Math.round(ms),
    dropped, firstError: errors[0]?.message.split(' — ')[0] ?? '', why: [...report.groups.flatMap((g) => g.missing.map((m) => `${g.id}: ${m}`)), ...report.repairs],
    svg: planSvg(s.world, 90, s.styling), warned: found.filter((p) => p.severity === 'warning').map((p) => p.message.split(' — ')[0]!), quality: report.quality, shown,
  }
}

/** One block's headline numbers. */
export function summary(rows: BenchRow[]) {
  const sum = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0)
  const seated = rows.filter((r) => r.seats !== '—')
  const met = seated.filter((r) => { const [a, b] = r.seats.split('/').map(Number); return a! >= b! }).length
  const singles = sum((r) => r.quality.first + r.quality.fallback)
  return {
    specs: rows.length, placed: sum((r) => r.placed) / sum((r) => r.asked), complete: rows.filter((r) => r.placed === r.asked).length, valid: rows.filter((r) => !r.errors).length,
    completeAndValid: rows.filter((r) => !r.errors && r.placed === r.asked).length, seatsMet: met, seated: seated.length,
    firstChoice: singles ? sum((r) => r.quality.first) / singles : 1, tightRooms: rows.filter((r) => r.quality.tight).length, warnings: sum((r) => r.warnings), ms: Math.round(sum((r) => r.ms) / rows.length),
    shown: { ikea: sum((r) => r.shown.ikea), generated: sum((r) => r.shown.generated), hero: sum((r) => r.shown.hero), shape: sum((r) => r.shown.shape), flat: sum((r) => r.shown.flat) },
  }
}

if (process.argv[1]?.endsWith('solver-bench.ts')) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f.includes(only)).sort()
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const pad = (s: string | number, n: number) => String(s).padEnd(n)
  // v<N>-*: specs written after the solver was built — it was never tuned on them. v2: the pattern
  // prompt; v3: plan → search → choose (the designer picks real products after seeing what exists).
  const fresh = (f: string) => /^v\d+-/.test(f)
  const tuned = files.filter((f) => !fresh(f))
  const sets = [...new Set(files.filter(fresh).map((f) => f.split('-')[0]!))].sort()
  const blocks = ([
    ['TUNED ON — earlier specs, the room they were written for', tuned.map((f) => bench(f))],
    [`earlier specs, a room never seen (${HELD_OUT} reception, smaller)`, tuned.map((f) => bench(f, HELD_OUT))],
    ...sets.flatMap((v) => [
      [`${v} specs never seen, the room they were written for`, files.filter((f) => f.startsWith(`${v}-`)).map((f) => bench(f))],
      [`${v} specs never seen, room never seen (${HELD_OUT})`, files.filter((f) => f.startsWith(`${v}-`)).map((f) => bench(f, HELD_OUT))],
    ]),
  ] as [string, BenchRow[]][]).filter(([, rows]) => rows.length)
  for (const [title, rows] of blocks) {
    if (args.includes('--warnings')) for (const r of rows) for (const w of r.warned) console.log(`${pad(r.name, 28)} ${w}`)
    if (args.includes('--why')) for (const r of rows) for (const w of r.why) console.log(`${pad(r.name, 28)} ${w}`)
    if (args.includes('--verbose')) for (const r of rows) console.log(`${pad(r.name, 30)} placed ${pad(`${r.placed}/${r.asked}`, 7)} first ${pad(`${r.quality.first}/${r.quality.first + r.quality.fallback}`, 6)} errors ${pad(r.errors, 3)} seats ${pad(r.seats, 6)} ${r.quality.tight ? 'TIGHT ' : ''}${r.dropped.length ? `dropped: ${r.dropped.join(', ')}` : ''}${r.firstError ? ` · ${r.firstError}` : ''}`)
    const s = summary(rows)
    const pieces = s.shown.ikea + s.shown.generated + s.shown.hero + s.shown.shape
    console.log(`\n${title}\n  ${s.specs} specs · placed ${pct(s.placed)} · everything placed ${s.complete}/${s.specs} · valid ${s.valid}/${s.specs} · complete and valid ${s.completeAndValid}/${s.specs} · seats met ${s.seatsMet}/${s.seated}`)
    console.log(`  first choice ${pct(s.firstChoice)} · rooms with groups too close ${s.tightRooms}/${s.specs} · warnings ${s.warnings} · ${s.ms} ms each`)
    console.log(`  shown as (distinct products, flat pieces aside): IKEA's model ${pct(s.shown.ikea / pieces)} · generated from a photo ${pct(s.shown.generated / pieces)} · hero ${pct(s.shown.hero / pieces)} · plain shape ${pct(s.shown.shape / pieces)}   (${pieces} products; ${s.shown.flat} rugs and artworks)`)
    const droppedBy = new Map<string, number>()
    for (const r of rows) for (const d of r.dropped) { const k = d.replace(/ ×\d+$/, ''); droppedBy.set(k, (droppedBy.get(k) ?? 0) + 1) }
    console.log(`  most often dropped: ${[...droppedBy].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} (${n})`).join(', ') || 'nothing'}`)
    if (args.includes('--shapes')) { const by = new Map<string, number>(); for (const r of rows) for (const x of r.shown.shapes) { const k = x.split(':')[0]!; by.set(k, (by.get(k) ?? 0) + 1) }; console.log(`  plain shapes by slot: ${[...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ')}`) }
  }
  if (flag('--plans', '')) {
    const sharp = (await import('node:module')).createRequire(join(root, 'package.json'))('sharp')
    for (const [i, [, rows]] of blocks.entries()) {
      const out = join(flag('--plans', ''), String(i))
      mkdirSync(out, { recursive: true })
      for (const r of rows) await sharp(Buffer.from(r.svg)).png().toFile(join(out, `${r.name}.png`))
    }
  }
  if (flag('--json', '')) writeFileSync(flag('--json', ''), JSON.stringify(blocks.map(([title, rows]) => ({ title, summary: summary(rows), rows: rows.map(({ svg: _svg, ...r }) => r) })), null, 1))
}
