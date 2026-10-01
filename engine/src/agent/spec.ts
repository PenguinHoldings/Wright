/**
 * Designer → solver → critic (docs/designer-agent.md §DSC). The DESIGN SPEC is what the designer
 * model writes and edits — the room in a designer's words: the concept, the zones, groups of pieces
 * (a conversation group, a dining set, a focal wall, a reading corner), the surfaces, soft goods and
 * styling, and why. It never holds a coordinate. The SOLVER (here, code) lays each group out the way
 * designers arrange that kind of group, tries fallbacks, repairs what it can, and reports anything it
 * couldn't do in design terms — so geometry is never the model's job and the spec is the memory.
 */
import { z } from 'zod'
import { Slot } from '../types'
import { STYLE_KINDS } from './tools'
import { problems, run, laySteps, type Session } from './tools'
import type { KitStep } from './kit'
import type { Where } from './room'

const Custom = z.object({ name: z.string(), w: z.number(), d: z.number(), h: z.number(), colors: z.array(z.object({ part: z.string(), hex: z.string() })).default([]), curved: z.boolean().default(false), material: z.string().default(''), owned: z.boolean().default(false) })

export const SpecPiece = z.object({
  /** Its job in the group: sofa, armchair, coffee_table, rug, side_table, floor_lamp, sideboard, wall_art, dining_table, dining_chair, pendant… */
  role: Slot,
  /** Catalogue search words ("curved boucle cream"), or a made-to-measure piece, or one they own. */
  query: z.string().optional(),
  custom: Custom.optional(),
  count: z.number().int().min(1).max(14).default(1),
  /** Leave it out quietly if the room can't take it. */
  optional: z.boolean().default(false),
})
export type SpecPiece = z.infer<typeof SpecPiece>

export const GROUP_KINDS = ['focal_wall', 'conversation', 'dining', 'reading_corner'] as const

export const SpecGroup = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  kind: z.enum(GROUP_KINDS),
  /** What it's for and how it should feel, in words — the critic holds the result to this. */
  intent: z.string(),
  /** conversation: "sofa_and_pair" (a sofa facing a pair of chairs) or "facing_sofas"; dining: the seats. */
  arrangement: z.enum(['sofa_and_pair', 'facing_sofas', 'sofa_and_one']).optional(),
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
  log: string[]
}

const step = (id: string, p: SpecPiece, where: KitStep['where'], alt: KitStep['alt'] = [], extra: Partial<KitStep> = {}): KitStep =>
  ({ id, slot: p.role, query: p.query, custom: p.custom ? { ...p.custom } : undefined, where, alt, optional: p.optional, ...extra }) as KitStep

/** A group as the solver lays it: ordered steps in spatial words, anchors first, each with fallbacks. */
function stepsFor(g: SpecGroup, ids: Map<string, string>): KitStep[] {
  const of = (role: string) => g.pieces.filter((p) => p.role === role)
  const one = (role: string) => of(role)[0]
  const out: KitStep[] = []
  const name = (role: string, i = 0) => `${g.id}_${role}${i ? i + 1 : ''}`
  const remember = (role: string, id: string) => { if (!ids.has(role)) ids.set(role, id) }

  if (g.kind === 'focal_wall') {
    // The piece that holds the wall, then what hangs above it.
    for (const role of ['sideboard', 'console', 'media_unit', 'bookcase'] as const) {
      const p = one(role)
      if (p) { const id = name(role); out.push(step(id, p, { wall: 'focal', along: 'seating' }, [{ wall: 'focal', along: 'centre' }])); remember('focal', id); remember(role, id) }
    }
    for (const role of ['wall_art', 'mirror'] as const) {
      const p = one(role)
      if (p) out.push(step(name(role), p, { wall: 'focal', along: 'seating', elevation: 1.15 }, [{ wall: 'focal', along: 'centre', elevation: 1.15 }], { optional: true }))
    }
    return out
  }

  if (g.kind === 'conversation') {
    const focal = ids.get('focal')
    const rug = one('rug'), coffee = one('coffee_table'), sofas = of('sofa'), chairs = [...of('armchair'), ...of('lounge_chair')]
    // The rug sets the group's footprint: in front of the focal piece, else the seating zone.
    if (rug) out.push(step(name('rug'), rug, focal ? { in_front_of: focal, distance: 0.9 } : { in_zone: 'seating' }, [{ in_zone: 'seating' }]))
    const centre = coffee ? name('coffee_table') : undefined
    if (coffee) out.push(step(centre!, coffee, rug ? { over: name('rug') } : focal ? { in_front_of: focal, distance: 1.6 } : { in_zone: 'seating' }, [{ in_zone: 'seating' }]))
    const anchor = centre ?? (rug ? name('rug') : undefined)
    // The sofa faces the focal wall across the table; a second sofa faces it in "facing_sofas".
    if (sofas[0]) {
      const id = name('sofa')
      out.push(step(id, sofas[0], anchor ? { facing: anchor, distance: 0.45 } : { in_zone: 'seating' }, anchor ? [{ facing: anchor, distance: 0.4 }, { facing: anchor, distance: 0.55 }] : []))
      remember('sofa', id)
      if (sofas[1] || g.arrangement === 'facing_sofas') {
        const p2 = sofas[1] ?? sofas[0]
        out.push(step(name('sofa', 1), p2, centre ? { in_front_of: centre, distance: 0.45 } : { facing: id, distance: 2.4 }, [{ facing: id, distance: 2.2 }, { facing: id, distance: 2.0 }]))
      }
    }
    // Chairs. When the sofa faces a focal piece, chairs flank the table turned to it (a U open to the
    // focal wall — never backs to it); otherwise a pair faces the sofa either side of the table's axis.
    const chairPieces = chairs.flatMap((p) => Array.from({ length: p.count }, () => p))
    const sofaId = ids.get('sofa')
    chairPieces.slice(0, 2).forEach((p, i) => {
      const side = chairPieces.length >= 2 ? (i === 0 ? -1 : 1) : 0
      const target = sofaId ?? anchor
      if (!target) return
      const across: Where[] = [{ facing: target, distance: 2.0, offset: side * 1.0 }, { facing: target, distance: 1.85, offset: side * 0.9 }, { facing: target, distance: 2.2, offset: side * 1.1 }]
      // Facing sofas take both long sides, so the chairs always close the ends.
      if ((focal || sofas[1] || g.arrangement === 'facing_sofas') && centre && sofaId) {
        const s = side < 0 ? 'left' as const : 'right' as const, o = side < 0 ? 'right' as const : 'left' as const
        out.push(step(name(p.role, i), p, { beside: centre, side: s, gap: 0.45, toward: centre }, [{ beside: centre, side: s, gap: 0.35, toward: centre }, { beside: centre, side: s, gap: 0.6, toward: centre }, ...(side ? [] : [{ beside: centre, side: o, gap: 0.45, toward: centre }]), ...across]))
      } else out.push(step(name(p.role, i), p, across[0]!, across.slice(1)))
    })
    // Side tables either end of the sofa; a floor lamp at one end.
    of('side_table').flatMap((p) => Array.from({ length: Math.min(2, p.count) }, () => p)).forEach((p, i) => {
      if (sofaId) out.push(step(name('side_table', i), p, { beside: sofaId, side: i ? 'right' : 'left', gap: 0.08 }, [{ beside: sofaId, side: i ? 'left' : 'right', gap: 0.08 }], { optional: true }))
    })
    const lamp = one('floor_lamp')
    if (lamp && sofaId) out.push(step(name('floor_lamp'), lamp, { beside: sofaId, side: 'right', gap: 0.15 }, [{ beside: sofaId, side: 'left', gap: 0.15 }], { optional: true }))
    return out
  }

  if (g.kind === 'dining') {
    const table = one('dining_table'), chair = one('dining_chair')
    if (table) { const id = name('dining_table'); out.push(step(id, table, { in_zone: 'dining' }, [{ in_zone: 'seating' }])); remember('dining_table', id) }
    if (chair && table) out.push({ ...step(name('dining_chair'), chair, {}), around: { table: name('dining_table'), count: g.seats ?? chair.count } } as KitStep)
    const pendant = one('pendant')
    if (pendant && table) out.push(step(name('pendant'), pendant, { over: name('dining_table') }, [], { optional: true }))
    const sb = one('sideboard') ?? one('console')
    if (sb) out.push(step(name(sb.role), sb, { wall: 'opposite', along: 'dining' }, [{ wall: 'entry', along: 'dining' }, { wall: 'window', along: 'dining' }], { optional: true }))
    return out
  }

  if (g.kind === 'reading_corner') {
    const chair = one('armchair') ?? one('lounge_chair')
    if (!chair) return out
    const id = name(chair.role)
    out.push(step(id, chair, { corner: 'NE' }, [{ corner: 'NW' }, { corner: 'SE' }, { corner: 'SW' }], { optional: true }))
    const lamp = one('floor_lamp'), side = one('side_table')
    if (lamp) out.push(step(name('floor_lamp'), lamp, { beside: id, side: 'right', gap: 0.1 }, [{ beside: id, side: 'left', gap: 0.1 }], { optional: true }))
    if (side) out.push(step(name('side_table'), side, { beside: id, side: 'left', gap: 0.08 }, [{ beside: id, side: 'right', gap: 0.08 }], { optional: true }))
    return out
  }
  return out
}

/**
 * Solve: lay the spec into the session (which should start empty). Groups in order — focal wall,
 * conversation, dining, reading — then surfaces, soft goods, styling. Then repair: drop optional pieces
 * that cause errors; whatever's still wrong becomes a decision for the designer, in design terms.
 */
export function solveSpec(s: Session, spec: DesignSpec, finishFor: (surface: string, query: string) => string | undefined): SolveReport {
  const order = ['focal_wall', 'conversation', 'dining', 'reading_corner']
  const ids = new Map<string, string>()
  const report: SolveReport = { groups: [], repairs: [], decisions: [], log: [] }
  const optional = new Set<string>()
  for (const g of [...spec.groups].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    const steps = stepsFor(g, ids)
    for (const st of steps) if (st.optional) optional.add(st.id)
    const before = new Set(s.world.pieces.map((p) => p.id))
    const log = laySteps(s, steps)
    report.log.push(...log.map((l) => `${g.id}: ${l}`))
    const placed = s.world.pieces.filter((p) => !before.has(p.id))
    const missing = steps.filter((st) => !placed.some((p) => p.id === st.id || p.id.startsWith(st.id))).map((st) => {
      const why = log.find((l) => l.startsWith(`${st.id}:`)) ?? ''
      return `${st.slot.replace('_', ' ')}${why.includes('nothing in the palette') ? ' (nothing in the catalogue matches — specify it made to measure)' : why.includes("doesn't fit") ? " (doesn't fit this room)" : ''}`
    })
    report.groups.push({ id: g.id, kind: g.kind, placed: placed.map((p) => `${p.name}`), missing })
  }
  for (const [surface, q] of Object.entries(spec.surfaces)) {
    if (!q) continue
    const id = finishFor(surface, q)
    if (id) { const r = run(s, { tool: 'finish', entry: id } as never); report.log.push(r) }
  }
  if (spec.paint) s.paint = spec.paint
  s.soft = { ...spec.soft }
  for (const st of spec.styling) {
    const on = st.on ? (s.world.pieces.find((p) => p.id === st.on || p.id.endsWith(`_${st.on}`) || p.slot === st.on)?.id) : undefined
    const r = run(s, { tool: 'style', kind: st.kind, over: on, corner: st.corner, h: st.h } as never)
    report.log.push(r.split('\n')[0]!)
  }

  // Repair: an optional piece in an error goes; then what remains is the designer's call.
  for (let pass = 0; pass < 3; pass++) {
    const errors = problems(s).filter((p) => p.severity === 'error')
    if (!errors.length) break
    const culprit = s.world.pieces.find((p) => optional.has(p.id) && errors.some((e) => e.piece === p.id || e.message.includes(p.id)))
    if (!culprit) break
    s.world.pieces.splice(s.world.pieces.indexOf(culprit), 1)
    report.repairs.push(`left out the ${culprit.name} (${culprit.id}) — it caused: ${errors.find((e) => e.piece === culprit.id || e.message.includes(culprit.id))!.message.split(' — ')[0]}`)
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
