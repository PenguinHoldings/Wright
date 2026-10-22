/**
 * The designer agent's tools (docs/archive/designer-agent.md). The model acts through these and only these:
 * it finds real products (or specifies a made-to-measure piece), puts them where it wants in plain
 * spatial words, sets finishes, and is told after every step exactly what is wrong. It never
 * invents a product, a price or a coordinate the engine didn't give it.
 */
import { CATALOG, maybeEntry, OPEN, PHOTO_COLOUR, plan as getPlan, sized } from '../data'
import { customEntry, ensureCustom } from '../custom'
import { surfacesFor } from '../resolve'
import { shownTags } from '../taste/palette'
import { affirmed, COLOUR_HEX, lab } from '../taste/tagger'
import { scoreTags, vetoed, type Profile } from '../taste/profile'
import { SCALES } from '../taste/vocabulary'
import { CustomPiece, SLOTS, SURFACES, type CatalogEntry, type Design, type Grade, type Slot, type Surface } from '../types'
import { applyMoves } from '../taste/concept'
import { buyability, BUY_LABEL } from '../buy'
import { fixedCamera } from './camera'
import { compositionFor, type Kit, type KitStep } from './kit'
import { around, check, describePlace, describeRoom, locate, seatsAt, toPlacements, WALLS, worldFor, type Piece, type Problem, type RoomWorld, type Where } from './room'

export interface Session {
  world: RoomWorld
  grade: Grade
  profile?: Profile
  custom: CustomPiece[]
  finishes: Partial<Record<Surface, string>>
  /** Rough budget for the room's furniture, EGP. */
  budget?: number
  /** The signature kit the room is designed inside (palette lock, compositions, rules). */
  kit?: Kit
  /** What the brief requires of this room (e.g. seats at the table). */
  require: { seats?: number }
  /** Styling the designer places: plants, vases, bowls, books (the `style` tool). */
  styling: Styling[]
  /** Soft goods: the sofa's cushions (left to right) and the curtain fabric, as colours. */
  soft: { cushions?: string[]; curtain?: string }
  /** The last state with no errors (the 
evert tool). */
  checkpoint?: { pieces: Piece[]; styling: Styling[] }
  /** The walls' paint colour over the finish. */
  paint?: string
  done: boolean
  note: string
}

export function newSession(world: RoomWorld, grade: Grade, profile?: Profile, budget?: number, kit?: Kit, require: Session['require'] = {}): Session {
  // Inside a kit, the client's taste is read through the designer's: the kit's moves apply on top.
  const p = profile && kit ? applyMoves(profile, kit.moves) : profile
  return { world, grade, profile: p, custom: [], finishes: {}, budget, kit, require, styling: [], soft: {}, done: false, note: '' }
}

/** Does a product sit inside the kit's palette? (Owned pieces always do.) */
function inKit(s: Session, e: CatalogEntry): string | null {
  const k = s.kit
  if (!k || e.retailer === 'Already yours') return null
  const t = shownTags(e, s.profile ?? { scales: {}, sets: {}, multi: {}, vetoes: [], heroes: [] })
  for (const dim of ['wood_tone', 'metal', 'neutral', 'accent'] as const) {
    const v = t[dim]?.v as string | undefined
    const allowed = k.allow[dim]
    if (v && allowed && !allowed.includes(v) && !(dim === 'wood_tone' && v === 'none')) return `${dim === 'wood_tone' ? `${v} wood` : v} is outside the ${k.name} palette`
  }
  return null
}

// ─── The action the model sends ────────────────────────────────────────────

export const TOOLS = ['search', 'search_finish', 'custom', 'place', 'move', 'remove', 'finish', 'style', 'seat', 'paint', 'revert', 'done'] as const
export const STYLE_KINDS = ['floor_plant', 'table_plant', 'vase', 'bowl', 'books', 'table_lamp', 'throw', 'flowers'] as const
export interface Styling { id: string; kind: (typeof STYLE_KINDS)[number]; at: [number, number]; rot: number; elevation: number; height?: number }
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
  name?: string | null; w?: number | null; d?: number | null; h?: number | null; curved?: boolean | null; material?: string | null; owned?: boolean | null
  in_zone?: string | null; offset?: number | null; kind?: string | null; count?: number | null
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
    wall: str([...WALLS, 'focal', 'window', 'entry', 'opposite']), along: str(), gap: num, facing: str(), in_front_of: str(), beside: str(), over: str(), distance: num,
    side: str(['left', 'right']), corner: str(['NE', 'NW', 'SE', 'SW']), under_window: str(WALLS), centre: bool,
    at: { anyOf: [{ type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, { type: 'null' }] },
    rot: num, elevation: num, max_w: num, max_d: num, name: str(), w: num, d: num, h: num, curved: bool, material: str(), owned: bool,
    in_zone: str(['seating', 'dining']), offset: num, kind: str(STYLE_KINDS), count: num,
    colors: { anyOf: [{ type: 'array', maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['part', 'hex'], properties: { part: { type: 'string' }, hex: { type: 'string' } } } }, { type: 'null' }] },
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

/** Products for a slot, best first: the query's words, the client's (and kit's) taste, the palette. */
export function rankProducts(s: Session, slot: Slot, query: string, maxW?: number | null, maxD?: number | null): CatalogEntry[] {
  const words = query.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2)
  const pool = [
    // The look catalogue at the room's grade, plus every real product (IKEA's own model) at any grade:
    // a real piece is a real choice whatever it costs, and the budget is checked on the whole room.
    ...CATALOG.filter((e) => e.kind === 'furniture' && e.category === slot && (e.grade === s.grade || e.asset?.kind === 'ikea')).map(sized),
    ...OPEN.filter((e) => e.category === slot),
    ...s.custom.filter((c) => c.slot === slot).map(customEntry),
  ].filter((e) => (!maxW || (e.dims?.w ?? 0) <= maxW + 0.01) && (!maxD || (e.dims?.d ?? 0) <= maxD + 0.01))
    // The client's vetoes are absolute: a vetoed product is never offered. Inside a kit, only its palette.
    .filter((e) => !s.profile || !vetoed(s.profile, shownTags(e, s.profile)))
    .filter((e) => !inKit(s, e))
  return pool.map((e) => {
    const text = `${e.name} ${e.description} ${looks(e, s.profile)}`.toLowerCase()
    const hits = words.filter((w) => text.includes(w)).length
    const taste = s.profile ? scoreTags(s.profile, shownTags(e, s.profile)) : 0
    // What the client can actually buy comes first among equals: a real product page, then a
    // workshop piece at a fixed price, then an estimate.
    const b = buyability(e).status
    return { e, score: hits * 2 + taste * 0.6 + (b === 'buy' ? 0.8 : b === 'made_to_order' ? 0.6 : 0) }
  }).sort((x, y) => y.score - x.score || x.e.price_egp - y.e.price_egp).map((x) => x.e)
}

const FILLER = new Set(['with', 'and', 'the', 'for', 'from', 'that', 'this', 'large', 'small', 'big', 'long', 'low', 'tall', 'made', 'style', 'piece', 'seat', 'seater', 'table', 'chair', 'lamp', 'unit',
  'two', 'three', 'four', 'pair', 'solid', 'feet', 'legs', 'frame', 'base', 'top', 'detail', 'accent', 'colour', 'color', 'finish', 'slim', 'simple', 'plain', 'matte', 'minimal', 'pattern', 'gloss'])

const NOT_A_COLOUR = new Set(['glass', 'bright', 'multicolour'])
/** Colour words a designer uses, beyond the shops' own (tagger COLOUR_HEX), with the colour each means. */
const WANTED_HEX: Record<string, string> = {
  ...COLOUR_HEX,
  ivory: '#efe8d8', sand: '#d8c8a8', stone: '#cfc8ba', undyed: '#e2d9c6', linen: '#ddd3c0', boucle: '#ece3cf', oatmeal: '#d9cdb8',
  taupe: '#a3968a', greige: '#b9b0a2', charcoal: '#3a3a3c', cognac: '#a5612f', tan: '#b98a5a', camel: '#c19a6b', caramel: '#b0703c', rust: '#a8502e',
  navy: '#232f4b', sage: '#a3ad94', teal: '#2f6f73', mustard: '#c99a2e', ochre: '#c28a2c', burgundy: '#6b2433', plum: '#5e3a52', blush: '#e3c3bb',
  travertine: '#d9cbb5', marble: '#e9e6e0', jute: '#b89a6e', sisal: '#c2a877', wicker: '#c49a63', cane: '#cfae7a', ebony: '#2b2622', mahogany: '#5a2d22', teak: '#9a6a3c',
  emerald: '#1f5b45', oxblood: '#5c1f1f', aubergine: '#3f2238', ink: '#1f2433', indigo: '#2c3a66', bleached: '#dccfb6', whitewashed: '#e6dfd0',
  'dark-wood': '#3e2a1f', 'dark-oak': '#5a4330', 'pale-oak': '#dcc7a0', 'light-oak': '#d8c09a', 'mid-oak': '#b08a5c', 'blackened-steel': '#232323', 'black-steel': '#1e1e1e',
  wool: '#ddd5c4', cotton: '#eeeae0', plaster: '#e6ded0', espresso: '#33241c', chocolate: '#4a2f22', sandstone: '#cdb894', limestone: '#d8d0bf',
}

/**
 * What the shops have for a piece the designer described: real products shown as themselves (their own
 * 3D model), best match to the designer's words first, with which of those words each one answers — so
 * the designer chooses knowing what exists, after having had the idea (plan → search → choose).
 */
export function realMatches(s: Session, slot: Slot, text: string, n = 8): { entry: CatalogEntry; hits: string[]; line: string }[] {
  const words = [...new Set(affirmed(text.toLowerCase()).split(/[^a-z]+/).filter((w) => w.length > 2 && !FILLER.has(w) && !slot.includes(w)))]
  // One product is listed once, however many looks carry it.
  const seen = new Set<string>()
  const real = rankProducts(s, slot, text).filter((e) => e.asset && !e.unbound).filter((e) => {
    const key = `${e.asset!.kind}:${e.asset!.id}`
    return seen.has(key) ? false : (seen.add(key), true)
  })
  // The colours the designer named, as colours: a product is as near as its photograph is to any of them.
  const t = affirmed(text.toLowerCase()).normalize('NFD').replace(/[̀-ͯ]/g, '')
  // The first colour named is the piece's own ("oatmeal linen sofa, black steel legs" is an oatmeal
  // sofa): a product is as near as its photograph is to that one; the others are details.
  const named = Object.entries(WANTED_HEX).filter(([w]) => !NOT_A_COLOUR.has(w))
    .map(([w, hex]) => ({ w, at: t.search(new RegExp(`\\b${w.replace('-', '[- ]')}\\b`)), q: lab(hex) })).filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at || b.w.length - a.w.length)
  // "dark wood" is one colour, not "dark wood" and then whatever "wood" would mean.
  const wanted = named.filter((x, i) => !named.slice(0, i).some((y) => x.at >= y.at && x.at < y.at + y.w.length))
  const colour = (e: CatalogEntry) => {
    const hex = PHOTO_COLOUR[e.id]
    if (!hex || !wanted.length) return 0
    const c = lab(hex)
    const dE = (q: { L: number; a: number; b: number }) => Math.hypot(q.L - c.L, q.a - c.a, q.b - c.b)
    const main = dE(wanted[0]!.q)
    const detail = wanted.length > 1 ? Math.max(0, 1 - Math.min(...wanted.slice(1).map((x) => dE(x.q))) / 35) : 0
    return Math.max(0, 1 - main / 35) * 3 - (main > 45 ? 2 : 0) + detail * 0.4
  }
  // Colour is judged from the photograph, so a colour word in a product's name earns nothing more.
  const colourWords = new Set([...Object.keys(WANTED_HEX).flatMap((w) => w.split('-')), 'dark', 'light', 'pale', 'deep', 'wood', 'wooden', 'hand'])
  const shelving = /book|shel|librar|display|vitrine|record|\btall\b/.test(t)
  const scored = real.map((e, rank) => {
    const about = `${e.name} ${e.description} ${looks(e, s.profile)}`.toLowerCase()
    const hits = words.filter((w) => !(colourWords.has(w) && PHOTO_COLOUR[e.id]) && about.includes(w))
    // A dining table that can't seat the brief is no answer, whatever its colour.
    const seats = slot === 'dining_table' && s.require.seats && e.dims ? (seatsAt(e.dims, 0.5).total >= s.require.seats ? 2 : -3) : 0
    // Bookcases and shelving stand in the sideboard slot: offered when the words ask for one, not otherwise.
    const tall = slot !== 'sideboard' ? 0 : (e.dims?.h ?? 0) > 1.25 ? (shelving ? 2 : -4) : shelving ? -1 : 0
    return { e, rank, hits, score: hits.length + colour(e) + seats + tall }
  })
  // Mostly the best answers to the words and colours; the rest, the best for this client's taste
  // whatever the words — a shortlist of near-misses gives the designer nothing to choose from.
  const best = [...scored].sort((a, b) => b.score - a.score || a.rank - b.rank).slice(0, Math.ceil(n * 0.75))
  const rest = scored.filter((x) => !best.includes(x) && colour(x.e) >= 0 && x.score >= 0).slice(0, n - best.length)
  return [...best, ...rest].map(({ e, hits }) => ({
    entry: e, hits,
    line: `${e.id} — ${e.name} (${e.retailer}) · ${e.description.match(/\(([^)]+)\)/)?.[1] ?? (looks(e, s.profile) || '—')} · ${sizeOf(e)}${slot === 'dining_table' && e.dims ? ` (seats ${seatsAt(e.dims, 0.5).total})` : ''} · ${money(e.price_egp)} · answers: ${hits.join(', ') || 'none of your words'}`,
  }))
}

function search(s: Session, a: Action): string {
  const slot = a.slot as Slot
  if (!SLOTS.includes(slot)) return `search: slot must be one of ${SLOTS.join(', ')}`
  const found = rankProducts(s, slot, a.query ?? '', a.max_w, a.max_d)
  if (!found.length) return `search ${slot}: nothing at ${s.grade}${a.max_w ? ` under ${a.max_w} m wide` : ''}${s.kit ? ` in the ${s.kit.name} palette` : ''}. Try without limits, or specify a custom piece.`
  return `search ${slot}${a.query ? ` "${a.query}"` : ''} (${found.length} found, best first):\n` + found.slice(0, 7).map((e) =>
    `  ${e.id} — ${e.name} (${e.retailer ?? 'workshop'}, ${BUY_LABEL[buyability(e).status].toLowerCase()}) · ${sizeOf(e)} · ${money(e.price_egp)} · ${looks(e, s.profile) || '—'}`).join('\n')
}

/** Finishes for a surface, best first, within the palette. */
export function rankFinishes(s: Session, surface: Surface, query: string): CatalogEntry[] {
  // Stems, so "panelling" finds "wall-panel moulding" and "herringbone" finds "herringbone parquet".
  const words = query.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2).map((w) => (w.length > 6 ? w.slice(0, 5) : w))
  return CATALOG.filter((e) => e.kind === 'finish' && e.category === surface && e.grade === s.grade)
    .filter((e) => !s.profile || !vetoed(s.profile, shownTags(e, s.profile)))
    .filter((e) => !inKit(s, e))
    .map((e) => ({ e, score: words.filter((w) => `${e.name} ${e.description}`.toLowerCase().includes(w)).length * 2 + (s.profile ? scoreTags(s.profile, shownTags(e, s.profile)) * 0.6 : 0) }))
    .sort((x, y) => y.score - x.score).map((x) => x.e)
}

function searchFinish(s: Session, a: Action): string {
  const surface = a.surface as Surface
  const allowed = surfacesFor(s.world.room.type)
  if (!allowed.includes(surface)) return `search_finish: this room's surfaces are ${allowed.join(', ')}`
  return `finishes for ${surface}:\n` + rankFinishes(s, surface, a.query ?? '').slice(0, 6).map((e) => `  ${e.id} — ${e.name} · ${money(e.price_egp)}/${e.unit} · ${looks(e, s.profile) || e.description.slice(0, 60)}`).join('\n')
}

function custom(s: Session, a: Action): string {
  const slot = a.slot as Slot
  if (!SLOTS.includes(slot)) return `custom: slot must be one of ${SLOTS.join(', ')}`
  if (!a.w || !a.d || !a.h) return 'custom: give w, d and h in metres'
  const slug = (a.name ?? slot).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || slot
  let id = `custom.${slug}`
  for (let k = 2; s.custom.some((c) => c.id === id); k++) id = `custom.${slug}-${k}`
  const colors = Object.fromEntries((a.colors ?? []).filter((c) => /^#[0-9a-fA-F]{6}$/.test(c.hex)).map((c) => [c.part, c.hex]))
  const parsed = CustomPiece.safeParse({ id, slot, name: (a.name ?? `Custom ${slot}`).slice(0, 60), grade: s.grade, dims: { w: a.w, d: a.d, h: a.h }, colors: Object.keys(colors).length ? colors : { main: '#c8b89c' }, curved: !!a.curved, material: (a.material ?? '').slice(0, 80), owned: !!a.owned })
  if (!parsed.success) return `custom: ${parsed.error.issues[0]?.message}`
  s.custom.push(parsed.data)
  const e = customEntry(parsed.data)
  return `custom piece ${id} — ${e.name}, ${sizeOf(e)}, ${parsed.data.owned ? "the client's own piece (no cost)" : `workshop estimate ${money(e.price_egp)}`}. Place it with entry "${id}".`
}

const whereOf = (a: Action): Where => ({
  wall: (a.wall ?? undefined) as Where['wall'], along: a.along == null ? undefined : (isNaN(Number(a.along)) ? a.along as Where['along'] : Number(a.along)),
  gap: a.gap ?? undefined, facing: a.facing ?? undefined, in_front_of: a.in_front_of ?? undefined, beside: a.beside ?? undefined, over: a.over ?? undefined,
  distance: a.distance ?? undefined, side: (a.side ?? undefined) as Where['side'], corner: (a.corner ?? undefined) as Where['corner'],
  under_window: (a.under_window ?? undefined) as Where['under_window'], centre: a.centre ?? undefined, at: a.at ? [a.at[0]!, a.at[1]!] : undefined,
  rot: a.rot ?? undefined, elevation: a.elevation ?? undefined,
  in_zone: (a.in_zone ?? undefined) as Where['in_zone'], offset: a.offset ?? undefined,
})

const productFor = (s: Session, id: string) => (maybeEntry(id) ? sized(maybeEntry(id)!) : undefined) ??(s.custom.find((c) => c.id === id) ? customEntry(s.custom.find((c) => c.id === id)!) : undefined)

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
    const out = runTool(s, a)
    // The last state with no errors, for `revert`: a change you can't make work is undone, not chased.
    if (a.tool !== 'revert' && !problems(s).some((p) => p.severity === 'error')) s.checkpoint = { pieces: s.world.pieces.map((p) => ({ ...p })), styling: s.styling.map((x) => ({ ...x })) }
    return out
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
    case 'seat': {
      // Chairs around a table, all at once: along both long sides then the ends, as many as truly
      // fit (a chair's width plus a hand's breadth each); any that would clash are left out.
      const table = s.world.pieces.find((p) => p.id === a.id)
      if (!table || !['dining_table', 'desk'].includes(table.slot)) return `seat: "${a.id}" isn't a table in the room`
      const e = a.entry ? productFor(s, a.entry) : undefined
      if (!e?.dims) return 'seat: give entry, a chair from search (slot dining_chair)'
      const want = Math.max(2, Math.min(14, a.count ?? s.require.seats ?? 6))
      for (const p of s.world.pieces.filter((x) => x.slot === 'dining_chair' && x.id.startsWith(`${table.id}_c`))) s.world.pieces.splice(s.world.pieces.indexOf(p), 1)
      const fit = Math.min(want, seatsAt(table, e.dims.w).total)
      let placed = 0
      for (const [i, pos] of around(table, fit, e.dims).entries()) {
        const piece: Piece = { id: `${table.id}_c${i + 1}`, slot: 'dining_chair', entry: e.id, name: e.name, w: e.dims.w, d: e.dims.d, h: e.dims.h, elevation: 0, ...pos }
        s.world.pieces.push(piece)
        if (check(s.world).some((p) => p.severity === 'error' && (p.piece === piece.id || p.message.includes(piece.id)))) s.world.pieces.pop(); else placed++
      }
      return `seated ${placed} of ${want} around ${table.id}${placed < want ? ` — the table or the room is too small for ${want}: a longer table, or more space around it` : ''}`
    }
    case 'paint': {
      // Colours the designer sets: part "walls" paints the walls over the finish, "cushion" (repeat,
      // left to right) the sofa's cushions, "curtain" the curtain fabric.
      const hex = /^#[0-9a-fA-F]{6}$/
      const cs = (a.colors ?? []).filter((c) => hex.test(c.hex))
      if (!cs.length) return 'paint: give colors like [{part: "walls", hex: "#b9bfae"}]'
      const walls = cs.find((c) => c.part === 'walls'), curtain = cs.find((c) => c.part === 'curtain'), cushions = cs.filter((c) => c.part.startsWith('cushion')).map((c) => c.hex)
      if (walls) s.paint = walls.hex
      if (curtain) s.soft.curtain = curtain.hex
      if (cushions.length) s.soft.cushions = cushions
      return `painted${walls ? ` walls ${walls.hex}` : ''}${cushions.length ? ` cushions ${cushions.join(' ')}` : ''}${curtain ? ` curtain ${curtain.hex}` : ''}`
    }
    case 'revert': {
      if (!s.checkpoint) return 'revert: there is no error-free state to go back to yet'
      s.world.pieces = s.checkpoint.pieces.map((p) => ({ ...p }))
      s.styling = s.checkpoint.styling.map((x) => ({ ...x }))
      return `reverted to the last state with no errors (${s.world.pieces.length} pieces)`
    }
    case 'remove': {
      const st = s.styling.findIndex((x) => x.id === a.id)
      if (st >= 0) { s.styling.splice(st, 1); return `removed ${a.id}` }
      const i = s.world.pieces.findIndex((x) => x.id === a.id)
      if (i < 0) return `remove: no piece "${a.id}"`
      s.world.pieces.splice(i, 1)
      return `removed ${a.id}`
    }
    case 'style': return style(s, a)
    case 'finish': {
      const e = a.entry ? maybeEntry(a.entry) : undefined
      if (!e || e.kind !== 'finish') return `finish: unknown finish "${a.entry}" — use an id from search_finish`
      if (!surfacesFor(s.world.room.type).includes(e.category as Surface)) return `finish: ${e.category} is not a surface of this room`
      s.finishes[e.category as Surface] = e.id
      return `finish ${e.category} = ${e.name}`
    }
    case 'done': {
      const errors = problems(s).filter((p) => p.severity === 'error')
      if (errors.length) return `done refused: ${errors.length} problem(s) left — fix them first${s.checkpoint ? ' (or revert to the last error-free state, then done)' : ''}: ${errors.map((e) => e.message.split(' (')[0]).join('; ')}`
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
  const kit: Problem[] = []
  for (const p of s.world.pieces) {
    const e = productFor(s, p.entry)
    const why = e ? inKit(s, e) : null
    if (why) kit.push({ severity: 'error', piece: p.id, message: `${p.id}: ${why} — choose within it` })
  }
  const cap = s.kit?.maxPieces[s.world.room.type]
  if (cap && s.world.pieces.length > cap) kit.push({ severity: 'warning', message: `${s.world.pieces.length} pieces — ${s.kit!.name} allows ${cap} in a ${s.world.room.type}; take something out` })
  const seats = s.world.pieces.filter((p) => p.slot === 'dining_chair').length
  if (s.require.seats && s.world.pieces.some((p) => p.slot === 'dining_table') && seats < s.require.seats) kit.push({ severity: 'warning', message: `the brief asks for ${s.require.seats} at the table; there are ${seats} chairs` })
  return [...vetoes, ...kit, ...check(s.world)]
}

/**
 * A session rebuilt from a saved design (a review's version): the room's arrangement back into
 * pieces, its custom pieces and finishes — so a reviewer sees the plan and the agent can revise.
 */
export function sessionFromDesign(d: Design, roomId: string, profile?: Profile, kit?: Kit, require: Session['require'] = {}): Session {
  const plan = getPlan(d.plan)
  const room = plan.rooms.find((r) => r.id === roomId)
  if (!room) throw new Error(`No room ${roomId} in ${d.plan}`)
  ensureCustom(d)
  const s = newSession(worldFor(plan, room), d.rooms[roomId]?.grade ?? d.grade, profile, undefined, kit, require)
  s.custom = [...(d.custom ?? [])]
  s.finishes = { ...(d.rooms[roomId]?.finishes ?? {}) }
  s.soft = { ...(d.rooms[roomId]?.arrangement?.soft ?? {}) }
  s.paint = d.rooms[roomId]?.arrangement?.paint
  s.styling = (d.rooms[roomId]?.arrangement?.styling ?? []).map((x, i) => ({ id: `${x.kind.replace('_', '')}${i + 1}`, kind: x.kind, at: [x.at[0], x.at[1]], rot: x.rot, elevation: x.elevation, ...(x.height ? { height: x.height } : {}) }))
  const counts = new Map<string, number>()
  for (const p of d.rooms[roomId]?.arrangement?.placements ?? []) {
    const e = p.entry ? productFor(s, p.entry) : undefined
    const n = (counts.get(p.slot) ?? 0) + 1
    counts.set(p.slot, n)
    const dims = e?.dims ?? { w: p.envelope.w, d: p.envelope.d, h: 0.8 }
    s.world.pieces.push({ id: p.id ?? `${p.slot}${n}`, slot: p.slot, entry: p.entry ?? '', name: e?.name ?? p.slot, w: dims.w, d: dims.d, h: dims.h, at: p.at, rot: p.rot, elevation: p.elevation })
  }
  return s
}

// ─── The kit's first draft ─────────────────────────────────────────────────

/**
 * Lay down the kit's composition for this room as a first draft — no model involved: each step
 * picks the best product within the kit's palette (or the designer's custom piece) and places it
 * by the composition's spatial words. The agent then adapts the draft to the client and the room.
 */
export function draftFromKit(s: Session): string[] {
  const k = s.kit
  if (!k) return []
  const room = s.world.room
  const comp = compositionFor(k, room.type, room)
  if (!comp) return [`${k.name} has no composition for a ${room.type}`]
  const log: string[] = [`${k.name} · ${comp.name}: ${comp.note}`]
  // Finishes the kit prescribes, best match within its palette.
  for (const [surface, query] of Object.entries(k.finishes) as [Surface, string][]) {
    if (!surfacesFor(room.type).includes(surface)) continue
    const top = rankFinishes(s, surface, query)[0]
    if (top) { s.finishes[surface] = top.id; log.push(`finish ${surface}: ${top.name}`) }
  }
  return [...log, ...laySteps(s, comp.steps)]
}

/**
 * Lay a composition's steps into the room, in order: pick (catalogue search in the palette, or a
 * made-to-measure piece), then place at the designer's spot or the first alternative that fits.
 * Shared by kits and references — both are compositions written in spatial words.
 */
/**
 * The product for a piece the designer described: their made-to-measure piece, or the best catalogue
 * match — then, for catalogue picks, smaller matches to fall back to when the first doesn't fit the
 * room. A dining table is as long as the brief's seats need (the workshop makes it if nothing is).
 */
export function pickEntries(s: Session, step: Pick<KitStep, 'slot' | 'query' | 'custom' | 'max_w'>, seats = s.require.seats): CatalogEntry[] {
  const made = (a: Omit<Action, 'tool'>) => { const id = run(s, { tool: 'custom', ...a }).match(/custom\.[a-z0-9-]+/)?.[0]; return id ? productFor(s, id) : undefined }
  if (step.custom) {
    const e = made({ slot: step.slot, name: step.custom.name, w: step.custom.w, d: step.custom.d, h: step.custom.h, colors: step.custom.colors, curved: step.custom.curved, material: step.custom.material, owned: (step.custom as { owned?: boolean }).owned ?? false })
    return e ? [e] : []
  }
  const ranked = rankProducts(s, step.slot, step.query ?? '', step.max_w)
  if (step.slot === 'dining_table' && seats) {
    // The table the brief needs: one that seats everyone as chairs are really set round it (`seatsAt`:
    // about 60 cm a place along the sides, and one at each end of a table deep enough to sit at). It
    // used to ask for the length of a table with nobody at the ends until ten: an eight-seater had to
    // be 2.6 m, and one real table in fifty-three was.
    const real = ranked.find((x) => !!x.dims && seatsAt(x.dims, 0.5).total >= seats)
    if (real) return [real]
    // None does: the workshop makes it, a metre deep, so two of the party sit at its ends from eight up.
    const need = Math.min(3.6, 0.6 * Math.ceil((seats - (seats >= 8 ? 2 : 0)) / 2) + 0.2)
    const table = made({ slot: 'dining_table', name: `Oak table for ${seats}`, w: Math.round(need * 10) / 10, d: 1.0, h: 0.75, colors: [{ part: 'top', hex: '#d8bf94' }, { part: 'base', hex: '#c9ab7c' }], material: 'solid pale oak' })
    return table ? [table] : []
  }
  const out = ranked.slice(0, 1)
  const area = (e: CatalogEntry) => (e.dims?.w ?? 1) * (e.dims?.d ?? 1)
  for (const e of ranked.slice(1, 12)) if (out.length < 3 && area(e) <= area(out[out.length - 1]!) * 0.85) out.push(e)
  return out
}

export function laySteps(s: Session, steps: readonly KitStep[]): string[] {
  const log: string[] = []
  for (const step of steps) {
    const entry = pickEntries(s, step)[0]
    if (!entry) { log.push(`${step.id}: nothing in the palette${step.optional ? ' — left out' : ''}`); continue }
    const dims = entry.dims ?? { w: 1, d: 1, h: 1 }
    if (step.around) {
      const table = s.world.pieces.find((p) => p.id === step.around!.table)
      if (!table) { log.push(`${step.id}: no ${step.around.table} to seat around`); continue }
      const want = Math.max(step.around.count, s.require.seats ?? 0)
      // Only as many as truly fit: a chair's width plus a hand's breadth each, two at the ends for 10+.
      const fit = seatsAt(table, dims.w).total
      const n = Math.min(want, fit)
      around(table, n, dims).forEach((pos, i) => s.world.pieces.push({ id: `${step.id}${i + 1}`, slot: step.slot, entry: entry!.id, name: entry!.name, w: dims.w, d: dims.d, h: dims.h, elevation: 0, ...pos }))
      log.push(`${step.id} ×${n}: ${entry.name}${n < want ? ` (only ${n} fit this table)` : ''}`)
      continue
    }
    // Try the designer's place, then each alternative; keep the first that causes no error.
    // Then the designer's own fallback in a tighter room: the same place, the group pulled in.
    const tighter = [step.where, ...step.alt].flatMap((w) => w.distance !== undefined || w.offset !== undefined
      ? [0.85, 0.7].map((k) => ({ ...w, ...(w.distance !== undefined ? { distance: Math.round(w.distance * k * 100) / 100 } : {}), ...(w.offset !== undefined ? { offset: Math.round(w.offset * (k + 0.1) * 100) / 100 } : {}) }))
      : [])
    const places = [step.where, ...step.alt, ...tighter] as Where[]
    let placed = false
    for (const [i, where] of places.entries()) {
      try {
        const at = locate(s.world, { w: dims.w, d: dims.d, slot: step.slot }, where)
        const piece: Piece = { id: step.id, slot: step.slot, entry: entry.id, name: entry.name, w: dims.w, d: dims.d, h: dims.h, ...at }
        s.world.pieces.push(piece)
        const clash = (p: Problem) => p.severity === 'error' && (p.piece === piece.id || new RegExp(`\\b${piece.id}\\b`).test(p.message))
        const last = i === places.length - 1
        // Keep a clashing piece only if it's required and there's nowhere else to try: the agent fixes it.
        if (check(s.world).some(clash) && (step.optional || !last)) { s.world.pieces.pop(); continue }
        log.push(`${step.id}: ${entry.name}${i ? ' (alternative place)' : ''}`)
        placed = true
        break
      } catch (err) {
        if (i === places.length - 1) log.push(`${step.id}: ${(err as Error).message}`)
      }
    }
    if (!placed && step.optional) log.push(`${step.id}: doesn't fit here — left out`)
  }
  return log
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
    s.styling.length ? `Styling: ${s.styling.map((x) => `${x.id} (${x.kind.replace('_', ' ')} at ${x.at[0].toFixed(1)}, ${x.at[1].toFixed(1)}${x.elevation ? ' on a piece' : ''})`).join('; ')}` : 'Styling: none yet (the room gets automatic plants until you style it).',
    Object.keys(s.finishes).length ? `Finishes: ${Object.entries(s.finishes).map(([k, v]) => `${k}=${maybeEntry(v!)?.name}`).join('; ')}` : '',
    s.paint || s.soft.cushions || s.soft.curtain ? `Colours: ${[s.paint && `walls painted ${s.paint}`, s.soft.cushions && `cushions ${s.soft.cushions.join(' ')}`, s.soft.curtain && `curtain ${s.soft.curtain}`].filter(Boolean).join('; ')}` : '',
    '',
    found.length ? `Problems:\n${found.map((p: Problem) => `  ${p.severity === 'error' ? 'ERROR' : 'warn'} ${p.message}`).join('\n')}` : 'Problems: none.',
  ].filter((l) => l !== undefined).join('\n')
}

/**
 * Styling: a floor plant in a bare corner, a bowl on the coffee table, books on a console. Placed by
 * the same spatial words; on a piece (`over`) it sits on that piece's top.
 */
function style(s: Session, a: Action): string {
  const kind = a.kind as Styling['kind']
  if (!STYLE_KINDS.includes(kind)) return `style: kind must be one of ${STYLE_KINDS.join(', ')}`
  try {
    const where = whereOf(a)
    // Styling sits on surfaces you can reach — a table, a sideboard — never on a pendant or a picture.
    const base = where.over ? s.world.pieces.find((p) => p.id === where.over) : undefined
    if (base && (base.elevation > 0.5 || ['pendant', 'wall_art', 'mirror', 'rug'].includes(base.slot))) return `style: ${base.id} isn't a surface to style — use a table, sideboard or console`
    const at = locate(s.world, { w: 0.5, d: 0.5, slot: 'side_table' }, where)
    // A floor plant never stands in the way in: within 1.2 m of a door is where people walk.
    if (kind === 'floor_plant') {
      const { x, y, w, h } = s.world.room
      const near = s.world.openings.filter((o) => o.kind === 'door').some((o) => {
        const t = (o.from + o.to) / 2
        const c: [number, number] = o.wall === 'N' ? [x + t, y + h] : o.wall === 'S' ? [x + t, y] : o.wall === 'W' ? [x, y + t] : [x + w, y + t]
        return Math.hypot(c[0] - at.at[0], c[1] - at.at[1]) < 1.2 + (o.to - o.from) / 2
      })
      if (near) return 'style: that spot is the way in from a door — put the plant in another corner'
      // Nor in the corner you see the room from on entering (the fixed camera): it would fill the view.
      const eye = fixedCamera(s.world.plan, s.world.room).eye
      if (Math.hypot(eye[0] - at.at[0], eye[1] - at.at[1]) < 1.0) return 'style: that corner is where the room is first seen from — put the plant in another corner'
    }
    const on = where.over ? s.world.pieces.find((p) => p.id === where.over) : undefined
    // A lamp, a throw and flowers each belong on something: a table or sideboard; a sofa or chair.
    const seats = ['sofa', 'armchair', 'lounge_chair', 'bed']
    if (kind === 'throw' && (!on || !seats.includes(on.slot))) return 'style: a throw goes over a sofa, armchair or bed — say over: <its id>'
    if ((kind === 'table_lamp' || kind === 'flowers') && (!on || seats.includes(on.slot))) return `style: a ${kind.replace('_', ' ')} stands on a table, sideboard or console — say over: <its id>`
    const n = s.styling.filter((x) => x.kind === kind).length + 1
    const id = `${kind.replace('_', '')}${n}`
    let spot = at.at
    let elevation = on ? on.h : 0
    if (kind === 'throw' && on) {
      // Over one end of the seat, where a throw is left: toward the piece's right end, at seat height.
      const r: [number, number] = [Math.cos((on.rot * Math.PI) / 180), -Math.sin((on.rot * Math.PI) / 180)]
      // …inside the arm, on the seat cushion (forward of the back), not out over the end.
      const k = Math.max(0, on.w / 2 - 0.6)
      const f: [number, number] = on.slot === 'bed' ? [0, 0] : [Math.sin((on.rot * Math.PI) / 180) * 0.12, Math.cos((on.rot * Math.PI) / 180) * 0.12]
      spot = [on.at[0] + r[0] * k + f[0], on.at[1] + r[1] * k + f[1]]
      elevation = on.slot === 'bed' ? on.h : Math.min(0.48, on.h * 0.62)
    } else if (kind === 'table_lamp' && on) {
      // Toward one end of a long surface, so the lamp frames the piece rather than splitting it.
      const r: [number, number] = [Math.cos((on.rot * Math.PI) / 180), -Math.sin((on.rot * Math.PI) / 180)]
      const k = on.w > 1.2 ? on.w / 2 - 0.3 : 0
      spot = [on.at[0] - r[0] * k, on.at[1] - r[1] * k]
    }
    s.styling.push({ id, kind, at: spot, rot: on ? on.rot : at.rot, elevation, ...(a.h ? { height: a.h } : {}) })
    return `styled ${id}: ${kind.replace('_', ' ')}${on ? ` on ${on.id}` : ''} at (${spot[0].toFixed(2)}, ${spot[1].toFixed(2)})`
  } catch (err) {
    return `style: ${(err as Error).message}`
  }
}

/** The session as design choices: the room's arrangement, its finishes and the custom pieces. */
export function applyToDesign(s: Session, d: Design): Design {
  const roomId = s.world.room.id
  const cur = d.rooms[roomId] ?? { finishes: {}, furniture: {} }
  const others = (d.custom ?? []).filter((c) => !s.custom.some((x) => x.id === c.id))
  return {
    ...d,
    custom: [...others, ...s.custom],
    rooms: { ...d.rooms, [roomId]: { ...cur, finishes: { ...cur.finishes, ...s.finishes }, arrangement: { placements: toPlacements(w(s)), ...(s.note ? { note: s.note } : {}), ...(s.styling.length ? { styling: s.styling.map(({ id: _id, ...x }) => x) } : {}), ...(s.soft.cushions || s.soft.curtain ? { soft: s.soft } : {}), ...(s.paint ? { paint: s.paint } : {}) } } },
  }
}
const w = (s: Session) => s.world
