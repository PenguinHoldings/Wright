/**
 * The designer agent's tools (docs/designer-agent.md). The model acts through these and only these:
 * it finds real products (or specifies a made-to-measure piece), puts them where it wants in plain
 * spatial words, sets finishes, and is told after every step exactly what is wrong. It never
 * invents a product, a price or a coordinate the engine didn't give it.
 */
import { CATALOG, maybeEntry } from '../data'
import { customEntry } from '../custom'
import { surfacesFor } from '../resolve'
import { shownTags } from '../taste/palette'
import { scoreTags, vetoed, type Profile } from '../taste/profile'
import { SCALES } from '../taste/vocabulary'
import { CustomPiece, SLOTS, SURFACES, type CatalogEntry, type Design, type Grade, type Slot, type Surface } from '../types'
import { check, describePlace, describeRoom, locate, toPlacements, WALLS, type Piece, type Problem, type RoomWorld, type Where } from './room'

export interface Session {
  world: RoomWorld
  grade: Grade
  profile?: Profile
  custom: CustomPiece[]
  finishes: Partial<Record<Surface, string>>
  /** Rough budget for the room's furniture, EGP. */
  budget?: number
  done: boolean
  note: string
}

export function newSession(world: RoomWorld, grade: Grade, profile?: Profile, budget?: number): Session {
  return { world, grade, profile, custom: [], finishes: {}, budget, done: false, note: '' }
}

// ─── The action the model sends ────────────────────────────────────────────

export const TOOLS = ['search', 'search_finish', 'custom', 'place', 'move', 'remove', 'finish', 'done'] as const
export type Tool = (typeof TOOLS)[number]

/** One action; fields a tool doesn't use are null. */
export interface Action {
  tool: Tool
  id?: string | null; slot?: string | null; entry?: string | null; query?: string | null; surface?: string | null
  wall?: string | null; along?: string | null; gap?: number | null
  facing?: string | null; in_front_of?: string | null; beside?: string | null; over?: string | null; distance?: number | null
  side?: string | null; corner?: string | null; under_window?: string | null; centre?: boolean | null; at?: number[] | null
  rot?: number | null; elevation?: number | null
  max_w?: number | null; max_d?: number | null
  name?: string | null; w?: number | null; d?: number | null; h?: number | null; curved?: boolean | null; material?: string | null
  colors?: { part: string; hex: string }[] | null
  note?: string | null
}

const str = (enumv?: readonly string[]) => ({ anyOf: [enumv ? { type: 'string', enum: enumv } : { type: 'string' }, { type: 'null' }] })
const num = { anyOf: [{ type: 'number' }, { type: 'null' }] }
const bool = { anyOf: [{ type: 'boolean' }, { type: 'null' }] }

/** JSON schema of one turn: a short thought and up to 8 actions. */
export const TURN_SCHEMA = (() => {
  const props: Record<string, object> = {
    tool: { type: 'string', enum: TOOLS },
    id: str(), slot: str(SLOTS), entry: str(), query: str(), surface: str(SURFACES),
    wall: str(WALLS), along: str(), gap: num, facing: str(), in_front_of: str(), beside: str(), over: str(), distance: num,
    side: str(['left', 'right']), corner: str(['NE', 'NW', 'SE', 'SW']), under_window: str(WALLS), centre: bool,
    at: { anyOf: [{ type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, { type: 'null' }] },
    rot: num, elevation: num, max_w: num, max_d: num, name: str(), w: num, d: num, h: num, curved: bool, material: str(),
    colors: { anyOf: [{ type: 'array', maxItems: 4, items: { type: 'object', additionalProperties: false, required: ['part', 'hex'], properties: { part: { type: 'string' }, hex: { type: 'string' } } } }, { type: 'null' }] },
    note: str(),
  }
  return {
    type: 'object', additionalProperties: false, required: ['thought', 'actions'],
    properties: {
      thought: { type: 'string' },
      actions: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'object', additionalProperties: false, required: Object.keys(props), properties: props } },
    },
  }
})()

// ─── Running actions ───────────────────────────────────────────────────────

const money = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`

/** Plain words for what a product is, from its tags: "curved · bouclé · cream · pale wood". */
function looks(e: CatalogEntry, p?: Profile): string {
  const t = p ? shownTags(e, p) : shownTags(e, { scales: {}, sets: {}, multi: {}, vetoes: [], heroes: [] })
  const words: string[] = []
  for (const k of ['line', 'ornament', 'weight'] as const) {
    const v = t[k]?.v as number | undefined
    if (v !== undefined && Math.abs(v) > 0.4) words.push(SCALES[k][v > 0 ? 1 : 0])
  }
  for (const k of ['neutral', 'accent', 'wood_tone', 'metal', 'stone'] as const) {
    const v = t[k]?.v as string | undefined
    if (v && v !== 'none') words.push(k === 'wood_tone' ? `${v} wood` : v)
  }
  const tex = t.textiles?.v as string[] | undefined
  if (tex) words.push(...tex)
  return [...new Set(words)].slice(0, 6).join(' · ')
}

const sizeOf = (e: CatalogEntry) => (e.dims ? `${e.dims.w.toFixed(2)}×${e.dims.d.toFixed(2)}×${e.dims.h.toFixed(2)} m` : 'size varies')

function search(s: Session, a: Action): string {
  const slot = a.slot as Slot
  if (!SLOTS.includes(slot)) return `search: slot must be one of ${SLOTS.join(', ')}`
  const words = (a.query ?? '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2)
  const pool = [
    ...CATALOG.filter((e) => e.kind === 'furniture' && e.category === slot && e.grade === s.grade),
    ...s.custom.filter((c) => c.slot === slot).map(customEntry),
  ].filter((e) => (!a.max_w || (e.dims?.w ?? 0) <= a.max_w + 0.01) && (!a.max_d || (e.dims?.d ?? 0) <= a.max_d + 0.01))
    // The client's vetoes are absolute: a vetoed product is never offered.
    .filter((e) => !s.profile || !vetoed(s.profile, shownTags(e, s.profile)))
  const scored = pool.map((e) => {
    const text = `${e.name} ${e.description} ${looks(e, s.profile)}`.toLowerCase()
    const hits = words.filter((w) => text.includes(w)).length
    const taste = s.profile ? scoreTags(s.profile, shownTags(e, s.profile)) : 0
    return { e, score: hits * 2 + taste * 0.6 }
  }).sort((x, y) => y.score - x.score || x.e.price_egp - y.e.price_egp)
  if (!scored.length) return `search ${slot}: nothing at ${s.grade}${a.max_w ? ` under ${a.max_w} m wide` : ''}. Try without limits, or specify a custom piece.`
  return `search ${slot}${a.query ? ` "${a.query}"` : ''} (${scored.length} found, best first):\n` + scored.slice(0, 7).map(({ e }) =>
    `  ${e.id} — ${e.name} (${e.retailer ?? 'workshop'}) · ${sizeOf(e)} · ${money(e.price_egp)} · ${looks(e, s.profile) || '—'}`).join('\n')
}

function searchFinish(s: Session, a: Action): string {
  const surface = a.surface as Surface
  const allowed = surfacesFor(s.world.room.type)
  if (!allowed.includes(surface)) return `search_finish: this room's surfaces are ${allowed.join(', ')}`
  const words = (a.query ?? '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2)
  const pool = CATALOG.filter((e) => e.kind === 'finish' && e.category === surface && e.grade === s.grade)
    .filter((e) => !s.profile || !vetoed(s.profile, shownTags(e, s.profile)))
    .map((e) => ({ e, score: words.filter((w) => `${e.name} ${e.description}`.toLowerCase().includes(w)).length * 2 + (s.profile ? scoreTags(s.profile, shownTags(e, s.profile)) * 0.6 : 0) }))
    .sort((x, y) => y.score - x.score)
  return `finishes for ${surface}:\n` + pool.slice(0, 6).map(({ e }) => `  ${e.id} — ${e.name} · ${money(e.price_egp)}/${e.unit} · ${looks(e, s.profile) || e.description.slice(0, 60)}`).join('\n')
}

function custom(s: Session, a: Action): string {
  const slot = a.slot as Slot
  if (!SLOTS.includes(slot)) return `custom: slot must be one of ${SLOTS.join(', ')}`
  if (!a.w || !a.d || !a.h) return 'custom: give w, d and h in metres'
  const slug = (a.name ?? slot).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || slot
  let id = `custom.${slug}`
  for (let k = 2; s.custom.some((c) => c.id === id); k++) id = `custom.${slug}-${k}`
  const colors = Object.fromEntries((a.colors ?? []).filter((c) => /^#[0-9a-fA-F]{6}$/.test(c.hex)).map((c) => [c.part, c.hex]))
  const parsed = CustomPiece.safeParse({ id, slot, name: (a.name ?? `Custom ${slot}`).slice(0, 60), grade: s.grade, dims: { w: a.w, d: a.d, h: a.h }, colors: Object.keys(colors).length ? colors : { main: '#c8b89c' }, curved: !!a.curved, material: (a.material ?? '').slice(0, 80) })
  if (!parsed.success) return `custom: ${parsed.error.issues[0]?.message}`
  s.custom.push(parsed.data)
  const e = customEntry(parsed.data)
  return `custom piece ${id} — ${e.name}, ${sizeOf(e)}, workshop estimate ${money(e.price_egp)}. Place it with entry "${id}".`
}

const whereOf = (a: Action): Where => ({
  wall: (a.wall ?? undefined) as Where['wall'], along: a.along == null ? undefined : (isNaN(Number(a.along)) ? a.along as Where['along'] : Number(a.along)),
  gap: a.gap ?? undefined, facing: a.facing ?? undefined, in_front_of: a.in_front_of ?? undefined, beside: a.beside ?? undefined, over: a.over ?? undefined,
  distance: a.distance ?? undefined, side: (a.side ?? undefined) as Where['side'], corner: (a.corner ?? undefined) as Where['corner'],
  under_window: (a.under_window ?? undefined) as Where['under_window'], centre: a.centre ?? undefined, at: a.at ? [a.at[0]!, a.at[1]!] : undefined,
  rot: a.rot ?? undefined, elevation: a.elevation ?? undefined,
})

const productFor = (s: Session, id: string) => maybeEntry(id) ?? (s.custom.find((c) => c.id === id) ? customEntry(s.custom.find((c) => c.id === id)!) : undefined)

function place(s: Session, a: Action): string {
  const e = a.entry ? productFor(s, a.entry) : undefined
  if (!e) return `place: unknown entry "${a.entry}" — use an id from search or custom`
  if (e.kind !== 'furniture') return `place: ${e.id} is a finish; use finish`
  const slot = e.category as Slot
  const dims = e.dims ?? { w: 1, d: 1, h: 1 }
  const n = s.world.pieces.filter((p) => p.slot === slot).length + 1
  const id = (a.id && !s.world.pieces.some((p) => p.id === a.id) ? a.id : `${slot}${n}`).replace(/[^a-z0-9_]/gi, '')
  try {
    const at = locate(s.world, { w: dims.w, d: dims.d, slot }, whereOf(a))
    const piece: Piece = { id, slot, entry: e.id, name: e.name, w: dims.w, d: dims.d, h: dims.h, ...at }
    s.world.pieces.push(piece)
    return `placed ${id}: ${e.name} ${sizeOf(e)} ${money(e.price_egp)} — ${describePlace(s.world, piece)}`
  } catch (err) {
    return `place ${slot}: ${(err as Error).message}`
  }
}

function move(s: Session, a: Action): string {
  const p = s.world.pieces.find((x) => x.id === a.id)
  if (!p) return `move: no piece "${a.id}". Pieces: ${s.world.pieces.map((x) => x.id).join(', ')}`
  try {
    const others = { ...s.world, pieces: s.world.pieces.filter((x) => x !== p) }
    Object.assign(p, locate(others, { w: p.w, d: p.d, slot: p.slot }, whereOf(a)))
    return `moved ${p.id} — ${describePlace(s.world, p)}`
  } catch (err) {
    return `move ${p.id}: ${(err as Error).message}`
  }
}

/** Run one action. A tool that throws reports the error to the model instead of ending the session. */
export function run(s: Session, a: Action): string {
  try {
    return runTool(s, a)
  } catch (err) {
    return `${a.tool} failed: ${(err as Error).message}`
  }
}

function runTool(s: Session, a: Action): string {
  switch (a.tool) {
    case 'search': return search(s, a)
    case 'search_finish': return searchFinish(s, a)
    case 'custom': return custom(s, a)
    case 'place': return place(s, a)
    case 'move': return move(s, a)
    case 'remove': {
      const i = s.world.pieces.findIndex((x) => x.id === a.id)
      if (i < 0) return `remove: no piece "${a.id}"`
      s.world.pieces.splice(i, 1)
      return `removed ${a.id}`
    }
    case 'finish': {
      const e = a.entry ? maybeEntry(a.entry) : undefined
      if (!e || e.kind !== 'finish') return `finish: unknown finish "${a.entry}" — use an id from search_finish`
      if (!surfacesFor(s.world.room.type).includes(e.category as Surface)) return `finish: ${e.category} is not a surface of this room`
      s.finishes[e.category as Surface] = e.id
      return `finish ${e.category} = ${e.name}`
    }
    case 'done': {
      const errors = problems(s).filter((p) => p.severity === 'error')
      if (errors.length) return `done refused: ${errors.length} problem(s) left — fix them first`
      s.done = true
      s.note = (a.note ?? '').slice(0, 600)
      return 'done'
    }
  }
}

/** The room's problems plus the client's vetoes: a vetoed piece is an error like an overlap. */
export function problems(s: Session): Problem[] {
  const vetoes: Problem[] = []
  if (s.profile?.vetoes.length) {
    for (const p of s.world.pieces) {
      const e = productFor(s, p.entry)
      if (e && vetoed(s.profile, shownTags(e, s.profile))) vetoes.push({ severity: 'error', piece: p.id, message: `${p.id} breaks the client's "never" (${s.profile.vetoes.join(', ')}) — replace it` })
    }
  }
  return [...vetoes, ...check(s.world)]
}

// ─── The state the model sees each turn ────────────────────────────────────

export function describeState(s: Session): string {
  const w = s.world
  const total = w.pieces.reduce((t, p) => t + (productFor(s, p.entry)?.price_egp ?? 0), 0)
  const found = problems(s)
  return [
    describeRoom(w),
    '',
    `Pieces (${w.pieces.length})${s.budget ? ` — ${money(total)} of a ${money(s.budget)} furniture budget` : ` — ${money(total)}`}:`,
    ...(w.pieces.length ? w.pieces.map((p) => `  ${p.id} [${p.slot}] ${p.name} ${p.w.toFixed(2)}×${p.d.toFixed(2)} m — ${describePlace(w, p)}`) : ['  (empty room)']),
    Object.keys(s.finishes).length ? `Finishes: ${Object.entries(s.finishes).map(([k, v]) => `${k}=${maybeEntry(v!)?.name}`).join('; ')}` : '',
    '',
    found.length ? `Problems:\n${found.map((p: Problem) => `  ${p.severity === 'error' ? 'ERROR' : 'warn'} ${p.message}`).join('\n')}` : 'Problems: none.',
  ].filter((l) => l !== undefined).join('\n')
}

/** The session as design choices: the room's arrangement, its finishes and the custom pieces. */
export function applyToDesign(s: Session, d: Design): Design {
  const roomId = s.world.room.id
  const cur = d.rooms[roomId] ?? { finishes: {}, furniture: {} }
  const others = (d.custom ?? []).filter((c) => !s.custom.some((x) => x.id === c.id))
  return {
    ...d,
    custom: [...others, ...s.custom],
    rooms: { ...d.rooms, [roomId]: { ...cur, finishes: { ...cur.finishes, ...s.finishes }, arrangement: { placements: toPlacements(w(s)), ...(s.note ? { note: s.note } : {}) } } },
  }
}
const w = (s: Session) => s.world
