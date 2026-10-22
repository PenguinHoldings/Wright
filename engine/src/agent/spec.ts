/**
 * Designer → solver → critic (docs/archive/designer-agent.md §DSC). The DESIGN SPEC is what the designer
 * model writes and edits — the room in a designer's words: the concept, the zones, groups of pieces
 * (a conversation group, a dining set, a focal wall, a reading corner), the surfaces, soft goods and
 * styling, and why. It never holds a coordinate. The SOLVER (here, code) lays each group out the way
 * designers arrange that kind of group, tries fallbacks, repairs what it can, and reports anything it
 * couldn't do in design terms — so geometry is never the model's job and the spec is the memory.
 */
import { z } from 'zod'
import { Slot } from '../types'
import { CATALOG, maybeEntry, sized } from '../data'
import { affirmed, COLOUR_HEX, COLOUR_WORDS } from '../taste/tagger'
import { arrange, type Ask, type GroupAsk } from './arrange'
import { defaultPlace, pattern, PATTERNS, Rel, type Pattern } from './pattern'
import { HUNG, type Piece } from './room'
import { pickEntries, problems, run, STYLE_KINDS, type Session } from './tools'

const Custom = z.object({ name: z.string(), w: z.number(), d: z.number(), h: z.number(), colors: z.array(z.object({ part: z.string(), hex: z.string() })).default([]), curved: z.boolean().default(false), material: z.string().default(''), owned: z.boolean().default(false) })

export const SpecPiece = z.object({
  /** Its job in the group: sofa, armchair, coffee_table, rug, side_table, floor_lamp, sideboard, wall_art, dining_table, dining_chair, pendant… */
  role: Slot,
  /** Catalogue search words ("curved boucle cream"), or a made-to-measure piece, or one they own. */
  query: z.string().optional(),
  custom: Custom.optional(),
  /** A real product chosen from what the search found (its catalogue id): placed as itself. */
  product: z.string().optional(),
  /** The designer saw what the shops have for this piece and none was right: the workshop makes it from the words, never a shop product in its place. */
  workshop: z.boolean().optional(),
  count: z.number().int().min(1).max(14).default(1),
  /** Leave it out quietly if the room can't take it. */
  optional: z.boolean().default(false),
  /** Where it goes, in the designer's own relations, when the group's pattern wouldn't put it there (tried first). */
  place: z.array(Rel).max(4).optional(),
})
export type SpecPiece = z.infer<typeof SpecPiece>

/** A group's kind is an arrangement pattern from the library (data/patterns). */
export const GROUP_KINDS = PATTERNS.map((p) => p.id)

export const SpecGroup = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  kind: z.string().refine((k) => GROUP_KINDS.includes(k), { message: `kind must be one of: ${GROUP_KINDS.join(', ')}` }),
  /** What it's for and how it should feel, in words — the critic holds the result to this. */
  intent: z.string(),
  /** conversation: "sofa_and_pair" (a sofa facing a pair of chairs) or "facing_sofas"; dining: the seats. */
  arrangement: z.enum(['sofa_and_pair', 'facing_sofas', 'sofa_and_one']).optional(),
  /** How many sit round the group's table (dining, a games table). */
  seats: z.number().int().min(2).max(14).optional(),
  pieces: z.array(SpecPiece),
})
export type SpecGroup = z.infer<typeof SpecGroup>

export const DesignSpec = z.object({
  concept: z.string(),
  /** Why — the designer's reasons, kept across revisions. */
  rationale: z.array(z.string()).default([]),
  groups: z.array(SpecGroup),
  surfaces: z.object({ floor: z.string().optional(), walls: z.string().optional(), ceiling: z.string().optional() }).default({}),
  paint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  soft: z.object({ cushions: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(6).optional(), curtain: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).default({}),
  styling: z.array(z.object({ kind: z.enum(STYLE_KINDS), on: z.string().optional(), corner: z.enum(['NE', 'NW', 'SE', 'SW']).optional(), h: z.number().optional() })).default([]),
})
export type DesignSpec = z.infer<typeof DesignSpec>

export interface SolveReport {
  /** One line per group: what was laid, what couldn't be and why, in design terms. */
  groups: { id: string; kind: string; placed: string[]; missing: string[] }[]
  /** Repairs the solver made on its own (an optional piece dropped to clear a path…). */
  repairs: string[]
  /** What still needs the designer: errors the solver couldn't clear, as decisions. */
  decisions: string[]
  /** Not wrong, but worth the designer's eye: groups with no air between them. */
  advice: string[]
  /** How the arranger did: pieces at their first-choice relation, pieces that fell back to a later one, pairs of groups standing too close. */
  quality: { first: number; fallback: number; tight: number }
  log: string[]
}

/** The usual size of a kind of piece: the middle of what the catalogue sells. */
function typical(slot: Slot): { w: number; d: number; h: number } {
  const all = CATALOG.filter((e) => e.kind === 'furniture' && e.category === slot && e.dims).map((e) => e.dims!)
  const mid = (f: (x: { w: number; d: number; h: number }) => number) => { const v = all.map(f).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)]! : 1 }
  return { w: mid((x) => x.w), d: mid((x) => x.d), h: mid((x) => x.h) }
}
/** The colours a description names, as the piece's colours (first named = the main one). */
function coloursIn(text: string): { part: string; hex: string }[] {
  const t = affirmed(text.toLowerCase())
  const found = COLOUR_WORDS.filter((c) => new RegExp(`\\b${c.replace('-', '[- ]')}\\b`).test(t)).sort((a, b) => t.indexOf(a.split('-')[0]!) - t.indexOf(b.split('-')[0]!))
  return found.slice(0, 2).map((c, i) => ({ part: i ? 'detail' : 'main', hex: COLOUR_HEX[c]! }))
}

/** The pattern a group is laid by (older specs said conversation + "facing_sofas"). */
const patternOf = (g: SpecGroup): Pattern => (g.kind === 'conversation' && g.arrangement === 'facing_sofas' ? pattern('facing_sofas') : pattern(g.kind)) ?? pattern('free')!

/**
 * A group as asks for the arranger: each of the pattern's members takes the pieces it's for, in
 * order; whatever no member takes goes by the designer's own place or its slot's default — nothing
 * the designer asked for is silently dropped.
 */
function asksFor(s: Session, g: SpecGroup, report: SolveReport): GroupAsk {
  const pat = patternOf(g)
  const left = g.pieces.map((p) => ({ p, n: p.role === 'sofa' && pat.id === 'facing_sofas' && g.pieces.filter((x) => x.role === 'sofa').reduce((t, x) => t + x.count, 0) === 1 ? 2 : p.count }))
  const asks: Ask[] = []
  const named = new Map<string, number>()
  const missing = (p: SpecPiece) => report.groups.find((x) => x.id === g.id)!.missing.push(`${p.role.replace('_', ' ')} (nothing in the catalogue matches — specify it made to measure)`)
  const add = (p: SpecPiece, role: string, place: Rel[], index: number, of: number, optional: boolean, focal: boolean, seats?: number, anchor = false) => {
    // A product the designer chose by id stands as itself; otherwise the best match for its words, or its made-to-measure piece.
    const chosen = p.product && maybeEntry(p.product) ? sized(maybeEntry(p.product)!) : undefined
    const declined = !!p.workshop && !p.custom && !!p.query && p.role !== 'dining_table'
    let entries = chosen && chosen.kind === 'furniture' && chosen.category === p.role ? [chosen]
      : declined ? []
      : pickEntries(s, { slot: p.role, query: p.query, custom: p.custom ? { ...p.custom } : undefined }, p.role === 'dining_table' ? s.require.seats ?? g.seats : undefined)
    // Nothing in the catalogue answers the designer's words: the workshop makes it, at the usual size for what it is.
    if (!entries.length && p.query) {
      entries = pickEntries(s, { slot: p.role, custom: { name: p.query.split(/[,;(]/)[0]!.trim().slice(0, 60), ...typical(p.role), colors: coloursIn(p.query), curved: /curv|round|oval/i.test(affirmed(p.query)), material: p.query.slice(0, 80) } })
      if (entries.length) report.log.push(`${g.id}: ${declined ? `the designer passed on the shops' ${p.role.replace('_', ' ')}s` : `no ${p.role.replace('_', ' ')} in the catalogue`} for "${p.query.slice(0, 50)}" — made to measure`)
    }
    if (!entries.length) { missing(p); return }
    const k = named.get(p.role) ?? 0
    named.set(p.role, k + 1)
    // The designer's own place first, then the pattern's.
    asks.push({ id: `${g.id}_${p.role}${k ? k + 1 : ''}`, group: g.id, role, slot: p.role, index, of, optional: optional || p.optional, focal, place: [...(p.place ?? []), ...place], entries, seats, anchor })
  }
  for (const [mi, m] of pat.members.entries()) {
    const set = m.place.some((r) => r.around)
    const mine = left.filter((x) => x.n > 0 && m.slots.includes(x.p.role))
    if (set) {
      for (const x of mine) { add(x.p, m.role, m.place, 0, x.n, m.optional, false, x.p.role === 'dining_chair' ? Math.max(g.seats ?? x.n, s.require.seats ?? 0) : x.n); x.n = 0 }
      continue
    }
    const took: SpecPiece[] = []
    for (const x of mine) while (x.n > 0 && took.length < m.take) { took.push(x.p); x.n-- }
    took.forEach((p, i) => add(p, m.role, m.place, i, took.length, m.optional, pat.focal && mi === 0 && i === 0, undefined, mi <= 1))
  }
  for (const x of left) for (let i = 0; x.n > 0; i++, x.n--) add(x.p, x.p.role, [...(HUNG.includes(x.p.role) || x.p.role === 'rug' || pat.claims === 'none' ? [] : [{ by: '@group', gap: [0.3, 0.6] }]), ...defaultPlace(x.p.role)], i, x.p.count, false, false, x.p.role === 'dining_chair' ? x.p.count : undefined)
  return { id: g.id, pattern: pat, asks }
}

/**
 * Solve: lay the spec into the session (which should start empty). The groups become asks; the
 * arranger searches for the room that holds the most of them with no error; then surfaces, soft goods
 * and styling. What couldn't be placed is reported with the reason; whatever's still wrong becomes a
 * decision for the designer, in design terms.
 */
export function solveSpec(s: Session, spec: DesignSpec, finishFor: (surface: string, query: string) => string | undefined): SolveReport {
  const report: SolveReport = { groups: spec.groups.map((g) => ({ id: g.id, kind: g.kind, placed: [], missing: [] })), repairs: [], decisions: [], advice: [], quality: { first: 0, fallback: 0, tight: 0 }, log: [] }
  const groups = spec.groups.map((g) => asksFor(s, g, report))
  const evaluate = (pieces: Piece[]) => { const keep = s.world.pieces; s.world.pieces = pieces; const found = problems(s); s.world.pieces = keep; return found }
  const result = arrange(s.world, groups, evaluate)
  s.world.pieces = result.pieces
  report.quality = { first: result.first, fallback: result.fallback, tight: result.tight.length }
  for (const g of report.groups) {
    g.placed = result.pieces.filter((p) => p.id.startsWith(`${g.id}_`)).map((p) => p.name)
    for (const m of result.missing.filter((x) => x.ask.group === g.id)) {
      const line = `${m.ask.slot.replace('_', ' ')} (${m.why})`
      if (m.why.startsWith('left out')) report.repairs.push(`${g.id}: ${line}`)
      else g.missing.push(line)
    }
    report.log.push(`${g.id} (${patternOf(spec.groups.find((x) => x.id === g.id)!).id}): ${g.placed.length} placed${g.missing.length ? `; missing ${g.missing.join('; ')}` : ''}`)
  }
  report.log.push(...result.notes, `arranger: best of ${result.tried} rooms`)
  report.advice = result.tight.map(([a, b, gap]) => `The ${a} group and the ${b} group stand ${Math.round(gap * 100)} cm apart — no way between them. They fit, but the room is full: smaller pieces, or one fewer, would let it breathe.`)
  for (const [surface, q] of Object.entries(spec.surfaces)) {
    if (!q) continue
    const id = finishFor(surface, q)
    if (id) { const r = run(s, { tool: 'finish', entry: id } as never); report.log.push(r) }
  }
  if (spec.paint) s.paint = spec.paint
  s.soft = { ...spec.soft }
  for (const st of spec.styling) {
    const on = st.on ? (s.world.pieces.find((p) => p.id === st.on || p.id.endsWith(`_${st.on}`) || p.slot === st.on)?.id) : undefined
    // A floor plant takes a free corner: the one asked for, else another, else it stays out.
    let corner = st.corner
    if (st.kind === 'floor_plant' && !on) {
      const { room } = s.world
      const taken = (c: string) => { const at: [number, number] = [c[1] === 'W' ? room.x + 0.45 : room.x + room.w - 0.45, c[0] === 'S' ? room.y + 0.45 : room.y + room.h - 0.45]; return s.world.pieces.some((p) => !p.elevation && p.slot !== 'rug' && Math.abs(p.at[0] - at[0]) < Math.max(p.w, p.d) / 2 + 0.3 && Math.abs(p.at[1] - at[1]) < Math.max(p.w, p.d) / 2 + 0.3) || s.styling.some((x) => Math.hypot(x.at[0] - at[0], x.at[1] - at[1]) < 0.5) }
      corner = ([st.corner, 'NW', 'NE', 'SW', 'SE'].filter(Boolean) as ('NE' | 'NW' | 'SE' | 'SW')[]).find((c) => !taken(c))
      if (!corner) { report.log.push('floor plant: no free corner — left out'); continue }
    }
    const r = run(s, { tool: 'style', kind: st.kind, over: on, corner, h: st.h } as never)
    report.log.push(r.split('\n')[0]!)
  }
  report.decisions = decisionsFor(s, spec)
  return report
}
/**
 * What's left for the designer, in design words: clashes summarised by group ("the salon runs into
 * the dining group"), never the checker's nudges ("move dining_table 105 cm E"), which a spec can't
 * express. Other errors (a door swing, a veto) keep the checker's sentence with names for ids.
 */
function decisionsFor(s: Session, spec: DesignSpec): string[] {
  const groupOf = (id: string) => spec.groups.find((g) => id.startsWith(`${g.id}_`))?.id
  const named = (m: string) => [...s.world.pieces].sort((a, b) => b.id.length - a.id.length).reduce((t, p) => t.replaceAll(p.id, `the ${p.name}`), m.split(' — ')[0]!)
  const clashes = new Map<string, Set<string>>()
  const other: string[] = []
  for (const e of problems(s).filter((p) => p.severity === 'error')) {
    const ids = s.world.pieces.filter((p) => e.message.includes(p.id)).map((p) => p.id)
    const groups = [...new Set(ids.map(groupOf).filter(Boolean))] as string[]
    if (/overlap/.test(e.message) && groups.length) {
      const key = groups.sort().join('+')
      const names = clashes.get(key) ?? new Set<string>()
      for (const id of ids) names.add(s.world.pieces.find((p) => p.id === id)!.name)
      clashes.set(key, names)
    } else other.push(named(e.message))
  }
  const out = [...clashes].map(([key, names]) => {
    const [a, b] = key.split('+')
    return b
      ? `The ${a} group and the ${b} group run into each other (${[...names].slice(0, 4).join(', ')}): together they're too big for this room. Shrink one — fewer or smaller seats, a smaller rug or table, sofa_and_pair instead of facing_sofas, or fewer dining seats.`
      : `The ${a} group's pieces don't fit together (${[...names].slice(0, 4).join(', ')}): use smaller pieces or fewer of them.`
  })
  return [...out, ...new Set(other)]
}
