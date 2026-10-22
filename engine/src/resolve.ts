/**
 * Resolve a Design (a few choices) into concrete, validated choices for every room.
 *
 * Precedence per room and surface: room override → whole-home override → the look's default
 * (first option) at the room's effective grade. Overrides must be options the look offers at
 * that grade; anything else is ignored and reported, never silently kept.
 */
import { CATALOG, entry, look as getLook, maybeEntry, plan as getPlan } from './data'
import { compileStyle, rankOptions } from './taste/compiler'
import { roomProfile } from './taste/household'
import { fixedCamera, photoCameras } from './agent/camera'
import { ensureCustom } from './custom'
import { autoLayout } from './layout/auto'
import { ensurePlan } from './layout/draft'
import { applyMoves, roomMove } from './taste/concept'
import type { Profile } from './taste/profile'
import { fitsEnvelope } from './validate'
import { DESIGNED_ROOMS,
  BEDROOMS, CIRCULATION, GRADES, ROOM_SLOTS, SIZED_SLOTS, WET_ROOMS,
  type CatalogEntry, type Design, type Grade, type LayoutVariant, type Look, type Plan, type Room,
  type RoomType, type Slot, type SlotPlacement, type Surface,
} from './types'

/** Which surfaces a room type carries. `doors` is whole-home and handled separately. */
export function surfacesFor(type: RoomType): Surface[] {
  if (WET_ROOMS.includes(type)) return ['bath_walls', 'bath_floor', 'bath_fittings', 'ceiling']
  const floor: Surface = BEDROOMS.includes(type) ? 'bedroom_floor' : 'floor'
  const base: Surface[] = [floor, 'walls', 'ceiling']
  if (type === 'kitchen') base.push('kitchen_fronts', 'kitchen_counter', 'kitchen_backsplash')
  return base
}

export const slotsFor = (type: RoomType): readonly Slot[] => ROOM_SLOTS[type] as readonly Slot[]

/** A room's slots: its type's, plus any a concept's programme added to its layout (a reading chair). */
export const roomSlots = (type: RoomType, layout: LayoutVariant): readonly Slot[] =>
  [...new Set([...slotsFor(type), ...layout.placements.map((p) => p.slot)])]

export interface ResolvedRoom {
  room: Room
  grade: Grade
  layout: LayoutVariant
  finishes: Partial<Record<Surface, CatalogEntry>>
  furniture: Partial<Record<Slot, CatalogEntry>>
}

export interface ResolvedDesign {
  design: Design
  plan: Plan
  look: Look
  rooms: ResolvedRoom[]
  doors: CatalogEntry
  /** Overrides that were ignored because they don't belong to the look/grade or don't fit. */
  warnings: string[]
}

export function effectiveGrade(design: Design, roomId: string): Grade {
  return design.rooms[roomId]?.grade ?? design.grade
}

/** Options for a finish surface at a grade. */
export function finishOptions(look: Look, surface: Surface, grade: Grade): CatalogEntry[] {
  return look.finishes[surface][grade].map(entry)
}

/** Options for a furniture slot at a grade, filtered to those that fit every placement in the layout. */
export function furnitureOptions(look: Look, slot: Slot, grade: Grade, layout?: LayoutVariant): CatalogEntry[] {
  const all = look.furniture[slot][grade].map(entry)
  if (!layout) return all
  const placements = layout.placements.filter((p) => p.slot === slot)
  return all.filter((e) => placements.every((p) => fitsEnvelope(e, p)))
}

/** With a taste profile: every pool finish for the surface at the grade. */
export function poolFinishes(surface: Surface, grade: Grade): CatalogEntry[] {
  return CATALOG.filter((e) => e.kind === 'finish' && e.category === surface && e.grade === grade)
}

/** With a taste profile: every pool piece for the slot at the grade that fits the layout. */
export function poolFurniture(slot: Slot, grade: Grade, layout?: LayoutVariant): CatalogEntry[] {
  const placements = layout?.placements.filter((p) => p.slot === slot) ?? []
  return CATALOG.filter((e) => e.kind === 'furniture' && e.category === slot && e.grade === grade && placements.every((p) => fitsEnvelope(e, p)))
}

/**
 * The options offered for a slot or surface: the look's vetted options, or — for a taste design —
 * the pool ranked by the profile (best first, vetoes removed, the current pick always included).
 */
export function offeredOptions(design: Design, look: Look, target: Slot | Surface, kind: 'finish' | 'furniture', grade: Grade, roomType: RoomType, layout?: LayoutVariant, current?: string, n = 8, roomId?: string): CatalogEntry[] {
  if (!design.taste) return kind === 'finish' ? finishOptions(look, target as Surface, grade) : furnitureOptions(look, target as Slot, grade, layout)
  const pool = kind === 'finish' ? poolFinishes(target as Surface, grade) : poolFurniture(target as Slot, grade, layout)
  // Finishes run through the whole home (the household's blend); furniture follows the room's lead.
  const taste = kind === 'finish' || !roomId ? conceptTaste(design.taste, design.taste) : conceptTaste(design.taste, roomProfile(design.household, design.taste, roomId), roomType)
  return rankOptions(taste, pool, roomType, n, current)
}

/** The profile that leads a room (a household decided by room), else the design's profile. */
export function tasteFor(design: Design, roomId: string): Profile | undefined {
  if (!design.taste) return undefined
  const plan = getPlan(design.plan)
  const type = plan.rooms.find((r) => r.id === roomId)?.type
  return conceptTaste(design.taste, roomProfile(design.household, design.taste, roomId), type)
}

/** The profile a room is picked from: the person's taste, moved by the chosen concept and the room's own shift. */
function conceptTaste(taste: Profile, base: Profile, type?: RoomType): Profile {
  const c = taste.concept
  if (!c) return base
  return applyMoves(applyMoves(base, c.moves), (type && roomMove(c, type)?.moves) || [])
}

/** Concept layouts, generated from each room's programme (a formal salon, dining for twelve…). */
const conceptLayouts = new Map<string, LayoutVariant>()
function conceptLayout(plan: Plan, room: Room, taste: Profile): LayoutVariant | undefined {
  const program = roomMove(taste.concept, room.type)?.program
  if (!taste.concept || !program) return undefined
  const key = `${plan.id}|${room.id}|${JSON.stringify(program)}`
  let l = conceptLayouts.get(key)
  if (!l) {
    l = autoLayout(plan, room, program)
    // A programme that leaves out the room's main piece falls back to the authored layout.
    if (!l.placements.length) return undefined
    conceptLayouts.set(key, l)
    if (conceptLayouts.size > 200) conceptLayouts.delete(conceptLayouts.keys().next().value!)
  }
  return l
}

export function layoutFor(plan: Plan, roomId: string, layoutId?: string): LayoutVariant {
  const variants = plan.layouts[roomId]
  if (!variants?.length) throw new Error(`No layout for room ${roomId}`)
  return variants.find((v) => v.id === layoutId) ?? variants[0]!
}

/** The product a placement shows: its own (an agent's arrangement) or the room's pick for the slot. */
export function pieceFor(x: ResolvedRoom, p: SlotPlacement): CatalogEntry | undefined {
  return p.entry ? maybeEntry(p.entry) ?? x.furniture[p.slot] : x.furniture[p.slot]
}

/** A room arranged by the designer agent: its placements, the room's kitchen runs, the fixed camera. */
function arranged(plan: Plan, room: Room, base: LayoutVariant, a: NonNullable<Design['rooms'][string]['arrangement']>): LayoutVariant {
  // The photographer sees past the furniture: tall pieces on the floor are what it walks around.
  const obstacles = a.placements.filter((p) => !p.elevation).map((p) => {
    const e = p.entry ? maybeEntry(p.entry) : undefined
    return { at: p.at as [number, number], w: p.envelope.w, d: p.envelope.d, rot: p.rot, h: e?.dims?.h ?? 0.8 }
  })
  // …and aims at where the groups stand: the middle of the seats, the dining table.
  const middle = (slots: readonly string[]) => {
    const ps = a.placements.filter((p) => slots.includes(p.slot))
    if (!ps.length) return undefined
    const lead = ps.find((p) => p.slot === 'sofa' || p.slot === 'bed')
    const rad = ((lead?.rot ?? 0) * Math.PI) / 180
    return {
      at: [ps.reduce((t, p) => t + p.at[0], 0) / ps.length, ps.reduce((t, p) => t + p.at[1], 0) / ps.length] as [number, number],
      pieces: ps.map((p) => p.at as [number, number]),
      facing: lead ? [Math.sin(rad), Math.cos(rad)] as [number, number] : undefined,
    }
  }
  const focus = { seating: middle(['sofa', 'armchair', 'lounge_chair', 'coffee_table']) ?? middle(['bed']), dining: middle(['dining_table']) }
  return { id: 'designer', name: 'Arranged by your designer', placements: a.placements, fixtures: base.fixtures, cameras: [...photoCameras(plan, room, obstacles, focus), fixedCamera(plan, room), ...base.cameras] }
}

export function resolveDesign(design: Design): ResolvedDesign {
  ensurePlan(design)
  ensureCustom(design)
  const plan = getPlan(design.plan)
  const look = getLook(design.look)
  const warnings: string[] = []
  const taste: Profile | undefined = design.taste
  // With a concept, rooms are laid out from its programmes — unless the person picked a layout.
  const layouts = Object.fromEntries(plan.rooms.map((r) => {
    const base = (taste && !design.rooms[r.id]?.layout && conceptLayout(plan, r, taste)) || layoutFor(plan, r.id, design.rooms[r.id]?.layout)
    const a = design.rooms[r.id]?.arrangement
    // A room the designer hasn't done yet stands empty (its kitchen runs and cameras stay).
    const waiting = !a && design.designer && DESIGNED_ROOMS.includes(r.type)
    return [r.id, a ? arranged(plan, r, base, a) : waiting ? { ...base, placements: [] } : base]
  }))
  const style = taste
    ? compileStyle(conceptTaste(taste, taste), plan, Object.fromEntries(plan.rooms.map((r) => [r.id, effectiveGrade(design, r.id)])), design.grade, layouts, surfacesFor, slotsFor,
      Object.fromEntries(plan.rooms.map((r) => [r.id, conceptTaste(taste, roomProfile(design.household, taste, r.id), r.type)])))
    : undefined

  const rooms = plan.rooms.map((room): ResolvedRoom => {
    const choice = design.rooms[room.id]
    const grade = effectiveGrade(design, room.id)
    const layout = layouts[room.id]!
    if (choice?.layout && layout.id !== choice.layout) warnings.push(`${room.id}: unknown layout ${choice.layout}`)

    const finishes: ResolvedRoom['finishes'] = {}
    for (const surface of surfacesFor(room.type)) {
      const options = taste ? poolFinishes(surface, grade) : finishOptions(look, surface, grade)
      const wanted = choice?.finishes?.[surface] ?? design.finishes[surface]
      const picked = wanted ? options.find((o) => o.id === wanted) : undefined
      if (wanted && !picked) warnings.push(`${room.id}.${surface}: ${wanted} is not a ${grade} option${taste ? '' : ` in ${look.name}`}`)
      const styled = style?.finishes.picks[`${surface}|${grade}`]
      finishes[surface] = picked ?? (styled ? entry(styled) : options[0]!)
    }

    const furniture: ResolvedRoom['furniture'] = {}
    if (!CIRCULATION.includes(room.type) || room.type === 'entrance') {
      for (const slot of roomSlots(room.type, layout)) {
        if (!layout.placements.some((p) => p.slot === slot)) continue
        const options = taste ? poolFurniture(slot, grade, layout) : furnitureOptions(look, slot, grade, layout)
        const all = taste ? poolFurniture(slot, grade).map((e) => e.id) : look.furniture[slot][grade]
        const wanted = choice?.furniture?.[slot]
        const picked = wanted ? options.find((o) => o.id === wanted) : undefined
        if (wanted && !picked) {
          warnings.push(all.includes(wanted)
            ? `${room.id}.${slot}: ${wanted} does not fit this room`
            : `${room.id}.${slot}: ${wanted} is not a ${grade} option${taste ? '' : ` in ${look.name}`}`)
        }
        // An arrangement names its own products: the slot shows the first placement's.
        const own = layout.placements.find((p) => p.slot === slot && p.entry)?.entry
        if (own && maybeEntry(own)) { furniture[slot] = maybeEntry(own)!; continue }
        const styled = style?.rooms[room.id]?.[slot]
        // Nothing at this grade fits the space: the nearest grade that does, then any real product that
        // fits (the open pool), so a room never loses a piece to a price band.
        const near = [...GRADES].filter((g) => g !== grade)
          .sort((x, y) => Math.abs(GRADES.indexOf(x) - GRADES.indexOf(grade)) - Math.abs(GRADES.indexOf(y) - GRADES.indexOf(grade)) || GRADES.indexOf(x) - GRADES.indexOf(y))
        const nearest = options.length ? undefined
          : near.flatMap((g) => (taste ? poolFurniture(slot, g, layout) : furnitureOptions(look, slot, g, layout)))[0]
            ?? [grade, ...near].flatMap((g) => poolFurniture(slot, g, layout))[0]
        const fallback = (styled ? entry(styled) : undefined) ?? options[0] ?? nearest ?? (SIZED_SLOTS.includes(slot) && all[0] ? entry(all[0]) : undefined)
        const chosen = picked ?? fallback
        if (chosen) furniture[slot] = chosen
        else warnings.push(`${room.id}.${slot}: no option fits`)
      }
    }
    return { room, grade, layout, finishes, furniture }
  })

  const doorOptions = taste ? poolFinishes('doors', design.grade) : finishOptions(look, 'doors', design.grade)
  const wantedDoor = design.finishes.doors
  const styledDoor = style?.finishes.picks[`doors|${design.grade}`]
  const doors = (wantedDoor && doorOptions.find((o) => o.id === wantedDoor)) || (styledDoor ? entry(styledDoor) : doorOptions[0]!)
  if (wantedDoor && doors.id !== wantedDoor) warnings.push(`doors: ${wantedDoor} is not a ${design.grade} option`)

  return { design, plan, look, rooms, doors, warnings }
}
