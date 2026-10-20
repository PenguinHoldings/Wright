import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PLANS } from '../src/data'
import { DesignSpec, newSession, PATTERNS, problems, rankFinishes, solveSpec, worldFor } from '../src/agent'
import { emptyProfile } from '../src/taste'
import { bench, HELD_OUT, summary } from '../scripts/solver-bench'

const plan = PLANS.find((p) => p.id === 'compound-3br-165')!
const solve = (roomType: string, spec: unknown, seats?: number) => {
  const room = plan.rooms.find((r) => r.type === roomType)!
  const s = newSession(worldFor(plan, room), 'super_lux', emptyProfile(), 450000, undefined, { seats })
  const report = solveSpec(s, DesignSpec.parse(spec), (surface, q) => rankFinishes(s, surface as never, q)[0]?.id)
  return { s, report, errors: problems(s).filter((p) => p.severity === 'error').map((p) => p.message), piece: (id: string) => s.world.pieces.find((p) => p.id === id) }
}
/** Run a slow thing per file, giving the test runner the thread between files (a worker silent for a minute is taken for dead). */
const each = async <T>(files: string[], run: (f: string) => T): Promise<T[]> => {
  const out: T[] = []
  for (const f of files) { out.push(run(f)); await new Promise((r) => setImmediate(r)) }
  return out
}
const made = (name: string, w: number, d: number, h: number) => ({ name, w, d, h, colors: [{ part: 'main', hex: '#c9ab7c' }] })

describe('the arranger', () => {
  const all = readdirSync(join(import.meta.dirname, '../../data/eval/specs')).filter((f) => f.endsWith('.json'))
  // v<N>-*: specs written after the solver was built, never used to tune it. The floors below are
  // regression guards set just under today's numbers, not targets — the tuned set flatters the solver.
  const tuned = all.filter((f) => !/^v\d+-/.test(f)), fresh = all.filter((f) => /^v\d+-/.test(f))

  it('the specs it was tuned on, in their own room: nearly all placed, every room valid, pieces where the pattern wants them', async () => {
    const s = summary(await each(tuned, (f) => bench(f)))
    expect(s.valid).toBe(s.specs)
    expect(s.placed).toBeGreaterThanOrEqual(0.97)
    expect(s.complete / s.specs).toBeGreaterThanOrEqual(0.85)
    expect(s.firstChoice).toBeGreaterThanOrEqual(0.92)
  }, 120_000)

  it('the same specs in a room it was never tuned on: still valid, still well placed — less fits, and it says so', async () => {
    const rows = await each(tuned, (f) => bench(f, HELD_OUT))
    const s = summary(rows)
    expect(s.valid).toBe(s.specs)
    expect(s.placed).toBeGreaterThanOrEqual(0.92)
    expect(s.firstChoice).toBeGreaterThanOrEqual(0.9)
    // Whatever isn't placed is reported with a reason.
    for (const r of rows.filter((x) => x.placed < x.asked)) expect(r.why.length, r.name).toBeGreaterThan(0)
  }, 120_000)

  it('specs it has never seen: every room valid in both rooms; placement does not regress', async () => {
    const own = summary(await each(fresh, (f) => bench(f))), other = summary(await each(fresh, (f) => bench(f, HELD_OUT)))
    expect(own.valid).toBe(own.specs)
    expect(other.valid).toBe(other.specs)
    expect(own.placed).toBeGreaterThanOrEqual(0.94)
    expect(other.placed).toBeGreaterThanOrEqual(0.84)
    expect(own.firstChoice).toBeGreaterThanOrEqual(0.9)
  }, 120_000)
  it('lays a bedroom from patterns alone: bed wall, storage wall, a desk by the window', () => {
    const { report, errors, piece } = solve('master', {
      concept: 'A calm bedroom.',
      groups: [
        { id: 'sleep', kind: 'bed_wall', intent: 'The bed centred, a nightstand each side.', pieces: [
          { role: 'bed', query: 'oak bed linen headboard' }, { role: 'nightstand', query: 'oak nightstand', count: 2 }, { role: 'rug', query: 'wool rug cream' }] },
        { id: 'robes', kind: 'storage_wall', intent: 'Wardrobes along one wall.', pieces: [{ role: 'wardrobe', query: 'oak wardrobe' }] },
        { id: 'work', kind: 'desk_nook', intent: 'A desk in the light.', pieces: [{ role: 'desk', custom: made('Oak writing desk', 1.2, 0.6, 0.75) }, { role: 'dining_chair', query: 'oak chair' }] },
      ],
    })
    expect(errors).toEqual([])
    expect(report.groups.flatMap((g) => g.missing), report.log.join('\n')).toEqual([])
    const bed = piece('sleep_bed')!, a = piece('sleep_nightstand')!, b = piece('sleep_nightstand2')!
    // One each side of the bed.
    const side = (p: { at: [number, number] }) => Math.sign((p.at[0] - bed.at[0]) * Math.cos((bed.rot * Math.PI) / 180) - (p.at[1] - bed.at[1]) * Math.sin((bed.rot * Math.PI) / 180))
    expect(side(a) * side(b)).toBe(-1)
  })

  it('keeps a group no pattern was written for together, and honours the designer\'s own relations', () => {
    const { errors, piece, report } = solve('reception', {
      concept: 'Backgammon by the window, records on the wall.',
      groups: [
        { id: 'games', kind: 'games_table', seats: 2, intent: 'Backgammon for two.', pieces: [{ role: 'side_table', custom: made('Backgammon table', 0.8, 0.8, 0.72) }, { role: 'armchair', count: 2, custom: made('Club chair', 0.75, 0.75, 0.8) }] },
        { id: 'music', kind: 'free', intent: 'The record wall.', pieces: [
          { role: 'sideboard', custom: made('Record credenza', 2.0, 0.45, 0.7), place: [{ wall: 'opposite', along: 'any' }] },
          { role: 'lounge_chair', custom: made('Listening chair', 0.8, 0.85, 0.8), place: [{ by: 'sideboard', gap: [0.3, 0.6] }] }] },
      ],
    })
    expect(errors).toEqual([])
    expect(report.groups.flatMap((g) => g.missing)).toEqual([])
    const table = piece('games_side_table')!, chairs = [piece('games_armchair1')!, piece('games_armchair2')!]
    for (const c of chairs) expect(Math.hypot(c.at[0] - table.at[0], c.at[1] - table.at[1])).toBeLessThan(1.3)
    const credenza = piece('music_sideboard')!, chair = piece('music_lounge_chair')!
    expect(Math.hypot(chair.at[0] - credenza.at[0], chair.at[1] - credenza.at[1])).toBeLessThan(2.2)
  })

  it('says why, in a designer\'s words, when something can\'t stand in the room', () => {
    const { report } = solve('reception', {
      concept: 'Too much.',
      groups: [{ id: 'eat', kind: 'dining', seats: 14, intent: 'Fourteen at a table for six.', pieces: [{ role: 'dining_table', custom: made('Small table', 1.6, 0.9, 0.75) }, { role: 'dining_chair', query: 'oak chair', count: 14 }] }],
    })
    expect(report.groups[0]!.missing.join(' ')).toMatch(/seats: the Small table is 1\.6 m — a longer table seats more/)
  })

  it('every pattern refers only to its own members, the focal piece or the group', () => {
    for (const p of PATTERNS) {
      const roles = new Set(p.members.map((m) => m.role))
      for (const m of p.members) for (const r of m.place) {
        const names = [r.facing, r.in_front_of, r.flank, r.above, r.over, r.around, r.toward, ...[r.beside, r.by].flat()].filter((x): x is string => !!x)
        for (const n of names) expect(roles.has(n) || n.startsWith('@'), `${p.id}.${m.role} → ${n}`).toBe(true)
      }
    }
  })
})
