/**
 * The designer, room by room (docs/designer-agent.md §Plan → search → choose): one sequence that the
 * app and the scripts both run. The designer (a model) plans the room in its own words with no
 * catalogue in sight; code searches the real products for each piece; the designer chooses from what
 * exists; the solver lays it out; the result is written into the design. The model is reached through
 * `ask` (the app's backend, or the scripts' dev model), so this file holds no network code — and with
 * no model at all, `fakeSpec` gives a plain, valid room so nothing ever breaks.
 */
import { z } from 'zod'
import { maybeEntry, plan as getPlan } from '../data'
import { tasteFor } from '../resolve'
import { LIFESTYLE_LABEL } from '../taste/profile'
import { DESIGNED_ROOMS, type Design } from '../types'
import { patternGuide } from './pattern'
import { anchors, describeRoom, worldFor, type RoomWorld } from './room'
import { DesignSpec, solveSpec, type SolveReport } from './spec'
import { applyToDesign, newSession, rankFinishes, realMatches, type Session } from './tools'

/** Who the room is for, as the designer is told it. */
export interface Client {
  name: string
  brief: string
  vetoes: string[]
  /** Seats at the dining table, when the room has one. */
  seats?: number
  /** Pieces they keep, by name. */
  owned?: string[]
  /** This room's furniture budget, EGP. */
  budget?: number
}

export { DESIGNED_ROOMS }

export const designable = (type: string) => (DESIGNED_ROOMS as readonly string[]).includes(type)

/**
 * The client as the designer meets them, from what the intake learned: the brief the taste interview
 * wrote (headline, letter, this room's feeling, tensions, what they keep), how they live, and what
 * they never want.
 */
export function clientFor(design: Design, roomId: string): Client {
  const plan = getPlan(design.plan)
  const room = plan.rooms.find((r) => r.id === roomId)!
  const p = tasteFor(design, roomId)
  const b = p?.brief
  const lives = (p?.lifestyle ?? []).map((l) => LIFESTYLE_LABEL[l].toLowerCase())
  const brief = [
    b ? `${b.headline}. ${b.story}` : 'They have not described their taste yet: design a calm, timeless room that will suit most people, and say so.',
    b?.rooms[room.type] ? `This room should feel: ${b.rooms[room.type]}.` : '',
    b?.genre ? `Nearest genre: ${b.genre}.` : '',
    ...(b?.tensions ?? []).map((t) => `Pulls between ${t.between} — resolve it: ${t.resolve}.`),
    b?.anchors.length ? `Places they love: ${b.anchors.join('; ')}.` : '',
    lives.length ? `How they live: ${lives.join(', ')}.` : '',
  ].filter(Boolean).join(' ')
  const world = worldFor(plan, room)
  const dines = ['reception', 'living'].includes(room.type) && anchors(world).long
  const lifestyle = p?.lifestyle ?? []
  return {
    name: 'the client',
    brief,
    vetoes: p?.vetoes ?? [],
    seats: dines ? (lifestyle.includes('extended') || lifestyle.includes('formal_guests') ? 10 : 6) : undefined,
    owned: b?.keep.length ? b.keep : undefined,
    budget: design.budget_egp ? Math.round(design.budget_egp * 0.12) : undefined,
  }
}

/** What the designer is told before it writes a room: how the solver works, the room, the client. */
export function designerPrompt(world: RoomWorld, client: Client, reference = ''): string {
  const a = anchors(world)
  const requirements = [
    client.seats ? `Seats at the dining table: ${client.seats} (a dining group is required).` : '',
    client.owned?.length ? `They keep their own: ${client.owned.join(', ')} — specify it as a custom piece with owned: true (it costs nothing).` : '',
    `Never: ${client.vetoes.join(', ') || 'nothing'}. Every piece's colours are checked against the never list, made-to-measure pieces included (brass, bronze and gilt read as gold; charcoal and concrete as grey).${client.budget ? ` Furniture budget for this room: about EGP ${client.budget.toLocaleString('en-US')}.` : ''}`,
  ].filter(Boolean).join('\n')
  return `You are a senior interior designer in Cairo designing ONE room for a client. You write the DESIGN SPEC — the room in a designer's words — and a solver lays it out exactly in a real 3D model of their apartment. You never give coordinates: the solver knows how designers arrange each kind of group, finds the right products, checks every clearance, and tells you anything it couldn't do.

Each group has a kind — an arrangement pattern the solver knows how to lay (so you can rely on it):
${patternGuide(world.room.type)}
A group takes any pieces: what its pattern has no place for stays with the group, by its natural spot. When you want a piece somewhere the pattern wouldn't put it, give it place: relations to try in order — against a wall ({"wall": "window", "along": "any"}), close by another piece of the group by its role ({"by": "sofa"}), beside, facing or flanking one ({"flank": "coffee_table", "side": "left"}), above one on the wall, under a window, in a corner. Give seats on a group with a table.

Pieces: give each a role (its slot) and EITHER query (catalogue search words: material, colour, form — "curved boucle cream sofa") OR custom (made to measure by a Cairo workshop: name, w/d/h in metres, colours by part, material). Choose each piece for this client and this room — its form, material and colour are yours to decide; search the catalogue first and go made-to-measure when nothing there is right. A bookcase, a shelving wall or a display cabinet is a sideboard: say so in its words ("tall oak bookcase", "open shelving for records"). Rugs and art are made to size at a fixed rate. Prefer pieces that can be bought: real catalogue items, or the workshop's.
Surfaces: search words for floor/walls/ceiling ("honed travertine", "limewash plaster", "moulding scheme", "oak herringbone"). paint: the walls' colour as hex when it matters. soft: cushion colours left to right, curtain colour.
Styling: floor_plant (h ≥ 1.7 is an olive tree), table_plant, vase, bowl, books, flowers, table_lamp (the room's evening light — on a side table or sideboard), throw (on the sofa). Say on: the role it sits on.
Keep the room breathing: one clear focal point, a group that holds together, a small family of colours, styling on some surfaces and not all.

THE ROOM: ${describeRoom(world)}
Its focal wall is ${a.focal}, the windows are on ${a.window}, the way in is on ${a.entry}.${a.long ? ' It is long enough for a seating zone and a separate dining zone.' : ''}

THE CLIENT'S BRIEF (${client.name}): ${client.brief}
${requirements}${reference}`
}

/** For each piece the designer planned, what the shops have — best answer to its words first. */
export interface Found { group: string; role: string; words: string; wanted: string; matches: ReturnType<typeof realMatches> }

export function matchesFor(s: Session, spec: DesignSpec): Found[] {
  return spec.groups.flatMap((g) => g.pieces.filter((p) => !p.custom?.owned).map((p) => {
    const words = `${p.query ?? ''} ${p.custom ? `${p.custom.name} ${p.custom.material}` : ''}`.trim()
    return { group: g.id, role: p.role, words, wanted: p.custom ? `${p.custom.w} × ${p.custom.d} × ${p.custom.h} m` : '', matches: realMatches(s, p.role as never, words) }
  }))
}

/** A candidate's code in the list (and on a contact sheet): a letter per piece, a number per product. */
export function candidateCode(found: Found[], f: Found, i: number): string {
  return `${String.fromCharCode(65 + found.filter((x) => x.matches.length).indexOf(f))}${i + 1}`
}

/** The choose step: the designer's own spec beside what exists, and how to choose. */
export function choosePrompt(designer: string, spec: DesignSpec, found: Found[], photos: number | string[] = 0): string {
  // Photographs come as contact sheets (a number: rows of codes on each sheet) or one per candidate (their codes, in order).
  const note = typeof photos === 'number'
    ? (photos ? `\nTheir photographs are attached (the last ${photos} image${photos > 1 ? 's' : ''}): a row per piece, each photograph under its code in [brackets]. Look before you choose — the photograph is what will stand in the room; a product's name says little about its material or character.\n` : '')
    : (photos.length ? `\nTheir photographs are attached: the last ${photos.length} images, one per candidate, in this order: ${photos.join(', ')}. Look before you choose — the photograph is what will stand in the room; a product's name says little about its material or character.\n` : '')
  const list = found.map((f) => `${f.group} · ${f.role.replace('_', ' ')} — you wrote: "${f.words}"${f.wanted ? ` (${f.wanted})` : ''}\n${f.matches.length ? f.matches.map((m, i) => `   [${candidateCode(found, f, i)}] ${m.line}`).join('\n') : '   nothing real in the shops for this kind of piece'}`).join('\n')
  return `${designer}\n\nYOUR SPEC (written before seeing what the shops have):\n${JSON.stringify(spec)}\n\nWHAT THE SHOPS HAVE — real products, each shown in the room as itself (its own shape, colour and size), best match to your words first:\n${list}\n${note}\nNow choose, piece by piece:\n- Where a real product is right for this client and your concept — its colour, material, form and size — set "product" to its id (the text before the dash). The room is then built from things they can actually buy.\n- Where none is right, change nothing: keep your made-to-measure piece or your search words — the workshop makes it as you described, and no shop product is put in its place. A wrong colour, the wrong material or the wrong character is not right; don't bend the concept to fit a product.\n- A product must do the job the brief gives it: a dining table has to seat everyone the brief asks for (each table says how many it seats) — a shorter one is not right, however good it looks.
- Real products come in real sizes, often larger than you pictured. If what you choose makes the room fuller, take something out or choose smaller: the room must still breathe.
- You may adjust a group to suit a product you choose (a smaller rug under a smaller table).\nKeep everything else as it is. Write the whole spec.`
}

/** Passed over is passed over: a piece the designer saw candidates for and left is made to measure. */
export function markPassedOver(spec: DesignSpec, found: Found[]): DesignSpec {
  for (const p of spec.groups.flatMap((g) => g.pieces)) if (!p.product && !p.custom && found.some((f) => f.role === p.role && f.matches.length)) p.workshop = true
  return spec
}

/** The JSON Schema of a spec, for a model that answers in JSON. */
export const specSchema = () => z.toJSONSchema(DesignSpec, { io: 'input' })

/**
 * A plain room with no model: the usual groups for the room's type, in the client's palette words —
 * so the app works offline and in tests. It says what it is.
 */
export function fakeSpec(world: RoomWorld, client: Client): DesignSpec {
  const type = world.room.type
  const groups: DesignSpec['groups'] = []
  if (type === 'master' || type === 'bedroom') {
    groups.push({ id: 'bed', kind: 'bed_wall', intent: 'A calm bed wall.', pieces: [
      { role: 'bed', query: 'upholstered bed, soft neutral', count: 1, optional: false },
      { role: 'nightstand', query: 'oak bedside table', count: 2, optional: false },
      { role: 'rug', query: 'plain wool rug, neutral', count: 1, optional: true },
    ] })
    groups.push({ id: 'storage', kind: 'storage_wall', intent: 'Clothes away.', pieces: [{ role: 'wardrobe', query: 'white wardrobe', count: 1, optional: true }] })
  } else {
    groups.push({ id: 'seating', kind: 'conversation', intent: 'A comfortable group to sit and talk.', arrangement: 'sofa_and_pair', pieces: [
      { role: 'sofa', query: 'three-seat sofa, soft neutral fabric', count: 1, optional: false },
      { role: 'armchair', query: 'armchair, neutral fabric', count: 2, optional: false },
      { role: 'coffee_table', query: 'oak coffee table', count: 1, optional: false },
      { role: 'rug', query: 'plain wool rug, neutral', count: 1, optional: true },
      { role: 'floor_lamp', query: 'floor lamp, linen shade', count: 1, optional: true },
    ] })
    if (client.seats) groups.push({ id: 'dining', kind: 'dining', intent: 'A table for everyone.', seats: client.seats, pieces: [
      { role: 'dining_table', query: 'oak dining table', count: 1, optional: false },
      { role: 'dining_chair', query: 'oak dining chair', count: client.seats, optional: false },
      { role: 'pendant', query: 'pendant light', count: 1, optional: true },
    ] })
    groups.push({ id: 'focal', kind: 'focal_wall', intent: 'Something to look at.', pieces: [{ role: 'sideboard', query: 'low oak sideboard', count: 1, optional: true }] })
  }
  return DesignSpec.parse({ concept: 'A plain, calm room (made without the designer — no model was available).', rationale: [], groups, styling: [{ kind: 'floor_plant', h: 1.8 }] })
}

/** A model reached by the caller: a prompt (and images) in, a JSON object out — or undefined when there is none. */
export type AskModel = (prompt: string, images: string[]) => Promise<unknown | undefined>

export type DesignStep = 'planning' | 'searching' | 'choosing' | 'laying out' | 'done'

export interface DesignedRoom {
  design: Design
  /** What the designer planned before seeing the shops, and the spec it chose. */
  plan: DesignSpec
  spec: DesignSpec
  report: SolveReport
  /** Pieces it chose a real product for, of how many. */
  real: { chosen: number; of: number }
  /** True when no model answered and the room is the plain stand-in. */
  fake: boolean
}

/** Solve a spec into a room of the design, keeping the spec with it (a swap or an edit re-solves from it). */
export function layOut(design: Design, roomId: string, spec: DesignSpec, client = clientFor(design, roomId)): { design: Design; report: SolveReport } {
  const plan = getPlan(design.plan)
  const room = plan.rooms.find((r) => r.id === roomId)!
  const s = newSession(worldFor(plan, room), design.grade, tasteFor(design, roomId), client.budget, undefined, { seats: client.seats })
  // Made-to-measure pieces of an earlier solve of this room are made again from the spec, not kept.
  const old = new Set((design.rooms[roomId]?.arrangement?.placements ?? []).map((p) => p.entry).filter((e): e is string => !!e?.startsWith('custom.')))
  const base = { ...design, custom: (design.custom ?? []).filter((c) => !old.has(c.id)) }
  const report = solveSpec(s, spec, (surface, q) => rankFinishes(s, surface as never, q)[0]?.id)
  const out = applyToDesign(s, base)
  out.rooms[roomId] = { ...out.rooms[roomId]!, arrangement: { ...out.rooms[roomId]!.arrangement!, note: spec.concept.slice(0, 600), spec: spec as unknown as Record<string, unknown> } }
  return { design: out, report }
}

/** The designer's spec a room was solved from, if it has one. */
export function roomSpec(design: Design, roomId: string): DesignSpec | undefined {
  const raw = design.rooms[roomId]?.arrangement?.spec
  const p = raw ? DesignSpec.safeParse(raw) : undefined
  return p?.success ? p.data : undefined
}

/**
 * What else the shops have for a piece of a designed room: the shortlist for the designer's own words
 * for it (the product it stands as first), real products only.
 */
export function shortlistFor(design: Design, roomId: string, slot: string) {
  const spec = roomSpec(design, roomId)
  const piece = spec?.groups.flatMap((g) => g.pieces).find((p) => p.role === slot)
  if (!spec || !piece) return []
  const plan = getPlan(design.plan)
  const room = plan.rooms.find((r) => r.id === roomId)!
  const client = clientFor(design, roomId)
  const s = newSession(worldFor(plan, room), design.grade, tasteFor(design, roomId), client.budget, undefined, { seats: client.seats })
  const words = `${piece.query ?? ''} ${piece.custom ? `${piece.custom.name} ${piece.custom.material}` : ''}`.trim() || slot.replace('_', ' ')
  const found = realMatches(s, slot as never, words, 12)
  // What stands in the room now: the designer's pick, else what the solver found for its words.
  const current = piece.product ?? design.rooms[roomId]?.arrangement?.placements.find((p) => p.slot === slot)?.entry
  const standing = current ? maybeEntry(current) : undefined
  if (standing?.asset && !found.some((m) => m.entry.id === standing.id)) found.unshift({ entry: standing, hits: [], line: '' })
  return [...found.filter((m) => m.entry.id === current), ...found.filter((m) => m.entry.id !== current)].map((m) => ({ entry: m.entry, current: m.entry.id === current }))
}

/**
 * Swap a piece of a designed room for a real product (or back to made to measure, `productId` null),
 * and lay the room out again around it: every piece of that role in the spec takes the product.
 */
export function swapPiece(design: Design, roomId: string, slot: string, productId: string | null): { design: Design; report: SolveReport } {
  const spec = roomSpec(design, roomId)
  if (!spec) throw new Error('This room has no designer’s spec to swap in.')
  const next: DesignSpec = { ...spec, groups: spec.groups.map((g) => ({ ...g, pieces: g.pieces.map((p) => (p.role !== slot ? p
    : productId ? { ...p, product: productId, workshop: undefined }
    : { ...p, product: undefined, workshop: true })) })) }
  return layOut(design, roomId, next)
}

async function askSpec(ask: AskModel, prompt: string, images: string[]): Promise<DesignSpec | undefined> {
  const raw = await ask(prompt, images)
  if (raw === undefined) return undefined
  const first = DesignSpec.safeParse(raw)
  if (first.success) return first.data
  const again = await ask(`${prompt}\n\nYour last answer didn't match the format: ${first.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}. Answer again.`, images)
  return again === undefined ? undefined : DesignSpec.parse(again)
}

/**
 * Design one room of a design: plan → search → choose → lay out, written into the design. `photos`
 * turns a shortlist into images for the choose step (the app sends product photographs; the scripts
 * a contact sheet); leave it out to choose from words alone.
 */
export async function designRoom(design: Design, roomId: string, ask: AskModel, opts: {
  onStep?: (step: DesignStep) => void
  /** The shortlist as images for the choose step: contact sheets (`codes` left out) or one photo per candidate with its code. */
  photos?: (found: Found[]) => Promise<{ images: string[]; codes?: string[] }>
  client?: Client
  images?: string[]
} = {}): Promise<DesignedRoom> {
  const plan = getPlan(design.plan)
  const room = plan.rooms.find((r) => r.id === roomId)
  if (!room) throw new Error(`No room ${roomId}`)
  const client = opts.client ?? clientFor(design, roomId)
  const world = worldFor(plan, room)
  const profile = tasteFor(design, roomId)
  const session = () => newSession(worldFor(plan, room), design.grade, profile, client.budget, undefined, { seats: client.seats })
  const designer = designerPrompt(world, client)
  opts.onStep?.('planning')
  const planned = await askSpec(ask, `${designer}\n\nWrite the design spec for this room.`, opts.images ?? [])
  let spec = planned ?? fakeSpec(world, client)
  const fake = !planned
  if (planned) {
    opts.onStep?.('searching')
    const found = matchesFor(session(), planned)
    const photos = opts.photos ? await opts.photos(found) : { images: [] }
    opts.onStep?.('choosing')
    const chosen = await askSpec(ask, choosePrompt(designer, planned, found, photos.codes ?? photos.images.length), [...(opts.images ?? []), ...photos.images])
    spec = markPassedOver(chosen ?? planned, found)
  }
  opts.onStep?.('laying out')
  const { design: out, report } = layOut(design, roomId, spec, client)
  opts.onStep?.('done')
  const pieces = spec.groups.flatMap((g) => g.pieces)
  return { design: out, plan: planned ?? spec, spec, report, real: { chosen: pieces.filter((p) => p.product).length, of: pieces.length }, fake }
}
