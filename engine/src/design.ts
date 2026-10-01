/**
 * Design operations — the ONLY way the UI and the agent change a design. Each returns a new
 * Design (immutable) or throws with a message the agent can read and correct from.
 */
import { LOOKS, entry, look as getLook, maybeEntry, plan as getPlan } from './data'
import { ensurePlan } from './layout/draft'
import { offeredOptions, resolveDesign, roomSlots, surfacesFor } from './resolve'
import { SLIDERS, sliderValue, styleSummary, type Slider } from './taste/design'
import { describeHousehold } from './taste/household'
import { Design, GRADES, SLOTS, SURFACES, type CatalogEntry, type Grade, type Slot, type Surface } from './types'

export function defaultDesign(planId: string, lookId: string = LOOKS[0]!.id, grade: Grade = 'super_lux'): Design {
  getPlan(planId)
  getLook(lookId)
  return Design.parse({ version: 1, plan: planId, look: lookId, grade, budget_egp: null, finishes: {}, rooms: {} })
}

/**
 * Switching look keeps the plan, grade, layouts and budget; product choices reset (they belong
 * to a look) and any taste profile is dropped — a look is the curated design.
 */
export function setLook(d: Design, lookId: string): Design {
  getLook(lookId)
  const rooms = Object.fromEntries(Object.entries(d.rooms).map(([id, r]) => [id, { layout: r.layout, grade: r.grade, finishes: {}, furniture: {} }]))
  const next: Design = { ...d, look: lookId, finishes: {}, rooms }
  delete next.taste
  return next
}

/** Change the grade of the whole home or one room. Choices in that scope reset to the grade's defaults. */
export function setGrade(d: Design, grade: Grade, roomId?: string): Design {
  if (!GRADES.includes(grade)) throw new Error(`Unknown grade ${grade}`)
  if (!roomId) {
    const rooms = Object.fromEntries(Object.entries(d.rooms).map(([id, r]) => [id, { layout: r.layout, finishes: {}, furniture: {} }]))
    return { ...d, grade, finishes: {}, rooms }
  }
  requireRoom(d, roomId)
  const current = d.rooms[roomId]
  return { ...d, rooms: { ...d.rooms, [roomId]: { layout: current?.layout, grade: grade === d.grade ? undefined : grade, finishes: {}, furniture: {} } } }
}

export function setLayout(d: Design, roomId: string, layoutId: string): Design {
  ensurePlan(d)
  const plan = getPlan(d.plan)
  requireRoom(d, roomId)
  const variants = plan.layouts[roomId] ?? []
  if (!variants.some((v) => v.id === layoutId)) {
    throw new Error(`Room ${roomId} has no layout ${layoutId}. Available: ${variants.map((v) => v.id).join(', ')}`)
  }
  const current = d.rooms[roomId] ?? { finishes: {}, furniture: {} }
  return { ...d, rooms: { ...d.rooms, [roomId]: { ...current, layout: layoutId } } }
}

export interface OptionView {
  id: string
  name: string
  description: string
  price_egp: number
  unit: string
  estimate: boolean
  retailer: string | null
  image: string | null
  current: boolean
}

const view = (e: CatalogEntry, currentId?: string): OptionView => ({
  id: e.id, name: e.name, description: e.description, price_egp: e.price_egp, unit: e.unit, estimate: e.unbound,
  retailer: e.retailer, image: e.image, current: e.id === currentId,
})

/** The vetted options for a room's slot or surface — the only ids `swap` accepts. */
export function listOptions(d: Design, roomId: string, target: Slot | Surface): OptionView[] {
  const r = resolveDesign(d)
  const x = r.rooms.find((y) => y.room.id === roomId)
  if (!x) throw new Error(`Unknown room ${roomId}. Rooms: ${r.rooms.map((y) => y.room.id).join(', ')}`)
  if (target === 'doors') return offeredOptions(d, r.look, 'doors', 'finish', d.grade, x.room.type, undefined, r.doors.id).map((e) => view(e, r.doors.id))
  if ((SURFACES as readonly string[]).includes(target)) {
    const surface = target as Surface
    if (!surfacesFor(x.room.type).includes(surface)) throw new Error(`${x.room.name} has no ${surface}. It has: ${surfacesFor(x.room.type).join(', ')}`)
    return offeredOptions(d, r.look, surface, 'finish', x.grade, x.room.type, undefined, x.finishes[surface]?.id).map((e) => view(e, x.finishes[surface]?.id))
  }
  if ((SLOTS as readonly string[]).includes(target)) {
    const slot = target as Slot
    if (!roomSlots(x.room.type, x.layout).includes(slot) || !x.layout.placements.some((p) => p.slot === slot)) {
      throw new Error(`${x.room.name} has no ${slot}. It has: ${Object.keys(x.furniture).join(', ')}`)
    }
    // In an arranged room (a reference, the designer agent) the piece on show is the placement's
    // own — often made to measure — so it's the current option, listed first even if no catalogue
    // pool would offer it.
    const placed = d.rooms[roomId]?.arrangement?.placements.find((p) => p.slot === slot && p.entry)?.entry
    const currentId = placed ?? x.furniture[slot]?.id
    const offered = offeredOptions(d, r.look, slot, 'furniture', x.grade, x.room.type, x.layout, currentId, 8, x.room.id)
    const mine = placed ? maybeEntry(placed) : undefined
    const list = mine && !offered.some((e) => e.id === mine.id) ? [mine, ...offered].slice(0, 8) : offered
    return list.map((e) => view(e, currentId))
  }
  throw new Error(`Unknown target ${target}`)
}

/**
 * Swap a slot or surface to one of its listed options. `scope: 'home'` applies a finish to every
 * room that carries that surface (e.g. one floor throughout).
 */
export function swap(d: Design, roomId: string, target: Slot | Surface, optionId: string, scope: 'room' | 'home' = 'room'): Design {
  const options = listOptions(d, roomId, target)
  if (!options.some((o) => o.id === optionId)) {
    throw new Error(`${optionId} is not an option for ${target} in ${roomId}. Options: ${options.map((o) => o.id).join(', ')}`)
  }
  if (target === 'doors') return { ...d, finishes: { ...d.finishes, doors: optionId } }
  const isSurface = (SURFACES as readonly string[]).includes(target)
  if (isSurface && scope === 'home') {
    const surface = target as Surface
    const rooms = Object.fromEntries(Object.entries(d.rooms).map(([id, r]) => {
      const rest = { ...r.finishes }
      delete rest[surface]
      return [id, { ...r, finishes: rest }]
    }))
    return { ...d, finishes: { ...d.finishes, [surface]: optionId }, rooms }
  }
  const current = d.rooms[roomId] ?? { finishes: {}, furniture: {} }
  // An arranged room shows each placement's own piece: swapping the slot swaps those placements.
  const arrangement = !isSurface && current.arrangement
    ? { ...current.arrangement, placements: current.arrangement.placements.map((p) => (p.slot === target ? { ...p, entry: optionId } : p)) }
    : current.arrangement
  const next = isSurface
    ? { ...current, finishes: { ...current.finishes, [target]: optionId } }
    : { ...current, furniture: { ...current.furniture, [target]: optionId }, ...(arrangement ? { arrangement } : {}) }
  return { ...d, rooms: { ...d.rooms, [roomId]: next } }
}

function requireRoom(d: Design, roomId: string) {
  ensurePlan(d)
  const plan = getPlan(d.plan)
  if (!plan.rooms.some((r) => r.id === roomId)) throw new Error(`Unknown room ${roomId}. Rooms: ${plan.rooms.map((r) => r.id).join(', ')}`)
}

/** A short, model-readable description of a design (for the agent's volatile context). */
export function describeDesign(d: Design): string {
  const r = resolveDesign(d)
  const lines = [`Plan: ${r.plan.name} (${r.plan.id}). Look: ${r.look.name} (${r.look.id}). Grade: ${d.grade}.${d.budget_egp ? ` Budget: EGP ${d.budget_egp.toLocaleString('en-US')}.` : ''}`]
  if (d.taste) {
    // Taste designs: the model edits the profile (adjust_taste / never / pin) as well as slots.
    const s = styleSummary(d)
    const sl = (Object.keys(SLIDERS) as Slider[]).map((k) => `${k}=${sliderValue(d.taste!, k)}`).join(' ')
    lines.push(`Taste: ${s.name} (a taste design — the look above is only the nearest look). Sliders ${sl} (−1…1).${d.taste.vetoes.length ? ` Never: ${d.taste.vetoes.join(', ')}.` : ''}${d.household ? ` Household: ${describeHousehold(d.household, r.plan)}` : ''}`)
    // Their designer's brief is the agent's memory of them: every reply should sound like it listened.
    const b = d.taste.brief
    if (b) lines.push(`Brief (what you learned about them — design from it): ${b.headline}. ${b.story}${Object.keys(b.rooms).length ? ` Rooms: ${Object.entries(b.rooms).map(([k, v]) => `${k} — ${v}`).join('; ')}.` : ''}${b.tensions.length ? ` Tensions: ${b.tensions.map((t) => `${t.between} → ${t.resolve}`).join('; ')}.` : ''}${b.keep.length ? ` Keeping: ${b.keep.join('; ')}.` : ''}`)
  }
  for (const x of r.rooms) {
    const f = Object.entries(x.finishes).map(([s, e]) => `${s}=${e!.id}`).join(' ')
    const fu = Object.entries(x.furniture).map(([s, e]) => `${s}=${e!.id}`).join(' ')
    lines.push(`- ${x.room.id} [${x.room.type}, ${x.grade}, layout ${x.layout.id}] ${f}${fu ? ` | ${fu}` : ''}`)
  }
  lines.push(`- doors=${r.doors.id}`)
  return lines.join('\n')
}

export { entry }
