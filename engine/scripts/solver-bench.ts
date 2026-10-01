/**
 * The solver's benchmark: every saved design spec (data/eval/specs — written by the designer model in
 * past runs) is replayed through the solver, no model involved, and scored on what the designer asked
 * for against what stands in the room.
 *   npx tsx engine/scripts/solver-bench.ts [--only substring] [--verbose] [--json out.json]
 * placed = share of the asked pieces that are in the room (per slot, chairs by seats); valid = no
 * checker error; seats = the brief's dining seats met. A solver change is better when placed and
 * valid go up and nothing that used to fit stops fitting.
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

export interface BenchRow { name: string; asked: number; placed: number; errors: number; warnings: number; seats: string; ms: number; dropped: string[]; firstError: string; why: string[]; svg: string; warned: string[]; /** Placed pieces by how they're shown: a real product's own model, a hero model, a made-to-measure or generic shape. */ shown: { real: number; hero: number; shape: number; shapes: string[] } }

export function bench(name: string): BenchRow {
  const c = JSON.parse(readFileSync(join(dir, name), 'utf8')) as { client: string; plan: string; room: string; seats?: number | null; spec: unknown }
  const client = CLIENTS.find((x) => x.id === c.client)!
  const plan = getPlan(c.plan), room = plan.rooms.find((r) => r.id === c.room || r.type === c.room)!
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
  const shown = { real: 0, hero: 0, shape: 0, shapes: [] as string[] }
  for (const p of s.world.pieces) {
    const c = s.custom.find((x) => x.id === p.entry)
    if (maybeEntry(p.entry)?.asset?.kind === 'ikea') shown.real++
    else if (c && heroFor(c)) shown.hero++
    else { shown.shape++; if (p.slot !== 'dining_chair' || !shown.shapes.includes(`dining_chair: ${c?.name ?? p.name}`)) shown.shapes.push(`${p.slot}: ${c?.name ?? p.name}`) }
  }
  const found = problems(s)
  const errors = found.filter((p) => p.severity === 'error')
  const chairs = have.get('dining_chair') ?? 0
  return { name: name.replace('.json', ''), asked: total, placed: got, errors: errors.length, warnings: found.length - errors.length, seats: seats ? `${chairs}/${seats}` : '—', ms: Math.round(ms), dropped, firstError: errors[0]?.message.split(' — ')[0] ?? '', why: [...report.groups.flatMap((g) => g.missing.map((m) => `${g.id}: ${m}`)), ...report.repairs], svg: planSvg(s.world, 90, s.styling), warned: found.filter((p) => p.severity === 'warning').map((p) => p.message.split(' — ')[0]!), shown }
}

if (process.argv[1]?.endsWith('solver-bench.ts')) {
  const rows = readdirSync(dir).filter((f) => f.endsWith('.json') && f.includes(only)).sort().map(bench)
  const pad = (s: string | number, n: number) => String(s).padEnd(n)
  if (flag('--plans', '')) {
    const sharp = (await import('node:module')).createRequire(join(root, 'package.json'))('sharp')
    mkdirSync(flag('--plans', ''), { recursive: true })
    for (const r of rows) await sharp(Buffer.from(r.svg)).png().toFile(join(flag('--plans', ''), `${r.name}.png`))
  }
  if (args.includes('--warnings')) for (const r of rows) for (const w of r.warned) console.log(`${pad(r.name, 28)} ${w}`)
  if (args.includes('--why')) for (const r of rows) for (const w of r.why) console.log(`${pad(r.name, 28)} ${w}`)
  if (args.includes('--verbose')) for (const r of rows) console.log(`${pad(r.name, 30)} placed ${pad(`${r.placed}/${r.asked}`, 7)} errors ${pad(r.errors, 3)} seats ${pad(r.seats, 6)} ${pad(`${r.ms}ms`, 7)} ${r.dropped.length ? `dropped: ${r.dropped.join(', ')}` : ''}${r.firstError ? ` · ${r.firstError}` : ''}`)
  const sum = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0)
  const seated = rows.filter((r) => r.seats !== '—')
  const droppedBy = new Map<string, number>()
  for (const r of rows) for (const d of r.dropped) { const k = d.replace(/ ×\d+$/, ''); droppedBy.set(k, (droppedBy.get(k) ?? 0) + 1) }
  console.log(`\n${rows.length} specs · placed ${sum((r) => r.placed)}/${sum((r) => r.asked)} (${Math.round((100 * sum((r) => r.placed)) / sum((r) => r.asked))}%) · everything placed ${rows.filter((r) => r.placed === r.asked).length}/${rows.length} · valid ${rows.filter((r) => !r.errors).length}/${rows.length} · seats met ${seated.filter((r) => { const [a, b] = r.seats.split('/').map(Number); return a! >= b! }).length}/${seated.length} · complete and valid ${rows.filter((r) => !r.errors && r.placed === r.asked).length}/${rows.length} · warnings ${sum((r) => r.warnings)} · ${Math.round(sum((r) => r.ms) / rows.length)} ms each`)
  const all = sum((r) => r.shown.real + r.shown.hero + r.shown.shape)
  console.log(`shown as: a real product's model ${sum((r) => r.shown.real)} (${Math.round((100 * sum((r) => r.shown.real)) / all)}%) · a hero model ${sum((r) => r.shown.hero)} (${Math.round((100 * sum((r) => r.shown.hero)) / all)}%) · a plain shape ${sum((r) => r.shown.shape)} (${Math.round((100 * sum((r) => r.shown.shape)) / all)}%)`)
  if (args.includes('--shapes')) { const by = new Map<string, number>(); for (const r of rows) for (const x of r.shown.shapes) { const k = x.split(':')[0]!; by.set(k, (by.get(k) ?? 0) + 1) }; console.log(`plain shapes by slot: ${[...by].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ')}`); for (const r of rows.filter((x) => x.name.includes('who'))) console.log(`  ${r.name}: ${r.shown.shapes.join(' | ')}`) }
  console.log(`most often dropped: ${[...droppedBy].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} (${n})`).join(', ') || 'nothing'}`)
  if (flag('--json', '')) writeFileSync(flag('--json', ''), JSON.stringify(rows.map(({ svg: _svg, ...r }) => r), null, 1))
}
